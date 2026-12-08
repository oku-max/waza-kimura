// ═══ 解説ノート（v53.200・オーナー決定 mock-ainote.html の A＋B） ═══
// 住み分け（オーナー決定 2026-12-07）: ブックマークの説明＝AI ／ 解説ノート＝AI が字幕から作る「咀嚼した解説」／ メモ＝自分だけ。
// ここは解説ノート。メモ（v.memo）にもブックマークにも動画のデータにも1文字も書かない。
//
// 保存: 動画1本につき1つ。Firestore users/{uid}/data/ainote_<動画id>  = { v, vid, title, at, clipped, note }
//       一覧用の索引   users/{uid}/data/ainoteIndex               = { items: { <動画id>: { vid, title, head, at } } }
//   ・字幕（ytsub_）と同じ考え方で、動画の保存（videos.json）とは別の文書に置く。
//   ・書くのは「AI が中身のある解説を返したとき」だけ。空・読めない返事では書かない＝今ある解説を空で上書きしない。
//   ・作り直すときも、新しい解説ができるまで前の解説はそのまま。できた後 90 秒は「前の解説に戻す」。
//   ・今の解説を読めなかったとき（通信の失敗）は作り始めない（あるものを知らずに上書きしない）。
//   ・索引は1件ぶんの欄だけを足す（merge）。ほかの動画の分に触らない。索引を書けなくても解説そのものは保存済み。
// 作るのはオーナーだけ（サーバーがオーナー以外を断る）。字幕が要る。開くたびに作り直さない。
// 画面: 動画パネルの「📖 解説」の欄（器は vpanel.js・ブックマークとメモの間）と、⛶ で大きく読む形（vpNoteFocusToggle）。
(function () {
  'use strict';
  const PREFIX = 'ainote_', INDEX = 'ainoteIndex', VER = 1;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kit = () => window._vpNoteKit || {};
  const user = () => window._firebaseCurrentUser?.() || null;
  const isOwner = () => !!window.wkIsOwner?.();
  const video = id => (window.videos || []).find(x => x.id === id) || null;
  const keyOf = id => String(id || '').replace(/[^\w-]/g, '_').slice(0, 180);
  const db = () => firebase.firestore();
  const ref = (uid, id) => db().collection('users').doc(uid).collection('data').doc(PREFIX + keyOf(id));
  const idxRef = uid => db().collection('users').doc(uid).collection('data').doc(INDEX);
  const fmt = t => { t = Math.max(0, Math.floor(Number(t) || 0)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };

  // ── 状態（画面の中だけ） ──
  const S = new Map();      // uid|動画id → { load:'ing'|'ok'|'err', doc, p }
  const subsOf = {};        // 動画id → _vpAiKit.subsOf の結果（字幕があるか）
  const fail = {};          // 動画id → 直前の失敗の理由
  const opened = {};        // 動画id → 開いているパートの番号の Set
  let busy = null;          // { id, start, uid }（作成中は1つだけ）
  let clock = null;
  const stOf = id => { const u = user(); return u ? S.get(u.uid + '|' + id) || null : null; };

  // ── 読む（読めなかったことを「無い」と覚えない） ──
  function load(id, force) {
    const u = user(); if (!u) return Promise.resolve(null);
    const k = u.uid + '|' + id; let st = S.get(k);
    if (st && !force && (st.load === 'ok' || st.load === 'ing')) return st.p;
    st = { load: 'ing', doc: st ? st.doc : null }; S.set(k, st);
    st.p = ref(u.uid, id).get().then(snap => {
      const d = snap.exists ? snap.data() : null;
      st.doc = d && d.note && Array.isArray(d.note.sections) && d.note.sections.length ? d : null;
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
  function normNote(raw, dur) {
    let root = Array.isArray(raw) ? raw[0] : raw;
    if (root && typeof root === 'object' && !Array.isArray(root.sections) && root.note && typeof root.note === 'object') root = root.note;
    if (!root || typeof root !== 'object') return null;
    const T = x => { const t = secOf(x); return t != null && (!dur || t <= dur + 5) ? t : null; };   // 動画の長さより後ろの時刻は使わない
    const items = (list, n) => (Array.isArray(list) ? list : []).map(x => {
      if (typeof x === 'string') return { text: str(x, 400), t: null };
      if (Array.isArray(x)) return { text: str(x[0], 400), t: T(x[1]) };
      return x && typeof x === 'object' ? { text: str(x.text, 400), t: T(x.t != null ? x.t : x.start) } : null;
    }).filter(x => x && x.text).slice(0, n);
    const TYPES = ['theory', 'procedure', 'live', 'drill'];
    const sections = (Array.isArray(root.sections) ? root.sections : []).slice(0, 60).map(s => {
      if (!s || typeof s !== 'object') return null;
      const steps = items(s.steps, 30), points = items(s.points, 20), ng = items(s.ng, 10);
      const name = str(s.name, 80), why = str(s.why, 900);
      if (!name || !(why || steps.length || points.length)) return null;
      const ts = [...steps, ...points, ...ng].map(x => x.t).filter(t => t != null);
      let a = T(s.start), b = T(s.end);
      if (a == null && ts.length) a = Math.min(...ts);
      if (b == null && ts.length) b = Math.max(...ts);
      if (a != null && b != null && b < a) b = null;
      return { type: TYPES.includes(s.type) ? s.type : 'procedure', name, a, b, when: str(s.when, 140), why, steps, points, ng };
    }).filter(Boolean);
    if (!sections.length) return null;
    return {
      headline: str(root.headline, 160), lead: str(root.lead, 800), map: root.map === true, sections,
      common: (Array.isArray(root.common) ? root.common : []).map(x => str(x, 260)).filter(Boolean).slice(0, 8),
      check: (Array.isArray(root.check) ? root.check : []).map(c => ({ q: str(c && c.q, 220), a: str(c && c.a, 700) })).filter(c => c.q && c.a).slice(0, 8),
    };
  }

  // ── 描く ──
  // AI が書いた文には data-user-text（英語表示で訳さない）。見出し・ボタンの文字は訳す。
  const U = 'data-user-text';
  const TYPE_JA = { theory: '考え方', procedure: '手順', live: '実戦', drill: 'ドリル' };
  const chip = t => t == null ? '' : `<button type="button" class="an-chip" data-an-t="${t}" title="この場面へ">${fmt(t)}</button>`;
  function openSet(id) { return opened[id] || (opened[id] = new Set([0])); }
  function noteHTML(id, doc) {
    const n = doc.note, op = openSet(id);
    const map = n.map ? n.sections.map((s, i) => s.when ? `<button type="button" class="an-map-r" data-an-map="${i}"><i ${U}>${esc(s.when)}</i><b ${U}>${esc(s.name)}</b></button>` : '').join('') : '';
    const allOpen = n.sections.every((_, i) => op.has(i));
    const sec = (s, i) => {
      const li = x => `<li><span ${U}>${esc(x.text)}</span>${chip(x.t)}</li>`;
      return `<div class="an-tq${op.has(i) ? '' : ' shut'}" data-an-sec="${i}">
        <div class="an-tq-h" data-an-tog="${i}"><span class="an-ty an-ty-${s.type}">${TYPE_JA[s.type]}</span><b ${U}>${i + 1}. ${esc(s.name)}</b>${s.a != null ? `<em>${fmt(s.a)}${s.b != null && s.b > s.a ? '–' + fmt(s.b) : ''}</em>` : ''}<u>${op.has(i) ? '▴' : '▾'}</u></div>
        <div class="an-tq-b">
          ${s.a != null ? `<button type="button" class="an-play" data-an-t="${s.a}">▶ <span>このパートを再生</span></button>` : ''}
          ${s.when ? `<div class="an-when"><b>こういうとき</b><span ${U}>${esc(s.when)}</span></div>` : ''}
          ${s.why ? `<p class="an-why" ${U}>${esc(s.why)}</p>` : ''}
          ${s.steps.length ? `<ol>${s.steps.map(li).join('')}</ol>` : ''}
          ${s.points.length ? `<ul>${s.points.map(li).join('')}</ul>` : ''}
          ${s.ng.map(x => `<div class="an-ng"><b>⚠ よくある失敗</b><span ${U}>${esc(x.text)}</span>${chip(x.t)}</div>`).join('')}
        </div></div>`;
    };
    const d = new Date(doc.at || 0);
    const when = doc.at ? `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` : '';
    return `${n.headline ? `<h3 class="an-hl" ${U}>${esc(n.headline)}</h3>` : ''}
      ${n.lead ? `<p class="an-ld" ${U}>${esc(n.lead)}</p>` : ''}
      ${map ? `<h4>判断の地図</h4><div class="an-map">${map}</div>` : ''}
      <h4 class="an-h4row"><span>パートごとの解説</span><button type="button" class="an-btn" data-an-all="${allOpen ? 0 : 1}">${allOpen ? 'すべて閉じる' : 'すべて開く'}</button></h4>
      ${n.sections.map(sec).join('')}
      ${n.common.length ? `<h4>全体を通しての共通点</h4><ul class="an-com">${n.common.map(c => `<li ${U}>${esc(c)}</li>`).join('')}</ul>` : ''}
      ${n.check.length ? `<h4>理解チェック</h4>${n.check.map(c => `<details class="an-q"><summary ${U}>${esc(c.q)}</summary><p ${U}>${esc(c.a)}</p></details>`).join('')}` : ''}
      <div class="an-ft"><span><span>字幕から AI が再構成した解説です。講師の言葉そのものではありません。</span>${doc.clipped ? '<span>字幕が長いため、後半は入っていません。</span>' : ''}${when ? ` <span class="an-date">${when}</span>` : ''}</span>
        ${isOwner() ? `<button type="button" class="an-btn" data-an-regen ${busy ? 'disabled' : ''}>作り直す</button>` : ''}</div>`;
  }
  function emptyHTML(id) {
    const v = video(id), ok = v && (kit().isYt?.(v) || v.pt === 'gdrive');
    if (!ok) return `<div class="an-empty"><span>解説を作れるのは YouTube と Google Drive の動画だけです。</span></div>`;
    const sb = subsOf[id];
    const noSub = sb && sb.ok && !sb.labels.length;
    return `<div class="an-empty">
      <span>この動画の解説はまだありません。</span>
      <small>字幕から AI が1回だけ作って保存します。メモ・ブックマークには書きません。</small>
      ${noSub ? `<small class="an-warn">先に字幕生成が必要です（⚙ の「AI」の「字幕生成」）</small>` : ''}
      <button type="button" class="an-btn an-go" data-an-gen ${noSub || busy ? 'disabled' : ''}>解説を作る</button></div>`;
  }
  function render(id) {
    const row = document.getElementById('vp-note-row-' + id), el = document.getElementById('vp-note-' + id);
    if (!row || !el) return;
    const u = user(), st = stOf(id), doc = st ? st.doc : null;
    // 作れるのはオーナーだけ。ほかの人には、解説がある動画でだけ出す（無い欄を見せない）
    const show = !!u && (isOwner() || !!doc);
    row.style.display = show ? '' : 'none';
    el.dataset.vid = id;
    let h = '';
    if (show) {
      if (busy && busy.id === id) h += `<div class="an-busy"><span class="vp-flow-spin"></span><span>解説を作成中…</span> <span class="an-el">${fmt((Date.now() - busy.start) / 1000)}</span><small>1〜3分かかります。ほかの操作をしていて大丈夫です。</small></div>`;
      else if (fail[id]) h += `<div class="an-fail"><b>解説を作れませんでした</b><span ${U}>${esc(fail[id])}</span></div>`;
      if (doc) h += noteHTML(id, doc);
      else if (!st || st.load === 'ing') h += `<div class="an-empty"><span>読み込み中…</span></div>`;
      else if (st.load === 'err') h += `<div class="an-empty"><span>解説を読み込めませんでした。</span><button type="button" class="an-btn" data-an-retry>もう一度読み込む</button></div>`;
      else if (!(busy && busy.id === id)) h += emptyHTML(id);
    }
    if (el._h !== h) { el._h = h; el.innerHTML = h; }
    foldSum(id);
    if (busy && !clock) clock = setInterval(() => {
      if (!busy) { clearInterval(clock); clock = null; return; }
      document.querySelectorAll('.vp-an .an-el').forEach(e => { e.textContent = fmt((Date.now() - busy.start) / 1000); });
    }, 1000);
  }
  // 畳んだ見出しに、解説の題を出す（vpanel.js の _foldSum から）
  function foldSum(id) {
    const sp = document.getElementById('vp-fold-sum-note-' + id); if (!sp) return;
    let folded = false; try { folded = (JSON.parse(localStorage.getItem('wk_vpFold') || '{}') || {}).note === true; } catch (_) {}
    const doc = stOf(id)?.doc;
    const h = !folded ? '' : busy && busy.id === id ? '<span class="vp-fold-n">作成中…</span>' : doc ? `<span class="vp-fold-tags" ${U}>${esc(doc.note.headline || doc.title || '')}</span>` : '<span class="vp-fold-n">まだありません</span>';
    if (sp._h !== h) { sp._h = h; sp.innerHTML = h; }
  }
  window.wkAiNoteFoldSum = foldSum;

  // 動画パネルを開いたとき（vpanel.js から）
  window.wkAiNoteMount = function (id) {
    render(id);
    if (!user()) { [1500, 5000].forEach(ms => setTimeout(() => { if (window.openVPanelId === id && user() && !stOf(id)) window.wkAiNoteMount(id); }, ms)); return; }
    load(id).then(doc => {
      if (doc || !isOwner() || subsOf[id]) return;
      const A = window._vpAiKit; if (!A) return;
      A.subsOf(id).then(r => { subsOf[id] = r; render(id); }).catch(() => {});
    });
  };

  // ── 作る ──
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
    const prev = await load(id, stOf(id)?.load === 'err');
    if (stOf(id)?.load !== 'ok') return say('今の解説を確かめられませんでした。通信を確かめて、もう一度お試しください');
    if (busy) return say('解説を作成中です');
    if (prev && !opt.yes && !window.confirm('解説を作り直しますか？\n今の解説は、新しいものができたら入れ替わります。')) return { ok: false, skipped: true };

    const J = window.wkAiJobs, start = Date.now();
    busy = { id, start, uid: u.uid }; delete fail[id];
    const goSee = () => { if (window.openVPanelId === id) show(id); else window.openVPanel?.(id); };
    J?.set('note', { phase: 'run', head: '解説を作成中', label: '', title: v.title || '', vid: id, start, go: '', onGo: null });
    render(id); window.wkVpDrawerRefresh?.();
    try {
      const tr = await kit().transcript(v, gdToken);
      const res = await fetch('/api/ai-summary', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: await u.getIdToken(), mode: 'chapters', source: 'ainote', transcript: tr.text,
          title: v.title || '', channel: v.ch || v.channel || '', playlist: v.pl || '' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.summary) throw new Error((d.error || ('HTTP ' + res.status)) + (d.detail ? `（${d.detail}）` : ''));
      let parsed;
      try { parsed = JSON.parse(String(d.summary).replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '').trim()); }
      catch (e) { throw new Error('結果を読み取れませんでした。もう一度お試しください'); }
      if (d.usage) console.log('[ainote] tokens:', d.usage, '/ 概算 $', d.costUsd);
      const note = normNote(parsed, Number(v.duration) || 0);
      if (!note) throw new Error('AI が解説を返しませんでした' + (prev ? '（今の解説はそのままです）' : ''));
      if (user()?.uid !== u.uid) throw new Error('アカウントが変わったので保存しませんでした');
      const doc = { v: VER, vid: id, title: v.title || '', at: Date.now(), clipped: !!(d.clipped || tr.clipped), note };
      await ref(u.uid, id).set(doc, { merge: true });   // note の欄は毎回全部そろえて書く（前の欄が残らない）。ほかの欄（あとで足す「聞く」の答え等）は消さない
      S.set(u.uid + '|' + id, { load: 'ok', doc, p: Promise.resolve(doc) });
      opened[id] = new Set([0]);
      writeIndex(u.uid, id, doc);
      busy = null;
      // 作り直したときは、前の解説に戻せる（今の解説がこの回のもののままのときだけ）
      const undo = prev ? async () => {
        const cur = stOf(id)?.doc;
        if (!cur || cur.at !== doc.at || user()?.uid !== u.uid) { window.toast?.('戻せませんでした（その後に作り直されています）'); return; }
        try {
          await ref(u.uid, id).set(prev, { merge: true });
          S.set(u.uid + '|' + id, { load: 'ok', doc: prev, p: Promise.resolve(prev) });
          writeIndex(u.uid, id, prev); render(id);
          window.toast?.('↩ 前の解説に戻しました');
        } catch (e) { window.toast?.('戻せませんでした: ' + (e?.message || e), 7000); }
      } : null;
      J?.set('note', undo ? { phase: 'done', head: '解説を作り直しました', label: '', title: v.title || '', go: '前の解説に戻す', goOnly: true, onGo: undo, ttl: 90000 }
                          : { phase: 'done', head: '解説ができました', label: '', title: v.title || '', go: '見る', onGo: goSee, ttl: 60000 });
      render(id); window.wkVpDrawerRefresh?.();
      return { ok: true, cost: Number(d.costUsd) || 0, undo };
    } catch (e) {
      busy = null;
      console.warn('[ainote] 失敗:', e);
      fail[id] = e?.message || String(e);
      J?.set('note', { phase: 'fail', head: '解説を作れませんでした', label: fail[id], title: v.title || '', go: '' });
      render(id); window.wkVpDrawerRefresh?.();
      return { ok: false, error: fail[id] };
    }
  }
  // 索引（Notes タブの一覧用）: その動画の1件ぶんだけ足す。書けなくても解説は保存済みなので、失敗は知らせるだけ
  function writeIndex(uid, id, doc) {
    idxRef(uid).set({ items: { [keyOf(id)]: { vid: id, title: doc.title || '', head: doc.note.headline || '', at: doc.at } } }, { merge: true })
      .catch(e => console.warn('[ainote] 一覧に載せられませんでした:', e));
  }
  window.wkAiNoteGen = gen;

  // 解説の欄を開いて見せる
  function show(id) {
    window.wkVpFoldOpen?.('note');
    const row = document.getElementById('vp-note-row-' + id);
    if (row && row.style.display !== 'none') row.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  // ⚙ の「AI」の行から: 解説があれば開いて見せる・無ければ作る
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
  window._wkAiNoteKit = { normNote, secOf, keyOf, load, state: stOf };

  // ── 押したとき（欄の中だけ） ──
  document.addEventListener('click', e => {
    const box = e.target.closest?.('.vp-an[data-vid]'); if (!box) return;
    const id = box.dataset.vid;
    const t = e.target.closest('[data-an-t]');
    if (t) {   // ▶時刻: 開いている動画ならその場で飛ぶ。違う動画ならその位置から開く
      const sec = Number(t.dataset.anT) || 0;
      if (window.openVPanelId === id) kit().seek?.(sec); else window.vpOpenAt?.(id, sec);
      return;
    }
    const op = openSet(id), n = stOf(id)?.doc?.note;
    const m = e.target.closest('[data-an-map]');
    if (m) {
      const i = Number(m.dataset.anMap); op.add(i); render(id);
      box.querySelector(`[data-an-sec="${i}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    const g = e.target.closest('[data-an-tog]');
    if (g) { const i = Number(g.dataset.anTog); if (op.has(i)) op.delete(i); else op.add(i); render(id); return; }
    const a = e.target.closest('[data-an-all]');
    if (a && n) { op.clear(); if (a.dataset.anAll === '1') n.sections.forEach((_, i) => op.add(i)); render(id); return; }
    if (e.target.closest('[data-an-gen]')) { gen(id); return; }
    if (e.target.closest('[data-an-regen]')) { gen(id); return; }
    if (e.target.closest('[data-an-retry]')) { load(id, true); render(id); return; }
  }, true);   // 動画パネルは中のクリックを外へ伝えないので、先に受け取る（capture）
})();
