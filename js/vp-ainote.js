// ═══ 解説ノート（v53.200〜201・オーナー決定 mock-ainote.html の A＋B） ═══
// 住み分け（オーナー決定 2026-12-07）: ブックマークの説明＝AI ／ 解説ノート＝AI が字幕から作る「咀嚼した解説」／ メモ＝自分だけ。
// ここは解説ノート。メモ（v.memo）にもブックマークにも動画のデータにも1文字も書かない。
//
// 保存: 動画1本につき1つの文書。Firestore users/{uid}/data/ainote_<動画id>
//         = { v, vid, title, at, note（動画全体の解説）, noteAt, taste, clipped,
//             parts: { r<開始>_<終了>: { a, b, label, at, taste, clipped, note } } }
//       一覧用の索引 users/{uid}/data/ainoteIndex = { items: { <動画id>: { vid, title, head, n, at } } }
//   ・v53.201 から、作る前に範囲（動画全体／仕切り／ブックマーク）とテイストを選ぶ（オーナー「いきなりトラック全体の解説を始めるのが気に入らない。範囲を選ばせて」
//     「テイストを三種類ぐらいテンプレートで」）。範囲ごとに1件（parts の1欄）。同じ範囲を作り直すと、その1欄だけ入れ替わる。
//   ・字幕（ytsub_）と同じ考え方で、動画の保存（videos.json）とは別の文書に置く。
//   ・書くのは「AI が中身のある解説を返したとき」だけ。空・読めない返事では書かない＝今ある解説を空で上書きしない。
//   ・書き方は set(…, {merge:true})。その範囲の欄だけを全部そろえて書く（ほかの範囲・ほかの欄に触らない）。
//   ・作り直すときも、新しい解説ができるまで前の解説はそのまま。できた後 90 秒は「前の解説に戻す」。
//   ・今の解説を読めなかったとき（通信の失敗）は作り始めない（あるものを知らずに上書きしない）。
//   ・消すのは、その解説の「消す」を押して確かめたときだけ。消えるのはその範囲の1欄だけ。
// 作るのはオーナーだけ（サーバーがオーナー以外を断る）。字幕が要る。開くたびに作り直さない。
// 画面: 動画パネルの「📖 解説」の欄（器は vpanel.js・ブックマークとメモの間）と、⛶ で大きく読む形（vpNoteFocusToggle）。
// 場面の札（1:28–1:51）を押すと、その区間をくり返し再生する（保存したループと同じ仕組み _vpDrillKit.loop。もう一度押すと止まる）。
(function () {
  'use strict';
  const PREFIX = 'ainote_', INDEX = 'ainoteIndex', VER = 2;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kit = () => window._vpNoteKit || {};
  const DK = () => window._vpDrillKit || {};
  const user = () => window._firebaseCurrentUser?.() || null;
  const isOwner = () => !!window.wkIsOwner?.();
  const video = id => (window.videos || []).find(x => x.id === id) || null;
  const keyOf = id => String(id || '').replace(/[^\w-]/g, '_').slice(0, 180);
  const db = () => firebase.firestore();
  const ref = (uid, id) => db().collection('users').doc(uid).collection('data').doc(PREFIX + keyOf(id));
  const idxRef = uid => db().collection('users').doc(uid).collection('data').doc(INDEX);
  const fmt = t => { t = Math.max(0, Math.floor(Number(t) || 0)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
  const clone = o => JSON.parse(JSON.stringify(o));

  // ── テイスト（サーバーの AINOTE_TASTES と同じ3つの名前） ──
  const TASTES = {
    deep:  { label: 'じっくり解説', hint: '理由と仕組みを深く。なぜそうなるのかを順に説明',
             ex: '肘を脇腹に貼りつけたままだと、その腕はもう床を突く“つっかえ棒”として使えません。支えが無い側へ押されると、踏ん張る手段が無いので簡単に転がります。' },
    plain: { label: 'かみくだき', hint: '始めたばかりの人向け。例え話と平たい言葉で',
             ex: '腕を体にくっつけるのは、傘をたたんだまま風に立つようなものなんです。開いていれば支えになるのに、たたむと一緒に倒れます。' },
    drill: { label: '練習向け', hint: '明日そのまま試せるように。手順を細かく・意識する1点・失敗と直し方',
             ex: '① 肘を脇腹から拳1つ離す。② 手のひらを床へ向ける。意識するのは「押されたら床を突ける腕か」。' },
  };
  const TASTE_KEYS = Object.keys(TASTES);
  const tasteGet = () => { let k = ''; try { k = localStorage.getItem('wk_ainoteTaste') || ''; } catch (_) {} return TASTES[k] ? k : 'deep'; };
  const tasteSet = k => { if (TASTES[k]) try { localStorage.setItem('wk_ainoteTaste', k); } catch (_) {} };

  // ── 状態（画面の中だけ） ──
  const S = new Map();      // uid|動画id → { load:'ing'|'ok'|'err', doc, p }
  const subsOf = {};        // 動画id → _vpAiKit.subsOf の結果（字幕があるか）
  const fail = {};          // 動画id → 直前の失敗の理由
  const opened = {};        // 動画id → 開いているパート（'範囲のキー:番号'）の Set
  const seenPart = {};      // 動画id → 一度描いた範囲のキー（最初の1回だけ、その範囲の1つ目のパートを開く）
  let busy = null;          // { id, start, uid, i, n }（作成中は1つだけ）
  let clock = null;
  const stOf = id => { const u = user(); return u ? S.get(u.uid + '|' + id) || null : null; };

  // ── 保存の形から、解説の並びを取り出す（読むだけ） ──
  const okNote = n => !!(n && Array.isArray(n.sections) && n.sections.length);
  function partsOf(doc) {
    const out = [];
    if (!doc) return out;
    if (okNote(doc.note)) out.push({ key: 'all', a: null, b: null, label: '', at: doc.noteAt || doc.at || 0, taste: doc.taste || '', clipped: !!doc.clipped, note: doc.note });
    const P = doc.parts && typeof doc.parts === 'object' ? doc.parts : {};
    Object.keys(P).forEach(k => { const p = P[k]; if (p && okNote(p.note)) out.push({ key: k, a: Number(p.a) || 0, b: Number(p.b) || 0, label: String(p.label || ''), at: p.at || 0, taste: p.taste || '', clipped: !!p.clipped, note: p.note }); });
    return out.sort((x, y) => (x.key === 'all' ? -1 : y.key === 'all' ? 1 : x.a - y.a || x.b - y.b));
  }
  const partOf = (doc, key) => partsOf(doc).find(p => p.key === key) || null;

  // ── 読む（読めなかったことを「無い」と覚えない） ──
  function load(id, force) {
    const u = user(); if (!u) return Promise.resolve(null);
    const k = u.uid + '|' + id; let st = S.get(k);
    if (st && !force && (st.load === 'ok' || st.load === 'ing')) return st.p;
    st = { load: 'ing', doc: st ? st.doc : null }; S.set(k, st);
    st.p = ref(u.uid, id).get().then(snap => {
      const d = snap.exists ? snap.data() : null;
      st.doc = d && partsOf(d).length ? d : null;
      st.load = 'ok'; return st.doc;
    }).catch(e => { console.warn('[ainote] 読めませんでした:', e); st.load = 'err'; return null; })
      .then(r => { render(id); return r; });
    return st.p;
  }

  // ── AI の返事を、保存する形にそろえる（中身が無ければ null＝保存しない） ──
  const str = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
  function secOf(x) {
    if (typeof x === 'number' && isFinite(x)) return x >= 0 ? Math.round(x) : null;
    const m = String(x == null ? '' : x).match(/(?:(\d{1,2}):)?(\d{1,3}):(\d{2})(?!\d)/);
    return m ? Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
  }
  // 引用を探すための形（空白・記号を落として小文字に）。字幕の行をつないだ1本と、位置→その行の時刻
  const qKey = x => String(x == null ? '' : x).normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  function trLines(text) {
    let cat = ''; const pos = [], ts = [];
    String(text || '').split('\n').forEach(l => { const m = l.match(/^\[(\d+(?::\d{2}){1,2})\]\s*(.*)$/); if (!m) return; const k = qKey(m[2]); if (!k) return; pos.push(cat.length); ts.push(secOf(m[1])); cat += k; });
    return { cat, at: p => { let i = 0; while (i + 1 < pos.length && pos[i + 1] <= p) i++; return ts[i]; } };
  }
  // 解説に入っていない時間帯（v53.203・オーナー「肝心な実演パートが抜けてる」）。パートの区間をつないで、
  // 範囲の中で60秒以上どのパートにも入っていない所を返す。黙って抜かさず、画面に「ここは入っていません」と出す
  function gapsOf(note, a, b) {
    const iv = (note.sections || []).filter(s => s.a != null).map(s => [s.a, s.b != null && s.b > s.a ? s.b : s.a]).sort((x, y) => x[0] - y[0]);
    if (!iv.length || a == null || b == null || !(b > a)) return [];
    const out = []; let cur = a;
    iv.forEach(([x, y]) => { if (x - cur >= 60) out.push([cur, x]); if (y > cur) cur = y; });
    if (b - cur >= 60) out.push([cur, b]);
    return out;
  }
  // lim: { dur, a, b, tr }（動画の長さ・選んだ範囲・AI に渡した字幕）。範囲の外の時刻は使わない
  function normNote(raw, lim) {
    lim = typeof lim === 'number' ? { dur: lim } : (lim || {});
    let root = Array.isArray(raw) ? raw[0] : raw;
    if (root && typeof root === 'object' && !Array.isArray(root.sections) && root.note && typeof root.note === 'object') root = root.note;
    if (!root || typeof root !== 'object') return null;
    const T = x => { const t = secOf(x); if (t == null) return null;
      if (lim.dur && t > lim.dur + 5) return null;
      if (lim.b != null && (t < lim.a - 10 || t > lim.b + 10)) return null;
      return t; };
    // 時刻の裏取り（v53.203・オーナー「内容があってねー」＝よくある失敗の札を再生しても、その話が出てこなかった）。
    // AI には時刻と一緒に、その行の字幕を写した引用 q を返させる。字幕（lim.tr）の中で q を探し、
    //   その時刻の近くにある → そのまま／別の場所にある → そこの時刻に直す（長さは保つ）／どこにも無い → 「よくある失敗」だけ時刻を外す。
    // need（よくある失敗）: 引用が無ければ時刻を外す（AI が補った解釈に、近くの時刻を付けさせない）。
    // 字幕を渡されていないとき（前に保存した解説を読むとき等）は何もしない。
    const LN = lim.tr ? trLines(lim.tr) : null;
    const ground = (it, q, need) => {
      if (!LN || it.t == null) return it;
      const k = qKey(q);
      if (k.length < 6) return need ? { text: it.text, t: null, e: null } : it;
      let p = LN.cat.indexOf(k);
      if (p < 0) return need ? { text: it.text, t: null, e: null } : it;   // v53.204: 手順・実演・場面は、引用が見つからなくても AI の時刻を残す（札が消えすぎた）。外すのは「よくある失敗」だけ
      const first = LN.at(p);
      for (; p >= 0; p = LN.cat.indexOf(k, p + 1)) if (Math.abs(LN.at(p) - it.t) <= 12) return it;
      if (lim.b != null && (first < lim.a - 10 || first > lim.b + 10)) return { text: it.text, t: null, e: null };
      return { text: it.text, t: first, e: it.e != null ? first + (it.e - it.t) : null };
    };
    const items = (list, n, need) => (Array.isArray(list) ? list : []).map(x => {
      if (typeof x === 'string') return { text: str(x, 500), t: null, e: null };
      if (Array.isArray(x)) { const t = T(x[1]), e = T(x[2]); return ground({ text: str(x[0], 500), t, e: t != null && e != null && e > t ? e : null }, x[3], need); }
      if (!x || typeof x !== 'object') return null;
      const t = T(x.t != null ? x.t : x.start), e = T(x.e != null ? x.e : x.end);
      return ground({ text: str(x.text != null ? x.text : x.label, 500), t, e: t != null && e != null && e > t ? e : null }, x.q, need);
    }).filter(x => x && x.text).slice(0, n);
    const TYPES = ['theory', 'procedure', 'live', 'drill'];
    const sections = (Array.isArray(root.sections) ? root.sections : []).slice(0, 60).map(s => {
      if (!s || typeof s !== 'object') return null;
      const steps = items(s.steps, 30), points = items(s.points, 20), ng = items(s.ng, 10, true), clips = items(s.clips, 6).filter(c => c.t != null), demo = items(s.demo, 12).filter(c => c.t != null);
      const name = str(s.name, 90), why = str(s.why != null ? s.why : s.body, 1600);
      if (!name || !(why || steps.length || points.length || demo.length)) return null;
      const ts = [...steps, ...points, ...ng, ...clips, ...demo].flatMap(x => [x.t, x.e]).filter(t => t != null);
      let a = T(s.start), b = T(s.end);
      if (a == null && ts.length) a = Math.min(...ts);
      if (b == null && ts.length) b = Math.max(...ts);
      if (a != null && b != null && b < a) b = null;
      return { type: TYPES.includes(s.type) ? s.type : 'procedure', name, a, b, when: str(s.when, 140), why, clips, demo, steps, points, ng };
    }).filter(Boolean);
    if (!sections.length) return null;
    let table = null;
    const tb = root.table;
    if (tb && Array.isArray(tb.cols) && Array.isArray(tb.rows)) {
      const cols = tb.cols.map(c => str(c, 40)).filter(Boolean).slice(0, 4);
      // Firestore は配列の中の配列を保存できないので、行は {c:[…]} の形で持つ
      const rows = tb.rows.map(r => ({ c: (Array.isArray(r) ? r : (r && Array.isArray(r.c) ? r.c : [])).slice(0, cols.length).map(c => str(c, 120)) })).filter(r => r.c.length === cols.length && r.c.some(Boolean)).slice(0, 8);
      if (cols.length >= 2 && rows.length) table = { cols, rows };
    }
    return {
      headline: str(root.headline, 160), lead: str(root.lead, 900), map: root.map === true, table, sections,
      pitfalls: (Array.isArray(root.pitfalls) ? root.pitfalls : []).map(p => ({ bad: str(p && p.bad, 200), result: str(p && p.result, 200) })).filter(p => p.bad).slice(0, 6),
      common: (Array.isArray(root.common) ? root.common : []).map(x => str(x, 300)).filter(Boolean).slice(0, 8),
      check: (Array.isArray(root.check) ? root.check : []).map(c => ({ q: str(c && c.q, 240), a: str(c && c.a, 800) })).filter(c => c.q && c.a).slice(0, 8),
    };
  }

  // ── 描く ──
  // AI が書いた文には data-user-text（英語表示で訳さない）。見出し・ボタンの文字は訳す。
  const U = 'data-user-text';
  const TYPE_JA = { theory: '考え方', procedure: '手順', live: '実戦', drill: 'ドリル' };
  // 場面の札: 終わりが分かれば区間（押すとくり返し再生）、分からなければ時刻だけ（押すとそこへ飛ぶ）
  const chip = (t, e, label) => t == null ? '' : (e != null && e > t
    ? `<button type="button" class="an-chip an-rg" data-an-lp="${t}|${e}" title="この区間をくり返し再生（もう一度押すと止まる）">${fmt(t)}–${fmt(e)}${label ? ` <span ${U}>${esc(label)}</span>` : ''}</button><button type="button" class="an-sv" data-an-sv="${t}|${e}" title="この区間をループに保存">LOOPに保存</button>`
    : `<button type="button" class="an-chip" data-an-t="${t}" title="この場面へ">${fmt(t)}${label ? ` <span ${U}>${esc(label)}</span>` : ''}</button>`);
  function openSet(id) { return opened[id] || (opened[id] = new Set()); }
  function partHTML(id, p, solo) {
    const n = p.note, op = openSet(id), K = p.key;
    const seen = seenPart[id] || (seenPart[id] = new Set());
    if (!seen.has(K)) { seen.add(K); op.add(K + ':0'); }
    const map = n.map ? n.sections.map((s, i) => s.when ? `<button type="button" class="an-map-r" data-an-map="${K}:${i}"><i ${U}>${esc(s.when)}</i><b ${U}>${esc(s.name)}</b></button>` : '').join('') : '';
    const allOpen = n.sections.every((_, i) => op.has(K + ':' + i));
    const sec = (s, i) => {
      // 終わりの時刻が無い項目は、次の項目の時刻（無ければパートの終わり）までを区間にする
      const li = arr => (x, j) => { const nx = arr.slice(j + 1).find(y => y.t != null && x.t != null && y.t > x.t); const e = x.e != null ? x.e : (x.t != null ? (nx ? nx.t : (s.b != null && s.b > x.t ? s.b : null)) : null);
        return `<li><span ${U}>${esc(x.text)}</span> ${chip(x.t, e)}</li>`; };
      const o = op.has(K + ':' + i);
      return `<div class="an-tq${o ? '' : ' shut'}" data-an-sec="${K}:${i}">
        <div class="an-tq-h" data-an-tog="${K}:${i}"><span class="an-ty an-ty-${s.type}">${TYPE_JA[s.type]}</span><b ${U}>${i + 1}. ${esc(s.name)}</b>${s.a != null ? `<em>${fmt(s.a)}${s.b != null && s.b > s.a ? '–' + fmt(s.b) : ''}</em>` : ''}<u>${o ? '▴' : '▾'}</u></div>
        <div class="an-tq-b">
          ${s.when ? `<div class="an-when"><b>こういうとき</b><span ${U}>${esc(s.when)}</span></div>` : ''}
          ${s.why ? `<p class="an-why" ${U}>${esc(s.why)}</p>` : ''}
          ${(s.clips || []).length ? `<div class="an-clips">${s.clips.map(c => chip(c.t, c.e, c.text)).join('')}</div>` : (s.a != null ? `<div class="an-clips">${chip(s.a, s.b, '')}</div>` : '')}
          ${(s.demo || []).length ? `<div class="an-demo"><b>🎥 実演</b>${s.demo.map(x => `<div class="an-demo-r">${chip(x.t, x.e != null ? x.e : (s.b != null && s.b > x.t ? Math.min(s.b, x.t + 40) : null))}<span ${U}>${esc(x.text)}</span></div>`).join('')}</div>` : ''}
          ${s.steps.length ? `<ol>${s.steps.map(li(s.steps)).join('')}</ol>` : ''}
          ${(s.points || []).length ? `<ul>${s.points.map(li(s.points)).join('')}</ul>` : ''}
          ${s.ng.map(x => `<div class="an-ng"><b>⚠ よくある失敗</b><span ${U}>${esc(x.text)}</span> ${chip(x.t, x.e)}</div>`).join('')}
        </div></div>`;
    };
    const d = new Date(p.at || 0);
    const when = p.at ? `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` : '';
    const range = K === 'all' ? '<b>動画全体</b>' : `<b ${U}>${esc(p.label || '')}</b><em>${fmt(p.a)}–${fmt(p.b)}</em>`;
    const tb = n.table;
    const vdur = Number(video(id)?.duration) || 0;
    const gaps = K === 'all' ? (vdur ? gapsOf(n, 0, vdur) : []) : gapsOf(n, p.a, p.b);
    return `<div class="an-part${solo ? ' solo' : ''}" data-an-part="${K}">
      <div class="an-part-h">${range}<span class="an-part-m">${TASTES[p.taste] ? `<span>${TASTES[p.taste].label}</span>` : ''}${when ? `<span class="an-date">${when}</span>` : ''}</span>
        ${isOwner() ? `<button type="button" class="an-btn" data-an-regen="${K}" ${busy ? 'disabled' : ''}>作り直す</button><button type="button" class="an-btn" data-an-del="${K}" ${busy ? 'disabled' : ''}>消す</button>` : ''}</div>
      ${n.headline ? `<h3 class="an-hl" ${U}>${esc(n.headline)}</h3>` : ''}
      ${n.lead ? `<p class="an-ld" ${U}>${esc(n.lead)}</p>` : ''}
      ${tb ? `<div class="an-tbw"><table class="an-tb"><tr>${tb.cols.map(c => `<th ${U}>${esc(c)}</th>`).join('')}</tr>${tb.rows.map(r => `<tr>${r.c.map(c => `<td ${U}>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>` : ''}
      ${map ? `<h4>判断の地図</h4><div class="an-map">${map}</div>` : ''}
      <h4 class="an-h4row"><span>パートごとの解説</span><button type="button" class="an-btn" data-an-all="${K}|${allOpen ? 0 : 1}">${allOpen ? 'すべて閉じる' : 'すべて開く'}</button></h4>
      ${n.sections.map(sec).join('')}
      ${gaps.length ? `<div class="an-gap"><b>この解説に入っていない所</b><small>下の時間帯は、どのパートにも入っていません（言葉の少ない実演などが抜けていることがあります）。札で中身を確かめられます。</small><div class="an-clips">${gaps.map(g => chip(g[0], g[1], '')).join('')}</div></div>` : ''}
      ${(n.pitfalls || []).length ? `<h4>間違えやすいポイント</h4><ul class="an-pit">${n.pitfalls.map(x => `<li><span ${U}>${esc(x.bad)}</span>${x.result ? ` <i>→</i> <b ${U}>${esc(x.result)}</b>` : ''}</li>`).join('')}</ul>` : ''}
      ${n.common.length ? `<h4>全体を通しての共通点</h4><ul class="an-com">${n.common.map(c => `<li ${U}>${esc(c)}</li>`).join('')}</ul>` : ''}
      ${n.check.length ? `<h4>理解チェック</h4>${n.check.map(c => `<details class="an-q"><summary ${U}>${esc(c.q)}</summary><p ${U}>${esc(c.a)}</p></details>`).join('')}` : ''}
      ${p.clipped ? '<p class="an-note"><span>字幕が長いため、後半は入っていません。</span></p>' : ''}
    </div>`;
  }
  function addHTML(id, has) {
    const v = video(id), ok = v && (kit().isYt?.(v) || v.pt === 'gdrive');
    if (!ok) return has ? '' : `<div class="an-empty"><span>解説を作れるのは YouTube と Google Drive の動画だけです。</span></div>`;
    const sb = subsOf[id];
    const noSub = sb && sb.ok && !sb.labels.length;
    return `<div class="an-empty">
      ${has ? '' : `<span>この動画の解説はまだありません。</span>
      <small>範囲（動画全体・仕切り・ブックマーク）を選ぶと、その部分の字幕から AI が解説を作って保存します。メモ・ブックマークには書きません。</small>`}
      ${noSub ? `<small class="an-warn">先に字幕生成が必要です（⚙ の「AI」の「字幕生成」）</small>` : ''}
      <button type="button" class="an-btn an-go" data-an-gen ${noSub || busy ? 'disabled' : ''}>${has ? '＋ ほかの範囲の解説を作る' : '範囲を選んで解説を作る'}</button></div>`;
  }
  function render(id) {
    const row = document.getElementById('vp-note-row-' + id), el = document.getElementById('vp-note-' + id);
    if (!row || !el) return;
    const u = user(), st = stOf(id), doc = st ? st.doc : null, parts = partsOf(doc);
    // 作れるのはオーナーだけ。ほかの人には、解説がある動画でだけ出す（無い欄を見せない）
    const show = !!u && (isOwner() || parts.length > 0);
    row.style.display = show ? '' : 'none';
    el.dataset.vid = id;
    let h = '';
    if (show) {
      if (busy && busy.id === id) h += `<div class="an-busy"><span class="vp-flow-spin"></span><span>解説を作成中…</span>${busy.n > 1 ? ` <span>${busy.i} / ${busy.n}</span>` : ''} <span class="an-el">${fmt((Date.now() - busy.start) / 1000)}</span><small>1〜3分かかります。ほかの操作をしていて大丈夫です。</small></div>`;
      else if (fail[id]) h += `<div class="an-fail"><b>解説を作れませんでした</b><span ${U}>${esc(fail[id])}</span></div>`;
      if (parts.length) h += parts.map(p => partHTML(id, p, parts.length === 1)).join('');
      if (!parts.length && (!st || st.load === 'ing')) h += `<div class="an-empty"><span>読み込み中…</span></div>`;
      else if (st && st.load === 'err') h += `<div class="an-empty"><span>解説を読み込めませんでした。</span><button type="button" class="an-btn" data-an-retry>もう一度読み込む</button></div>`;
      else if (isOwner() && !(busy && busy.id === id)) h += addHTML(id, parts.length > 0);
      if (parts.length) h += `<div class="an-ft"><span>字幕から AI が再構成した解説です。講師の言葉そのものではありません。</span></div>`;
    }
    if (el._h !== h) { el._h = h; el.innerHTML = h; }
    foldSum(id); markLoop();
    if (busy && !clock) clock = setInterval(() => {
      if (!busy) { clearInterval(clock); clock = null; return; }
      document.querySelectorAll('.vp-an .an-el').forEach(e => { e.textContent = fmt((Date.now() - busy.start) / 1000); });
    }, 1000);
  }
  // くり返し再生中の札に印（ループはバーの ✕ でも止まるので、0.8秒ごとに今の状態を見る。画面の中だけ）
  function markLoop() {
    const btns = document.querySelectorAll('.vp-an .an-rg'); if (!btns.length) return;
    const ls = DK().loopState?.() || {};
    btns.forEach(b => { const [a, e] = b.dataset.anLp.split('|').map(Number);
      const on = !!ls.on && b.closest('.vp-an')?.dataset.vid === window.openVPanelId && Math.abs(ls.a - a) < 0.5 && Math.abs(ls.b - e) < 0.5;
      if (b.classList.contains('on') !== on) b.classList.toggle('on', on); });
  }
  setInterval(markLoop, 800);
  // 畳んだ見出しに、解説の題を出す（vpanel.js の _foldSum から）
  function foldSum(id) {
    const sp = document.getElementById('vp-fold-sum-note-' + id); if (!sp) return;
    let folded = false; try { folded = (JSON.parse(localStorage.getItem('wk_vpFold') || '{}') || {}).note === true; } catch (_) {}
    const ps = partsOf(stOf(id)?.doc);
    const h = !folded ? '' : busy && busy.id === id ? '<span class="vp-fold-n">作成中…</span>'
      : ps.length ? `${ps.length > 1 ? `<span class="vp-fold-n">${ps.length}件</span>` : ''}<span class="vp-fold-tags" ${U}>${esc(ps[0].note.headline || ps[0].label || '')}</span>` : '<span class="vp-fold-n">まだありません</span>';
    if (sp._h !== h) { sp._h = h; sp.innerHTML = h; }
  }
  window.wkAiNoteFoldSum = foldSum;

  // 動画パネルを開いたとき（vpanel.js から）
  window.wkAiNoteMount = function (id) {
    render(id);
    if (!user()) { [1500, 5000].forEach(ms => setTimeout(() => { if (window.openVPanelId === id && user() && !stOf(id)) window.wkAiNoteMount(id); }, ms)); return; }
    load(id).then(() => {
      if (!isOwner() || subsOf[id]) return;
      const A = window._vpAiKit; if (!A) return;
      A.subsOf(id).then(r => { subsOf[id] = r; render(id); }).catch(() => {});
    });
  };

  // ── 範囲を選ぶ窓 ──
  const toSec = t => typeof t === 'number' ? t : (secOf(t) != null ? secOf(t) : (Number(t) || 0));
  function rangeData(id) {
    const v = video(id);
    const dur = Number(v?.duration) || Number(DK().duration?.(id)) || 0;
    const bms = (v?.bookmarks || []).map(b => ({ t: toSec(b.time), label: String(b.label || ''), star: b.star === true ? 1 : (Number(b.star) || 0) })).sort((a, b) => a.t - b.t);
    const divs = (v?.bmDividers || []).filter(d => d && String(d.label || '').trim()).map(d => ({ t: toSec(d.time), label: String(d.label || '') })).sort((a, b) => a.t - b.t);
    return { dur, bms, divs };
  }
  // 選んだものを範囲にする（隣り合うものは1つにつなぐ）。終わりは次の仕切り／ブックマーク、最後は動画の終わり（分からなければ null＝字幕の最後まで）
  function rangesOf(arr, sel, dur) {
    const out = [];
    [...sel].filter(k => arr[k]).sort((a, b) => a - b).forEach(k => {
      const r = { a: arr[k].t, b: k + 1 < arr.length ? arr[k + 1].t : (dur || null), labels: [arr[k].label].filter(Boolean) }, last = out[out.length - 1];
      if (last && last.b != null && r.a <= last.b) { last.b = r.b; last.labels.push(...r.labels); } else out.push(r);
    });
    return out.map(r => ({ a: r.a, b: r.b, label: r.labels.join(' ／ ').slice(0, 120) }));
  }
  function pickDialog(id) {
    return new Promise(resolve => {
      document.getElementById('vp-an-pick')?.remove();
      const D = rangeData(id), doc = stOf(id)?.doc, have = new Set(partsOf(doc).map(p => p.key));
      const now = Number(kit().nowSec?.());
      const cur = arr => { let k = -1; if (isFinite(now)) arr.forEach((x, i) => { if (x.t <= now) k = i; }); return k; };
      let mode = D.divs.length ? 'div' : D.bms.length ? 'bm' : 'all', taste = tasteGet();
      const sel = { div: new Set(), bm: new Set() };
      // 時刻を自分で打つ（v53.202・オーナー「手入力で区間決めるのもいるだろ」）。最初は今の位置から1分
      const pSec = x => { const t = String(x || '').trim().replace(/[０-９：]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)); if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return null; return t.split(':').reduce((n, q) => n * 60 + Number(q), 0); };
      const n0 = isFinite(now) ? Math.max(0, Math.floor(now)) : 0;
      const tm = { a: fmt(n0), b: fmt(D.dur ? Math.min(D.dur, n0 + 60) : n0 + 60) };
      const tmRange = () => { const a = pSec(tm.a), b = pSec(tm.b); if (a == null || b == null) return { err: '時刻は 1:23 の形で入れてください' }; if (b <= a) return { err: '終了は開始より後にしてください' }; if (D.dur && a >= D.dur) return { err: '開始が動画の長さより後ろです' }; const e = D.dur ? Math.min(b, D.dur) : b; return { r: { a, b: e, label: fmt(a) + '〜' + fmt(e) } }; };
      if (cur(D.divs) >= 0) sel.div.add(cur(D.divs));
      if (cur(D.bms) >= 0) sel.bm.add(cur(D.bms));
      const bg = document.createElement('div');
      bg.id = 'vp-an-pick'; bg.className = 'an-pick-bg';
      const picked = () => mode === 'all' ? [{ all: true }] : mode === 'time' ? (tmRange().r ? [tmRange().r] : []) : rangesOf(mode === 'div' ? D.divs : D.bms, sel[mode], D.dur);
      const draw = () => {
        const arr = mode === 'div' ? D.divs : D.bms;
        const rs = picked();
        const list = mode === 'time'
          ? `<div class="an-pick-all an-pick-time"><label><span>開始</span><input type="text" inputmode="numeric" data-tm="a" value="${esc(tm.a)}" placeholder="0:00"><button type="button" class="an-btn" data-tmnow="a">今の位置</button></label><label><span>終了</span><input type="text" inputmode="numeric" data-tm="b" value="${esc(tm.b)}" placeholder="1:00"><button type="button" class="an-btn" data-tmnow="b">今の位置</button></label><small class="an-pick-tmerr">${tmRange().err || ''}</small><small>動画を止めずに「今の位置」で決められます。短い範囲（1〜5分）ほど細かい解説になります。</small></div>`
          : mode === 'all'
          ? `<div class="an-pick-all">${D.dur ? `<span>動画の最初から最後まで（${fmt(D.dur)}）を1つの解説にします。</span>` : '<span>動画の最初から最後までを1つの解説にします。</span>'}${have.has('all') ? '<small>動画全体の解説はもうあります。作ると入れ替わります。</small>' : ''}<small>長い動画は、仕切りやブックマークで分けて作るほうが細かい解説になります。</small></div>`
          : arr.length ? arr.map((x, k) => `<label class="an-pick-r${sel[mode].has(k) ? ' on' : ''}"><input type="checkbox" data-k="${k}" ${sel[mode].has(k) ? 'checked' : ''}><em>${fmt(x.t)}</em><span ${U}>${esc(x.label || '（名前なし）')}</span>${x.star ? `<i>${'★'.repeat(Math.min(3, x.star))}</i>` : ''}</label>`).join('')
          : `<div class="an-pick-all"><span>${mode === 'div' ? 'この動画には仕切りがありません。' : 'この動画にはブックマークがありません。'}</span></div>`;
        const dup = rs.filter(r => !r.all && have.has(`r${Math.round(r.a)}_${Math.round(r.b || 0)}`)).length;
        bg.innerHTML = `<div class="an-pick" role="dialog">
          <div class="an-pick-hd"><b>📖 解説を作る</b><small>選んだ範囲の字幕だけを AI に渡します。メモには書きません。</small></div>
          <div class="an-pick-sc">
            <div class="an-pick-lb">範囲</div>
            <div class="an-pick-seg">${[['div', '仕切り'], ['bm', 'ブックマーク'], ['time', '時刻を指定'], ['all', '動画全体']].map(([k, n]) => `<button type="button" data-mode="${k}" class="${mode === k ? 'on' : ''}">${n}</button>`).join('')}</div>
            ${mode !== 'all' && mode !== 'time' && arr.length ? `<div class="an-pick-tools"><button type="button" class="an-btn" data-selall="1">全部選ぶ</button><button type="button" class="an-btn" data-selall="0">全部外す</button><small>隣り合うものは1つの範囲につなぎます</small></div>` : ''}
            <div class="an-pick-list">${list}</div>
            <div class="an-pick-lb">テイスト</div>
            <div class="an-pick-tastes">${TASTE_KEYS.map(k => `<button type="button" data-taste="${k}" class="${taste === k ? 'on' : ''}"><b>${TASTES[k].label}</b><small>${TASTES[k].hint}</small><i>${TASTES[k].ex}</i></button>`).join('')}</div>
          </div>
          <div class="an-pick-ft"><span class="an-pick-sum">${rs.length ? (rs[0].all ? '<span>動画全体</span>' : mode === 'time' ? `<span ${U}>${esc(rs[0].label)}</span>` : `<span>${rs.length}個の範囲</span>`) + (rs.length > 1 ? `<small>範囲ごとに1回ずつ AI を使います</small>` : '') + (dup ? `<small>作成済みの範囲は入れ替わります</small>` : '') : '<span>範囲を選んでください</span>'}</span>
            <button type="button" class="an-btn" data-cancel>キャンセル</button><button type="button" class="an-btn an-go" data-ok ${rs.length ? '' : 'disabled'}>解説を作る</button></div>
        </div>`;
      };
      const done = v => { bg.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
      const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
      bg.addEventListener('click', e => {
        if (e.target === bg || e.target.closest('[data-cancel]')) return done(null);
        const m = e.target.closest('[data-mode]'); if (m) { mode = m.dataset.mode; return draw(); }
        const tn = e.target.closest('[data-tmnow]'); if (tn) { const c = Number(kit().nowSec?.()); if (isFinite(c)) { tm[tn.dataset.tmnow] = fmt(Math.floor(c)); draw(); } return; }
        const t = e.target.closest('[data-taste]'); if (t) { taste = t.dataset.taste; return draw(); }
        const a = e.target.closest('[data-selall]'); if (a) { const arr = mode === 'div' ? D.divs : D.bms; sel[mode] = new Set(a.dataset.selall === '1' ? arr.map((_, i) => i) : []); return draw(); }
        if (e.target.closest('[data-ok]')) { const rs = picked(); if (!rs.length) return; tasteSet(taste); return done({ ranges: rs, taste }); }
      });
      // 打っている間は作り直さない（入力欄からカーソルが外れるため）。下の表示とボタンだけ合わせる
      bg.addEventListener('input', e => {
        const i = e.target.closest('input[data-tm]'); if (!i) return;
        tm[i.dataset.tm] = i.value; const q = tmRange();
        const er = bg.querySelector('.an-pick-tmerr'); if (er) er.textContent = q.err || '';
        const ok = bg.querySelector('[data-ok]'); if (ok) ok.disabled = !q.r;
        const sm = bg.querySelector('.an-pick-sum'); if (sm) sm.innerHTML = q.r ? `<span ${U}>${esc(q.r.label)}</span>` : '';
      });
      bg.addEventListener('change', e => {
        const c = e.target.closest('input[data-k]'); if (!c) return;
        const k = Number(c.dataset.k); if (c.checked) sel[mode].add(k); else sel[mode].delete(k);
        const sc = bg.querySelector('.an-pick-sc'), y = sc ? sc.scrollTop : 0; draw(); const s2 = bg.querySelector('.an-pick-sc'); if (s2) s2.scrollTop = y;
      });
      document.addEventListener('keydown', onKey, true);
      draw(); document.body.appendChild(bg);
    });
  }

  // 字幕（[M:SS] 本文 の行）から、範囲の行だけを取り出す
  function sliceTranscript(text, a, b) {
    const out = []; let last = null;
    String(text || '').split('\n').forEach(line => {
      const m = line.match(/^\[([^\]]+)\]/); const t = m ? secOf(m[1]) : null;
      if (t == null || t < a || (b != null && t >= b)) return;
      out.push(line); last = t;
    });
    return { text: out.join('\n'), last };
  }

  // ── 作る ──
  //   opt.ranges … [{all:true}] か [{a, b, label}]（渡さなければ範囲を選ぶ窓を出す）／opt.all … 動画全体／opt.taste／opt.yes … 作り直しを確かめない／opt.silent
  async function gen(id, opt) {
    opt = opt || {};
    const v = video(id);
    const say = m => { if (!opt.silent) window.toast?.(m, 7000); return { ok: false, error: m }; };
    if (!v || !(kit().isYt?.(v) || v.pt === 'gdrive')) return say('YouTube または Google Drive の動画のみ対応しています');
    const u = user(); if (!u) return say('ログインが必要です');
    if (!isOwner()) return say('この機能は今は使えません');
    if (busy) return say(busy.id === id ? '解説を作成中です' : 'ほかの動画の解説を作成中です。終わってから始めてください');
    const gdToken = v.pt === 'gdrive' ? window.getDriveTokenIfAvailable?.() : null;
    if (v.pt === 'gdrive' && !gdToken) return say('Google Drive の認証が必要です。動画を一度再生してください。');
    // 今の解説を先に確かめる（読めないまま作ると、あるものを知らずに上書きする）
    await load(id, stOf(id)?.load === 'err');
    if (stOf(id)?.load !== 'ok') return say('今の解説を確かめられませんでした。通信を確かめて、もう一度お試しください');
    if (busy) return say('解説を作成中です');
    let ranges = opt.ranges || (opt.all ? [{ all: true }] : null), taste = TASTES[opt.taste] ? opt.taste : tasteGet();
    if (!ranges) {
      const sb = subsOf[id]; if (sb && sb.ok && !sb.labels.length) return say('先に字幕生成が必要です');
      const pick = await pickDialog(id); if (!pick) return { ok: false, skipped: true };
      ranges = pick.ranges; taste = pick.taste;
      if (busy) return say('解説を作成中です');
    }
    const keyFor = r => r.all ? 'all' : `r${Math.round(r.a)}_${Math.round(r.b || 0)}`;
    const doc0 = stOf(id)?.doc || null;
    if (opt.confirm && !opt.yes && ranges.some(r => partOf(doc0, keyFor(r))) && !window.confirm('この解説を作り直しますか？\n今の解説は、新しいものができたら入れ替わります。')) return { ok: false, skipped: true };

    const J = window.wkAiJobs, start = Date.now(), SK = u.uid + '|' + id;
    busy = { id, start, uid: u.uid, i: 1, n: ranges.length }; delete fail[id];
    const goSee = () => { if (window.openVPanelId === id) show(id); else window.openVPanel?.(id); };
    const jset = () => J?.set('note', { phase: 'run', head: '解説を作成中', label: busy.n > 1 ? `${busy.i} / ${busy.n}` : '', title: v.title || '', vid: id, start, go: '', onGo: null });
    jset(); render(id); window.wkVpDrawerRefresh?.();
    const made = [], errs = []; let cost = 0;
    try {
      const tr = await kit().transcript(v, gdToken);
      const dur = Number(v.duration) || 0;
      for (let i = 0; i < ranges.length; i++) {
        const r = ranges[i]; busy.i = i + 1; jset(); render(id);
        try {
          let text = tr.text, a = null, b = null;
          if (!r.all) {
            const sl = sliceTranscript(tr.text, r.a, r.b);
            if (!sl.text) throw new Error('この範囲に字幕がありません');
            text = sl.text; a = Math.round(r.a); b = Math.round(r.b != null ? r.b : sl.last + 10);
          }
          const res = await fetch('/api/ai-summary', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: await u.getIdToken(), mode: 'chapters', source: 'ainote', transcript: text, taste,
              range: r.all ? '' : `${fmt(a)}〜${fmt(b)}`,
              title: v.title || '', channel: v.ch || v.channel || '', playlist: v.pl || '' }),
          });
          const d = await res.json().catch(() => ({}));
          if (!res.ok || !d.summary) throw new Error((d.error || ('HTTP ' + res.status)) + (d.detail ? `（${d.detail}）` : ''));
          if (d.cut) throw new Error('AI の返事が途中で切れました（' + d.cut + '）。範囲を短くして作り直してください');
          if (d.model) console.log('[ainote] model:', d.model, d.fellBack ? '（上のモデルが使えず今までのモデルで作成: ' + d.fellBack + '）' : '');
          let parsed;
          try { parsed = JSON.parse(String(d.summary).replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '').trim()); }
          catch (e) { throw new Error('結果を読み取れませんでした。もう一度お試しください'); }
          if (d.usage) console.log('[ainote] tokens:', d.usage, '/ 概算 $', d.costUsd);
          cost += Number(d.costUsd) || 0;
          const note = normNote(parsed, r.all ? { dur, tr: text } : { dur, a, b, tr: text });
          if (!note) throw new Error('AI が解説を返しませんでした');
          if (user()?.uid !== u.uid) throw new Error('アカウントが変わったので保存しませんでした');
          const key = r.all ? 'all' : `r${a}_${b}`, at = Date.now(), clipped = !!(d.clipped || (r.all && tr.clipped));
          const cur = stOf(id)?.doc || null, prev = partOf(cur, key);
          // その範囲の欄だけを、全部そろえて書く（前の欄が残らない）。ほかの範囲・ほかの欄には触らない
          const base = { v: VER, vid: id, title: v.title || '', at };
          const patch = r.all ? Object.assign(base, { note, noteAt: at, taste, clipped }) : Object.assign(base, { parts: { [key]: { a, b, label: String(r.label || ''), at, taste, clipped, note } } });
          await ref(u.uid, id).set(patch, { merge: true });
          const next = cur ? clone(cur) : {};
          if (r.all) Object.assign(next, patch); else { Object.assign(next, base); next.parts = Object.assign({}, next.parts, patch.parts); }
          S.set(SK, { load: 'ok', doc: next, p: Promise.resolve(next) });
          seenPart[id]?.delete(key); [...openSet(id)].forEach(x => { if (x.startsWith(key + ':')) openSet(id).delete(x); });
          made.push({ key, at, prev });
        } catch (e) { console.warn('[ainote] 失敗:', e); errs.push((r.all ? '' : `${fmt(r.a)}〜: `) + (e?.message || String(e))); }
      }
    } catch (e) { console.warn('[ainote] 失敗:', e); errs.push(e?.message || String(e)); }
    busy = null;
    if (made.length) writeIndex(u.uid, id);
    if (errs.length) fail[id] = errs.join(' ／ ') + (made.length ? '' : (partsOf(doc0).length ? '（今の解説はそのままです）' : ''));
    // 作り直した範囲は、前の解説に戻せる（今の解説がこの回のもののままのときだけ）
    const redo = made.filter(m => m.prev);
    const undo = redo.length ? async () => {
      if (user()?.uid !== u.uid) return;
      let n = 0;
      for (const m of redo) {
        const cur = stOf(id)?.doc, now = partOf(cur, m.key);
        if (!now || now.at !== m.at) continue;   // その後に作り直された・消された
        const p = m.prev;
        const patch = m.key === 'all' ? { note: p.note, noteAt: p.at, taste: p.taste || '', clipped: !!p.clipped } : { parts: { [m.key]: { a: p.a, b: p.b, label: p.label, at: p.at, taste: p.taste || '', clipped: !!p.clipped, note: p.note } } };
        try {
          await ref(u.uid, id).set(patch, { merge: true });
          const next = clone(cur); if (m.key === 'all') Object.assign(next, patch); else next.parts = Object.assign({}, next.parts, patch.parts);
          S.set(SK, { load: 'ok', doc: next, p: Promise.resolve(next) }); n++;
        } catch (e) { window.toast?.('戻せませんでした: ' + (e?.message || e), 7000); }
      }
      if (n) { writeIndex(u.uid, id); render(id); }
      window.toast?.(n ? '↩ 前の解説に戻しました' : '戻せませんでした（その後に作り直されています）');
    } : null;
    if (!made.length) J?.set('note', { phase: 'fail', head: '解説を作れませんでした', label: fail[id] || '', title: v.title || '', go: '' });
    else if (undo) J?.set('note', { phase: 'done', head: '解説を作り直しました', label: errs.length ? `${errs.length}件は作れませんでした` : '', title: v.title || '', go: '前の解説に戻す', goOnly: true, onGo: undo, ttl: 90000 });
    else J?.set('note', { phase: 'done', head: '解説ができました', label: (made.length > 1 ? `${made.length}件` : '') + (errs.length ? ` ${errs.length}件は作れませんでした` : ''), title: v.title || '', go: '見る', onGo: goSee, ttl: 60000 });
    render(id); window.wkVpDrawerRefresh?.();
    return made.length ? { ok: true, n: made.length, cost, undo, errors: errs } : { ok: false, error: fail[id] || '' };
  }
  // 索引（Notes タブの一覧用）: その動画の1件ぶんだけ足す。書けなくても解説は保存済みなので、失敗は知らせるだけ
  function writeIndex(uid, id) {
    const doc = stOf(id)?.doc, ps = partsOf(doc);
    if (!ps.length) return;
    idxRef(uid).set({ items: { [keyOf(id)]: { vid: id, title: doc.title || '', head: ps[0].note.headline || '', n: ps.length, at: doc.at || Date.now() } } }, { merge: true })
      .catch(e => console.warn('[ainote] 一覧に載せられませんでした:', e));
  }
  window.wkAiNoteGen = gen;

  // ── 消す（その範囲の1欄だけ・確かめてから） ──
  async function del(id, key, opt) {
    const u = user(), st = stOf(id);
    if (!u || !isOwner() || busy || !st || st.load !== 'ok' || !partOf(st.doc, key)) return { ok: false };
    if (!(opt && opt.yes) && !window.confirm('この解説を消しますか？\n消えるのはこの範囲の解説だけです（メモ・ブックマークは変わりません）。')) return { ok: false, skipped: true };
    const DEL = firebase.firestore.FieldValue.delete();
    try {
      await ref(u.uid, id).update(key === 'all' ? { note: DEL, noteAt: DEL } : { ['parts.' + key]: DEL });
      const next = clone(st.doc); if (key === 'all') { delete next.note; delete next.noteAt; } else if (next.parts) delete next.parts[key];
      const left = partsOf(next).length;
      S.set(u.uid + '|' + id, { load: 'ok', doc: left ? next : null, p: Promise.resolve(left ? next : null) });
      if (left) writeIndex(u.uid, id); else idxRef(u.uid).update({ ['items.' + keyOf(id)]: DEL }).catch(() => {});
      render(id); window.toast?.('解説を消しました');
      return { ok: true };
    } catch (e) { window.toast?.('消せませんでした: ' + (e?.message || e), 7000); return { ok: false, error: String(e?.message || e) }; }
  }
  window.wkAiNoteDel = del;

  // 解説の欄を開いて見せる
  function show(id) {
    window.wkVpFoldOpen?.('note');
    const row = document.getElementById('vp-note-row-' + id);
    if (row && row.style.display !== 'none') row.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  // ⚙ の「AI」の行から: 解説があれば開いて見せる・無ければ範囲を選ぶ窓
  window.wkAiNoteGo = async function (id) {
    show(id);
    const doc = await load(id);
    if (!doc && stOf(id)?.load === 'ok') return gen(id);
    return { ok: true, shown: true };
  };
  // ⚙ の「AI」の行が読む（vp-ai.js）
  window.wkAiNoteState = function (id) {
    const st = stOf(id);
    return { has: !!(st && st.doc), loaded: !!st && st.load === 'ok', busy: busy ? { id: busy.id, start: busy.start } : null };
  };
  // 検査用（読むだけ）
  window._wkAiNoteKit = { gapsOf, normNote, secOf, keyOf, load, state: stOf, partsOf, rangesOf, sliceTranscript, TASTES, pick: pickDialog };

  // ── 押したとき（欄の中だけ） ──
  document.addEventListener('click', e => {
    const box = e.target.closest?.('.vp-an[data-vid]'); if (!box) return;
    const id = box.dataset.vid, here = window.openVPanelId === id;
    const lp = e.target.closest('[data-an-lp]');
    if (lp) {   // 区間の札: くり返し再生（もう一度押すと止まる）。ほかの動画ならその位置から開く
      const [a, b] = lp.dataset.anLp.split('|').map(Number);
      if (!here) { window.vpOpenAt?.(id, a); return; }
      const K = DK(), ls = K.loopState?.() || {};
      if (ls.on && Math.abs(ls.a - a) < 0.5 && Math.abs(ls.b - b) < 0.5) K.loopStop?.(); else if (K.loop) K.loop(a, b); else kit().seek?.(a);
      markLoop(); return;
    }
    const sv = e.target.closest('[data-an-sv]');
    if (sv) {   // その区間をループに保存（ループの保存のカードを開くだけ。保存はカードで決める）
      const [a, b] = sv.dataset.anSv.split('|').map(Number);
      const li = sv.closest('li'), sec = sv.closest('.an-tq');
      const name = (li?.querySelector('span')?.textContent || sv.previousElementSibling?.querySelector('span')?.textContent || sec?.querySelector('.an-tq-h b')?.textContent || '').replace(/^\d+\.\s*/, '').slice(0, 40);
      window.wkDrillFromRange?.(id, a, b, name); return;
    }
    const t = e.target.closest('[data-an-t]');
    if (t) { const sec = Number(t.dataset.anT) || 0; if (here) kit().seek?.(sec); else window.vpOpenAt?.(id, sec); return; }
    const op = openSet(id), doc = stOf(id)?.doc;
    const m = e.target.closest('[data-an-map]');
    if (m) { op.add(m.dataset.anMap); render(id); box.querySelector(`[data-an-sec="${m.dataset.anMap}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    const g = e.target.closest('[data-an-tog]');
    if (g) { const k = g.dataset.anTog; if (op.has(k)) op.delete(k); else op.add(k); render(id); return; }
    const a = e.target.closest('[data-an-all]');
    if (a) { const [K, on] = a.dataset.anAll.split('|'), p = partOf(doc, K); if (!p) return;
      p.note.sections.forEach((_, i) => { if (on === '1') op.add(K + ':' + i); else op.delete(K + ':' + i); }); render(id); return; }
    if (e.target.closest('[data-an-gen]')) { gen(id); return; }
    const rg = e.target.closest('[data-an-regen]');
    if (rg) { const p = partOf(doc, rg.dataset.anRegen); if (p) gen(id, { ranges: [p.key === 'all' ? { all: true } : { a: p.a, b: p.b, label: p.label }], taste: p.taste, confirm: true }); return; }
    const dl = e.target.closest('[data-an-del]');
    if (dl) { del(id, dl.dataset.anDel); return; }
    if (e.target.closest('[data-an-retry]')) { load(id, true); render(id); return; }
  }, true);   // 動画パネルは中のクリックを外へ伝えないので、先に受け取る（capture）
})();
