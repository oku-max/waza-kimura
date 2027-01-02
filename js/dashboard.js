// ═══ Dashboard（v53.328・試験版・オーナーだけ）═══
// オーナー（2026-12-18）「現在地を知れるようにする」「パーツ、パーツっていう考え方。表示させる・させない、大きさ、ドラッグ＆ドロップ」
// 「つぶやきを AI に拾ってもらう」「頻度は実験的にいろいろ試せるように全部」「自由入力のパーツ（目標・直近の課題・自分への一言）」。
// 見本: mock-dashboard.html。
//
// 【保存】
//   ・並び・大きさ・AI の頻度・AI のまとめ・自由なパーツ … Firestore users/{uid}/data/dashboard（firebase.js の _dashStart）
//     と、この端末の控え localStorage `wk_dash`。欄ごとに at を持ち、新しい方を採る。書くのは変えた欄だけ。消す書き方はしない
//     （自由なパーツの削除も {id, del:true, at} の印）。ほかのアカウントの控えは使わない・送らない。
//   ・見た日の記録 … data/playLog（firebase.js の _playLogAdd。足すだけ）。
//   ・この端末だけの好み（ジャンルの集計に使うタグ・今日の動画の「別の1本」）… localStorage `wk_dashPrefs`。
// 【読むだけ】動画・つぶやき・ノート・ループ・★・カウンター列・続きから再生の位置。どれにも書かない。
//   書くのは、つぶやきの欄の「書く」（ふだんの「書く」と同じ _commit を通る＝足すだけ）だけ。
(function () {
  'use strict';
  const LS = 'wk_dash', LP = 'wk_dashPrefs', DAY = 86400000;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);
  const now = () => Date.now();
  const toast = m => window.toast?.(m);
  const owner = () => !!window.wkIsOwner?.();
  const curUid = () => window._firebaseCurrentUser?.()?.uid || null;

  // ── 状態 ──
  let S = { uid: null, layout: null, conf: null, sums: {}, cards: {} };
  try { const r = JSON.parse(localStorage.getItem(LS) || 'null'); if (r && typeof r === 'object') S = { uid: r.uid || null, layout: r.layout || null, conf: r.conf || null, sums: r.sums || {}, cards: r.cards || {} }; } catch (e) {}
  let P = {};
  try { P = JSON.parse(localStorage.getItem(LP) || '{}') || {}; } catch (e) { P = {}; }
  const saveLocal = () => { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} };
  const saveP = () => { try { localStorage.setItem(LP, JSON.stringify(P)); } catch (e) {} };
  let unsent = 0;
  const push = (path, val) => { const ok = window._dashPush?.(path, val); if (!ok) { unsent++; syncDraw(); } return ok; };
  // 同期の状態（v53.330）。ほかの端末に出ないとき、どこで止まっているかを画面で見る。表示だけ・保存しない
  const hm = t => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function syncHTML() {
    const st = window._dashSyncState?.(); if (!st) return '';
    if (st.read === 'fail') return `<span class="db-sync bad">クラウドを読めていません（${esc(st.readErr)}）。この端末で変えたものはほかの端末に届きません</span>`;
    if (st.wErr) return `<span class="db-sync bad">クラウドに保存できませんでした（${esc(st.wErr)}・${hm(st.wErrAt)}）。ほかの端末には届いていません</span>`;
    if (!st.ready) return `<span class="db-sync">クラウドを読み込み中…${unsent ? `（送れていない変更 ${unsent}件・読み終えたら送ります）` : ''}</span>`;
    return `<span class="db-sync ok">同期中${st.sentAt ? ` · 最後に送った ${hm(st.sentAt)}` : ''}${st.recvAt ? ` · ほかの端末から受け取った ${hm(st.recvAt)}` : ''}</span>`;
  }
  function syncDraw() { const el = $('db-sync'); if (el) el.innerHTML = syncHTML(); }

  const SIZES = ['S', 'M', 'L'];
  // v53.332: クラウドには並びを「キー|大きさ」の文字の並びで書く。Firestore は配列の中に配列を持てず、
  // [['today','L'],…] のまま送ると invalid-argument で全部断られていた（オーナーの画面「クラウドに保存できませんでした（invalid-argument）」）
  const layoutOut = l => ({ list: l.list.map(x => x[0] + '|' + x[1]), at: l.at, ...(l.all ? { all: Number(l.all) || 1 } : {}) });
  const layoutIn = l => (l && Array.isArray(l.list) && l.list.every(x => typeof x === 'string'))
    ? { ...l, list: l.list.map(x => { const i = x.lastIndexOf('|'); return [x.slice(0, i), x.slice(i + 1)]; }) } : l;
  const okLayout = l => l && Array.isArray(l.list) && Number(l.at) > 0 && l.list.every(x => Array.isArray(x) && typeof x[0] === 'string' && SIZES.includes(x[1]));
  const okConf = c => c && ['month', 'week', 'manual', 'count'].includes(c.freq) && Number(c.at) > 0;
  const okSum = (x, id) => x && typeof x === 'object' && x.id === id && Number(x.at) > 0;
  const okCard = (x, id) => x && typeof x === 'object' && x.id === id && Number(x.at) > 0;

  // クラウドの中身を受け取る。手元の方が新しい欄は [path, val] で返す（読み終えた直後に送る）
  function applyRemote(d, uid, initial) {
    d = d || {};
    if (S.uid && S.uid !== uid) S = { uid, layout: null, conf: null, sums: {}, cards: {} };   // ほかのアカウントの控えは使わない
    const mine = S.uid === uid || !S.uid;
    const out = [];
    const one = (k, ok) => {
      const dk = k === 'layout' ? layoutIn(d[k]) : d[k];
      const c = ok(dk) ? dk : null, l = ok(S[k]) ? S[k] : null;
      if (c && (!l || Number(c.at) > Number(l.at))) S[k] = c;
      else if (l && initial && mine && (!c || Number(l.at) > Number(c.at))) out.push([[k], k === 'layout' ? layoutOut(l) : l]);
    };
    one('layout', okLayout); one('conf', okConf);
    for (const k of ['sums', 'cards']) {
      const ok = k === 'sums' ? okSum : okCard;
      const cm = (d[k] && typeof d[k] === 'object') ? d[k] : {};
      for (const id of Object.keys(cm)) if (ok(cm[id], id) && (!S[k][id] || Number(cm[id].at) > Number(S[k][id].at))) S[k][id] = cm[id];
      if (initial && mine) for (const id of Object.keys(S[k])) if (ok(S[k][id], id) && (!cm[id] || Number(S[k][id].at) > Number(cm[id].at))) out.push([[k, id], S[k][id]]);
    }
    S.uid = uid; saveLocal();
    if (visible() && !D) draw();
    return out;
  }

  // ── 並び ──
  // v53.331: 最初から全部のパーツを出す（オーナー「全部のパーツを出して」）。前の版で並びを保存していた人には、
  // クラウドを読み終えた後に1回だけ足りないパーツを最後に足す（印 all・足すだけ・並び・大きさ・隠したものの判断は前のまま）
  const DEF = [['today', 'L'], ['aisum', 'L'], ['resume', 'M'], ['top', 'M'], ['murmur', 'M'], ['issues', 'M'], ['genre', 'S'], ['recent', 'S'],
    ['todo', 'S'], ['picks', 'M'], ['counter', 'S'], ['stats', 'M'], ['cal', 'L'], ['buried', 'S'], ['added', 'S'], ['notes', 'S'], ['suggest', 'M']];
  // 自由なパーツは、隠した印（c.hidden）が無ければ出す。並びに入っていなければ最後に足す（v53.331）。
  // 前は並び（layout・端末どうしで新しい方を採る1つの値）に入っているときだけ出したので、ほかの端末の並びが新しいと、
  // 作ったパーツが届いていても出なかった
  const layout = () => {
    const base = (okLayout(S.layout) ? S.layout.list : DEF).filter(([k]) => W[k] || (k.startsWith('free:') && card(k.slice(5)) && !card(k.slice(5)).hidden));
    const has = new Set(base.map(x => x[0]));
    const extra = Object.values(S.cards).filter(c => c && !c.del && !c.hidden && !has.has('free:' + c.id)).sort((a, b) => (a.made || 0) - (b.made || 0)).map(c => ['free:' + c.id, 'M']);
    return [...base, ...extra];
  };
  function setLayout(list) {
    S.layout = { list: list.map(x => [x[0], x[1]]), at: now(), ...(!okLayout(S.layout) ? { all: ALL } : S.layout.all ? { all: S.layout.all } : {}) }; saveLocal(); push(['layout'], layoutOut(S.layout));   // 既定（全部）から変えたときも印を付ける
  }
  // 後から用意したパーツも、印（all）の数が小さい並びに1回だけ足す（v53.360 の「追っている課題」＝2）。隠した後は足さない
  const ALL = 2, SINCE = { issues: 2 };
  function fillAllOnce() {
    if (!owner() || !window._dashCloudReady?.() || !okLayout(S.layout) || S.layout.all >= ALL) return;
    const has = new Set(S.layout.list.map(x => x[0]));
    const add = DEF.filter(([k]) => !has.has(k) && (SINCE[k] || 1) > (Number(S.layout.all) || 0));
    S.layout = { list: [...S.layout.list.map(x => [x[0], x[1]]), ...add], at: now(), all: ALL }; saveLocal(); push(['layout'], layoutOut(S.layout));
  }
  const freq = () => (okConf(S.conf) ? S.conf.freq : 'month');
  function setFreq(f) { S.conf = { freq: f, at: now() }; saveLocal(); push(['conf'], S.conf); }

  // ── 自由なパーツ ──
  const card = id => { const c = S.cards[id]; return c && !c.del ? c : null; };
  const cardTimers = {};
  function putCard(c, soon) {
    c.at = now(); S.cards[c.id] = c; saveLocal();
    clearTimeout(cardTimers[c.id]);
    cardTimers[c.id] = setTimeout(() => push(['cards', c.id], S.cards[c.id]), soon ? 0 : 700);
  }
  const uid36 = () => now().toString(36) + Math.random().toString(36).slice(2, 6);

  // ── 動画 ──
  const vids = () => (window.videos || []).filter(v => v && !v.archived);
  const vOf = id => (window.videos || []).find(v => v.id === id);
  function thumbOf(v) {
    if (!v) return '';
    const yt = window._wkVYtId?.(v);
    if (yt) return v.thumb || `https://img.youtube.com/vi/${yt}/mqdefault.jpg`;
    if (v.pt === 'gdrive') return `https://drive.google.com/thumbnail?id=${encodeURIComponent(String(v.id).replace(/^gd-/, ''))}&sz=w320`;
    return v.thumb && !String(v.thumb).includes('vumbnail.com') ? v.thumb : '';
  }
  const fmt = s => { s = Math.max(0, Math.round(Number(s) || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60, z = n => String(n).padStart(2, '0'); return h ? `${h}:${z(m)}:${z(x)}` : `${m}:${z(x)}`; };
  const ago = t => { t = Number(t) || Date.parse(t) || 0; if (!t) return ''; const d = Math.floor((now() - t) / DAY);
    if (d <= 0) { const x = new Date(t); return `今日 ${x.getHours()}:${String(x.getMinutes()).padStart(2, '0')}`; }
    return d === 1 ? '昨日' : d < 7 ? `${d}日前` : d < 31 ? `${Math.floor(d / 7)}週間前` : d < 365 ? `${Math.floor(d / 30)}か月前` : `${Math.floor(d / 365)}年前`; };
  const src = v => [v.channel || v.ch, v.pl].filter(Boolean).map(esc).join(' · ');
  const th = (v, badge) => { const u = thumbOf(v); return `<div class="db-th">${u ? `<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '▶'}${badge ? `<i>${badge}</i>` : ''}</div>`; };
  const vrow = (v, sub, right, pre, at) => `<div class="db-row" data-open="${esc(v.id)}"${at ? ` data-at="${Math.floor(at)}"` : ''}>${pre || ''}${th(v)}<div class="db-tx"><div class="db-t" data-user-text>${esc(v.title || '')}</div><div class="db-s">${sub || ''}</div></div>${right ? `<div class="db-n">${right}</div>` : ''}</div>`;
  const LIM = { S: 4, M: 6, L: 10 };
  const empty = t => `<div class="db-empty">${t}</div>`;

  // ── 見た日の記録（data/playLog）──
  let PL = null, plLoading = false;
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  async function loadPL() {
    if (plLoading || !window._playLogLoad) return; plLoading = true;
    const d = await window._playLogLoad(); plLoading = false;
    if (d) { PL = d; if (visible()) drawBody(); }
  }
  function playLocal(day, vid) { if (!PL) return; (PL[day] ||= {}); PL[day][vid] = (Number(PL[day][vid]) || 0) + 1; }
  const plFirst = () => PL ? Object.keys(PL).sort()[0] || '' : '';

  // ── つぶやき ──
  const murmurs = () => (window._murmursGetData?.() || []).filter(m => m && !m.deleted && m.body);
  const own = () => murmurs().filter(m => !m.src);   // AI のまとめに渡す・数えるのは本人が書いたものだけ（まとめの課題から作った記録は除く）
  const kindName = id => (window.wkMurmurKinds?.() || []).find(k => k.id === id)?.name || '';
  const mts = m => Date.parse(m.ts) || 0;

  // ── 今日の動画（その日は同じ。「別の1本」はこの端末だけ）──
  const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  function todayVideo() {
    const pool = vids().slice().sort((a, b) => String(a.id).localeCompare(String(b.id)));
    if (!pool.length) return null;
    const d = dayKey(), off = P.today && P.today.day === d ? (Number(P.today.off) || 0) : 0;
    return pool[(hash(d + '|' + (curUid() || '')) + off) % pool.length];
  }

  // ── パーツ ──
  const KIND = { now: '今の記録', new: '今日から記録', ai: 'AI' };
  const W = {
    today: { n: '今日の動画', ic: '◎', k: 'now', sz: 'L', ds: '毎日1本、ライブラリからランダム。その日は何度開いても同じ（「別の1本」はこの端末だけ）。',
      r: sz => { const v = todayVideo(); if (!v) return empty('動画がありません');
        const pc = v.playCount || 0, lp = v.lastPlayed ? `最後に見たのは${ago(v.lastPlayed)}（${pc}回）` : 'まだ見ていない';
        return `<div class="db-today">${th(v, v.duration ? fmt(v.duration) : '')}<div class="db-tx"><div class="db-s">${new Date().getMonth() + 1}月${new Date().getDate()}日</div><div class="db-big" data-user-text>${esc(v.title || '')}</div><div class="db-s">${src(v)}${src(v) ? ' ・ ' : ''}${lp}</div>
          <div class="db-acts"><button class="db-btn p" data-open="${esc(v.id)}">▶ 見る</button><button class="db-btn" data-act="reroll">別の1本</button></div></div></div>`; } },
    aisum: { n: 'つぶやきのまとめ（AI）', ic: '✦', k: 'ai', sz: 'L', ds: '期間のつぶやきを AI が読んで、課題・手応え・前からの変化をまとめる。作ったものは保存し、開くたびには AI を呼ばない。頻度を選べる。', r: sz => aiHTML(sz) },
    resume: { n: '途中で止めた動画', ic: '⏸', k: 'now', sz: 'M', ds: '最後まで見ずに閉じた動画。続きの位置から開く。',
      r: sz => { const a = (window.phAll?.() || []).map(x => ({ ...x, v: vOf(x.id) })).filter(x => x.v && !x.v.archived).sort((a, b) => String(b.at).localeCompare(String(a.at)));
        if (!a.length) return empty('途中で止めた動画はありません');
        return a.slice(0, LIM[sz]).map(x => { const pct = x.v.duration ? Math.min(100, Math.round(x.t / x.v.duration * 100)) : 0;
          return vrow(x.v, `<div class="db-prog"><span style="width:${pct}%"></span></div>${fmt(x.t)} まで${x.v.duration ? ` / ${fmt(x.v.duration)}` : ''}`, '', '', x.t); }).join(''); } },
    top: { n: 'よく見てる動画', ic: '↑', k: 'now', sz: 'M', ds: '開いた回数の多い順。「これまで」は今までの累計、「30日」は見た日の記録（v53.328 から記録）。',
      r: sz => { const p = P.topPer === '30' ? '30' : 'all';
        const tabs = `<div class="db-tabs"><button data-act="per" data-v="all" class="${p === 'all' ? 'on' : ''}">これまで</button><button data-act="per" data-v="30" class="${p === '30' ? 'on' : ''}">30日</button></div>`;
        let a;
        if (p === 'all') a = vids().filter(v => v.playCount > 0).sort((a, b) => b.playCount - a.playCount).map(v => [v, v.playCount]);
        else { if (!PL) { loadPL(); return tabs + empty('記録を読んでいます…'); }
          const from = dayKey(new Date(now() - 29 * DAY)), c = {};
          for (const d of Object.keys(PL)) if (d >= from) for (const [id, n] of Object.entries(PL[d] || {})) c[id] = (c[id] || 0) + (Number(n) || 0);
          a = Object.entries(c).map(([id, n]) => [vOf(id), n]).filter(x => x[0] && !x[0].archived).sort((a, b) => b[1] - a[1]);
          if (!a.length) return tabs + empty(`見た日の記録は ${plFirst() || '今日'} から始まっています。見るたびにここに数が入ります。`); }
        return tabs + a.slice(0, LIM[sz]).map(([v, n], i) => vrow(v, src(v), `<b>${n}</b>回`, `<div class="db-rank">${i + 1}</div>`)).join('') + (p === '30' && plFirst() ? `<div class="db-mark">記録は ${plFirst()} から</div>` : ''); } },
    recent: { n: '最近見た動画', ic: '◷', k: 'now', sz: 'S', ds: '最後に開いた日時の新しい順。',
      r: sz => { const a = vids().filter(v => v.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed); return a.length ? a.slice(0, LIM[sz]).map(v => vrow(v, ago(v.lastPlayed))).join('') : empty('まだありません'); } },
    genre: { n: 'よく見てるジャンル', ic: '▤', k: 'now', sz: 'S', ds: '開いた回数（累計）をタグごとに足したもの。どのタグで数えるかを選べる。',
      r: sz => { const TR = window.tagRegistry; const gs = (TR?.slots?.() || []).filter(Boolean);
        if (!gs.length) return empty('タグがありません');
        const gid = gs.some(g => g.id === P.genre) ? P.genre : gs[0].id;
        const c = {}; for (const v of vids()) { const n = Number(v.playCount) || 0; if (!n) continue; for (const t of TR.valuesOf(v, gid)) c[t] = (c[t] || 0) + n; }
        const a = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, LIM[sz] + 2), mx = a[0]?.[1] || 1;
        return `<select class="db-sel" data-act="genre" aria-label="集計するタグ">${gs.map(g => `<option value="${esc(g.id)}"${g.id === gid ? ' selected' : ''} data-user-text>${esc(g.name || g.id)}</option>`).join('')}</select>`
          + (a.length ? `<div class="db-bars">${a.map(([k, n]) => `<div class="db-bar"><div class="db-bk" data-user-text>${esc(k)}</div><div class="db-bf"><span style="width:${n / mx * 100}%"></span></div><div class="db-bv">${n}</div></div>`).join('')}</div>` : empty('このタグの付いた動画をまだ見ていません')); } },
    murmur: { n: '最近のつぶやき', ic: '✎', k: 'now', sz: 'M', ds: 'Journal の新しい順。ここから1行書き足せる（Journal の「書く」と同じ）。',
      r: sz => `<form class="db-mform" data-act="mpost"><input class="db-in" name="b" placeholder="いま思っていること…" autocomplete="off"><button class="db-btn">書く</button></form>`
        + (murmurs().slice(0, LIM[sz] - 1).map(m => `<div class="db-mur"><div class="db-s">${ago(mts(m))}</div><div>${(m.kinds || []).map(kindName).filter(Boolean).map(k => `<span class="db-kind" data-user-text>${esc(k)}</span>`).join('')}<span data-user-text>${esc(m.body)}</span></div></div>`).join('') || empty('まだありません')) },
    issues: { n: '追っている課題', ic: '🎯', k: 'now', sz: 'M', ds: 'Journal で行き先を「課題として追う」にしたつぶやき。「解決した」を押すまで残る。',
      r: sz => { const a = (window.wkMurmurIssues?.() || []).slice().sort((x, y) => mts(y) - mts(x)), op = a.filter(m => !m.dest.done);
        return (op.length ? op.slice(0, LIM[sz]).map(m => `<div class="db-mur db-isr"><div><span data-user-text>${esc(m.body)}</span><div class="db-s">${ago(mts(m))}</div></div><button class="db-btn s" data-act="msolve" data-id="${esc(m.id)}">解決した</button></div>`).join('') : empty('追っている課題はありません'))
          + `<button class="db-btn s" data-act="missues" style="margin-top:6px">Journal で見る</button>`; } },
    todo: { n: 'やること・課題', ic: '☐', k: 'now', sz: 'S', ds: 'つぶやきの種類が「やること」「課題」のものを新しい順に。',
      r: sz => { const a = murmurs().filter(m => (m.kinds || []).some(k => k === 'k_todo' || k === 'k_problem') && !(m.dest && (m.dest.k === 'close' || m.dest.done)));   // 済み・解決したものは出さない
        return a.length ? a.slice(0, LIM[sz]).map(m => `<div class="db-mur"><span class="db-kind" data-user-text>${esc(kindName((m.kinds || []).find(k => k === 'k_todo' || k === 'k_problem')))}</span><span data-user-text>${esc(m.body)}</span><div class="db-s">${ago(mts(m))}</div></div>`).join('') : empty('種類が「やること」「課題」のつぶやきはまだありません'); } },
    buried: { n: '埋もれている動画', ic: '◌', k: 'now', sz: 'S', ds: '前に追加したのに、まだ一度も見ていない動画。古い順。',
      r: sz => { const a = vids().filter(v => !(v.playCount > 0) && v.addedAt).sort((a, b) => String(a.addedAt).localeCompare(String(b.addedAt)));
        return a.length ? a.slice(0, LIM[sz]).map(v => vrow(v, `${ago(v.addedAt)}に追加 · 0回`)).join('') : empty('ありません'); } },
    added: { n: '最近追加した動画', ic: '＋', k: 'now', sz: 'S', ds: 'ライブラリに入れた日の新しい順。',
      r: sz => vids().filter(v => v.addedAt).sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt))).slice(0, LIM[sz]).map(v => vrow(v, ago(v.addedAt))).join('') || empty('ありません') },
    picks: { n: 'Picks（★とループ）', ic: '★', k: 'now', sz: 'M', ds: '★を付けたブックマークと、作ったループ。押すとその区間から。',
      r: sz => { const a = (window.wkDrills?.picks?.() || []).slice().sort((x, y) => (Number(y.at) || 0) - (Number(x.at) || 0));
        return a.length ? a.slice(0, LIM[sz]).map(d => { const v = vOf(d.vid); if (!v) return '';
          return `<div class="db-row" data-pick="${esc(d.id)}">${th(v)}<div class="db-tx"><div class="db-t" data-user-text>${d.kind === 'star' ? '★'.repeat(d.star || 1) + ' ' : '↻ '}${esc(d.title || '')}</div><div class="db-s"><span data-user-text>${esc(v.title || '')}</span> ${fmt(d.a)}${d.kind === 'star' ? '' : '–' + fmt(d.b)}</div></div></div>`; }).join('') : empty('★のブックマークもループもまだありません'); } },
    counter: { n: '練習カウンター', ic: '±', k: 'now', sz: 'S', ds: '表のカウンター列で数えたもの。押した日時が残っているので、今週・今月で数える。',
      r: sz => { const cols = ((window._cvSharedRaw?.() || {}).cols || []).filter(c => c.type === 'counter' && !c.off);
        if (!cols.length) return empty('カウンター列がありません（表の「列設定」で作れます）');
        const d0 = new Date(); d0.setHours(0, 0, 0, 0); const wk = d0.getTime() - ((d0.getDay() + 6) % 7) * DAY, mo = new Date(d0.getFullYear(), d0.getMonth(), 1).getTime();
        let nw = 0, nm = 0; const per = {};
        for (const v of vids()) for (const c of cols) { const l = v.cfLog && Array.isArray(v.cfLog[c.id]) ? v.cfLog[c.id] : []; for (const t of l) { if (t >= wk) nw++; if (t >= mo) { nm++; per[v.id] = (per[v.id] || 0) + 1; } } }
        const a = Object.entries(per).sort((a, b) => b[1] - a[1]).slice(0, LIM[sz]);
        return `<div class="db-nums"><div class="db-num"><b>${nw}</b><span>今週</span></div><div class="db-num"><b>${nm}</b><span>今月</span></div></div>` + a.map(([id, n]) => vrow(vOf(id), '', `${n}回`)).join(''); } },
    stats: { n: 'ライブラリの数字', ic: '#', k: 'now', sz: 'M', ds: '本数・合計時間・ブックマークがある本数・タグが付いていない本数。',
      r: sz => { const a = vids(), h = Math.round(a.reduce((s, v) => s + (Number(v.duration) || 0), 0) / 3600), TR = window.tagRegistry;
        const nt = TR ? a.filter(v => !TR.allTagValues(v).length).length : 0, nb = a.filter(v => Array.isArray(v.bookmarks) && v.bookmarks.length).length;
        return `<div class="db-nums">${[[a.length.toLocaleString(), '動画'], [h.toLocaleString() + '時間', '合計'], [nb.toLocaleString(), 'ブックマークあり'], [nt.toLocaleString(), 'タグなし']].map(x => `<div class="db-num"><b>${x[0]}</b><span>${x[1]}</span></div>`).join('')}</div>`; } },
    cal: { n: '見た日のカレンダー', ic: '▦', k: 'new', sz: 'S', ds: '1日に何本開いたかを色の濃さで（小 12週・中 26週・大 52週）。日ごとの記録は v53.328 から始めた。',
      r: sz => { if (!PL) { loadPL(); return empty('記録を読んでいます…'); }
        const wks = { S: 12, M: 26, L: 52 }[sz], d0 = new Date(); d0.setHours(0, 0, 0, 0);
        const start = d0.getTime() - (((d0.getDay() + 6) % 7) + (wks - 1) * 7) * DAY, cells = [];
        for (let t = start; t <= d0.getTime(); t += DAY) { const k = dayKey(new Date(t)), n = Object.values(PL[k] || {}).reduce((s, x) => s + (Number(x) || 0), 0);
          cells.push(`<i class="${n >= 5 ? 'c' : n >= 2 ? 'b' : n ? 'a' : ''}${t === d0.getTime() ? ' td' : ''}" title="${k} ${n}回"></i>`); }
        return `<div class="db-cal">${cells.join('')}</div><div class="db-mark">記録は ${plFirst() || dayKey()} から</div>`; } },
    notes: { n: '最近のノート', ic: '≡', k: 'now', sz: 'S', ds: 'Notes の最近書き換えたノート。',
      r: sz => { const a = [...(window._notesGetRoot?.() || []), ...(window._notesGetData?.() || []).flatMap(c => c.notes || [])].filter(n => n && n.id).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        return a.length ? a.slice(0, LIM[sz]).map(n => `<div class="db-row" data-note="${esc(n.id)}"><div class="db-tx"><div class="db-t" data-user-text>${esc(n.name || '')}</div><div class="db-s">${ago(n.updatedAt)}</div></div></div>`).join('') : empty('ノートはまだありません'); } },
    suggest: { n: 'つぶやきから関連動画', ic: '↗', k: 'now', sz: 'M', ds: '最近30日のつぶやきに付いたタグと同じタグの動画（Journal の関連動画と同じ仕組み・AI なし）。',
      r: sz => { const c = {}; for (const m of murmurs()) if (now() - mts(m) < 30 * DAY) for (const t of (m.tags || [])) c[t] = (c[t] || 0) + 1;
        const tags = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
        if (!tags.length) return empty('最近30日のつぶやきにタグが付いていません');
        const a = (window.wkMurmurMatch?.(tags) || []);
        return `<div class="db-s" style="margin-bottom:4px">${tags.map(t => `<span class="db-kind" data-user-text>${esc(t)}</span>`).join('')}から</div>` + (a.slice(0, LIM[sz]).map(v => vrow(v, src(v))).join('') || empty('同じタグの動画がありません')); } },
  };
  const FREE_PRESETS = [
    { k: 'blank', n: '白紙', ds: '題名と中身を自分で作る', items: [] },
    { k: 'goal', n: '目標', ds: '文の欄が1つ', title: '目標', items: [{ type: 'text', text: '' }] },
    { k: 'issue', n: '直近の課題', ds: 'チェックの項目', title: '直近の課題', items: [{ type: 'check', text: '' }] },
    { k: 'word', n: '自分への一言', ds: '大きめの文', title: '自分への一言', items: [{ type: 'text', text: '', big: true }] },
    { k: 'learn', n: '覚えたいこと', ds: '星（覚えた度合い）つきの項目', title: '覚えたいこと', items: [{ type: 'star', text: '', n: 0 }] },
  ];
  const ITEM_TYPES = { text: '文', check: 'チェック', counter: 'カウンター', star: '星', link: 'リンク' };

  // ── リンクの項目（v53.359・オーナー「動画・チャンネル・プレイリスト・カスタムプレイリストのリンクを貼れるように。押すとそれぞれの画面に一気に飛ぶ」）──
  // 項目は {type:'link', lk:'v'|'ch'|'pl'|'cv', ref, text}。ref は動画の id・名前・リストの id、text は貼ったときの名前（今の名前が分からないときだけ出す）。
  // 読むだけ: 動画・リストには何も書かない。選ぶ窓は、動画とリストは今ある窓、チャンネルとプレイリストは Dashboard の引き出しの一覧
  const LINKS = { v: ['▶', '動画'], ch: ['👤', 'チャンネル'], pl: ['📁', 'プレイリスト'], cv: ['📋', 'リスト'],
    lp: ['↻', 'ループ'], pk: ['★', 'Picks のリスト'], nt: ['📓', 'ノート'], tg: ['🏷', 'タグ'], url: ['🔗', 'サイトのURL'] };
  const nameCounts = f => { const m = new Map(); vids().forEach(v => { const n = v[f]; if (n) m.set(n, (m.get(n) || 0) + 1); }); return m; };
  // ノートの全部（フォルダの中も外も・読むだけ）
  const allNotes = () => { const out = [...(window._notesGetRoot?.() || [])]; const walk = L => (L || []).forEach(f => { out.push(...(f.notes || [])); walk(f.folders || f.children); }); walk(window._notesGetData?.()); return out.filter(n => n && n.id); };
  const picksLists = () => Object.values(window.wkDrills?.raw().menus || {}).filter(m => m && !m.del);
  const tagCounts = () => { const TR = window.tagRegistry, out = []; if (!TR) return out;
    TR.groups().forEach(g => { const m = new Map(); vids().forEach(v => TR.valuesOf(v, g.id).forEach(t => m.set(t, (m.get(t) || 0) + 1))); m.forEach((n, t) => out.push({ gid: g.id, g: g.name, t, n })); }); return out; };
  const okUrl = u => { try { const x = new URL(/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u); return (x.protocol === 'https:' || x.protocol === 'http:') && x.hostname.includes('.') ? x.href : ''; } catch (e) { return ''; } };
  const linkField = k => (k === 'ch' ? 'channel' : 'pl');
  function linkInfo(it) {
    if (it.lk === 'v') { const v = vOf(it.ref); return { name: v ? v.title : it.text, v, gone: !v && vids().length > 0 }; }
    if (it.lk === 'cv') { const L = window._cvGetViews?.() || [], c = L.find(x => x.id === it.ref); return { name: c ? c.label : it.text, gone: !c && L.length > 0 }; }
    if (it.lk === 'lp') { const d = window.wkDrills?.item?.(it.ref), v = d && vOf(d.vid); return { name: d ? d.title : it.text, v, sub: d ? `${fmt(d.a)}–${fmt(d.b)}` : '', gone: !d }; }
    if (it.lk === 'pk') { const m = picksLists().find(x => x.id === it.ref); return { name: m ? m.name : it.text, gone: !m }; }
    if (it.lk === 'nt') { const L = allNotes(), x = L.find(y => y.id === it.ref); return { name: x ? (x.name || '') : it.text, gone: !x && L.length > 0 }; }
    if (it.lk === 'tg') { const TR = window.tagRegistry, n = TR ? vids().filter(v => TR.valuesOf(v, it.gid).includes(it.ref)).length : 0; return { name: it.ref, n, gone: !n && vids().length > 0 }; }
    if (it.lk === 'url') { let h = ''; try { h = new URL(it.ref).hostname; } catch (e) {} return { name: it.text || it.ref, sub: h, gone: !okUrl(it.ref || '') }; }
    const n = nameCounts(linkField(it.lk)).get(it.ref) || 0; return { name: it.ref, n, gone: !n && vids().length > 0 };
  }
  function linkHTML(it, i) {
    const o = linkInfo(it), [ic, kn] = LINKS[it.lk] || ['?', ''], th = o.v ? thumbOf(o.v) : '';
    return `<button class="db-row db-lk${o.gone ? ' gone' : ''}" data-act="lgo" data-i="${i}">${th ? `<img class="db-lkth" src="${esc(th)}" alt="" loading="lazy">` : `<span class="db-ic">${ic}</span>`}<span class="db-tx"><span class="db-t" data-user-text>${esc(o.name || '（名前なし）')}</span><span class="db-s"><span>${kn}</span>${o.n ? ` · <span>${o.n}本</span>` : ''}${o.sub ? ` · <span data-user-text>${esc(o.sub)}</span>` : ''}${o.gone ? ' · <span>今は見つかりません</span>' : ''}</span></span></button>`;
  }
  function linkGo(it) {
    const o = linkInfo(it);
    if (o.gone) { toast('リンク先が見つかりません（消したか、名前を変えた可能性があります）'); return; }
    if (it.lk === 'v') { if (o.v) window.openVPanel?.(o.v.id); return; }
    if (it.lk === 'lp') { window.wkDrillOpen?.(it.ref); return; }
    if (it.lk === 'nt') { window._notesOpenNote?.(it.ref); return; }
    if (it.lk === 'pk') { window.switchTab?.('drills'); window.wkDrillPick?.(it.ref); return; }
    if (it.lk === 'url') { window.open(okUrl(it.ref), '_blank', 'noopener,noreferrer'); return; }
    window.switchTab?.('home');
    if (it.lk === 'cv') { window._cvPickerSelect?.(it.ref); return; }
    // 全部の動画から、そのチャンネル／プレイリスト／タグだけ: 開いているリストを閉じ、ほかの絞り込みと検索語を外してから掛ける
    window._cvClearSelection?.(); window.clearAll?.();
    const f = it.lk === 'pl' ? 'playlist' : 'channel';
    [[window.filters, 'lib'], [window.orgFilters, 'org']].forEach(([F, sc]) => { if (!F) return; Object.values(F).forEach(x => { if (x instanceof Set) x.clear(); });
      if (it.lk === 'tg') window.tagFilter?.setFor(F, it.gid, sc).add(it.ref); else F[f]?.add(it.ref); });
    window.AF?.(); if (window._libViewMode === 'org') window.renderOrg?.();
  }
  let LK = null;   // 貼る先のパーツと、いま選んでいる種類（画面の中だけ）
  function linkAdd(lk, ref, text, more) {
    const c = LK && card(LK.cid); LK = null; $('db-dw').hidden = true; if (!c || !ref) return;
    c.items = [...(c.items || []), { id: uid36(), type: 'link', lk, ref, text: String(text || '').slice(0, 300), ...(more || {}) }]; putCard(c, true); drawBody();
  }
  function linkPick(lk) {
    if (lk === 'v') {
      if (!window.uniOpenForNote) return; $('db-dw').hidden = true;
      window._notesFcVideoCallback = vd => { window.uniClose?.(); const v = vOf(vd.videoId); linkAdd('v', vd.videoId, v ? v.title : vd.title); };
      window.uniOpenForNote('__fc__', { fresh: true, onClose: () => { window._notesFcVideoCallback = null; } });
    } else if (lk === 'cv') {
      if (!window.cvOpenViewPickerFor) return; $('db-dw').hidden = true;
      window.cvOpenViewPickerFor(id => linkAdd('cv', id, (window._cvGetViews?.() || []).find(x => x.id === id)?.label));
    } else if (lk === 'lp') {
      if (!window.wkDrillPickFor) return; $('db-dw').hidden = true;
      window.wkDrillPickFor(d => linkAdd('lp', d.id, d.title));
    } else { LK.k = lk; LK.q = ''; linkSheet(); $('db-lkq')?.focus(); }
  }
  function linkRows() {
    const nm = window._normTag || (x => String(x).toLowerCase()), q = nm(LK.q || '');
    if (LK.k === 'pk' || LK.k === 'nt' || LK.k === 'tg') {
      const A = LK.k === 'pk' ? picksLists().map(m => ({ r: m.id, n: m.name || '' })) : LK.k === 'nt' ? allNotes().map(x => ({ r: x.id, n: x.name || '' })) : tagCounts().map(x => ({ r: x.t, n: x.t, gid: x.gid, g: x.g, c: x.n }));
      const H = A.filter(x => !q || nm(x.n).includes(q)).sort((a, b) => a.n.localeCompare(b.n, 'ja', { numeric: true })), MAX = 50;   // タグは多いので50件まで。続きは名前で探す
      return H.slice(0, MAX).map(x => `<button class="db-row db-lk" data-lkn="${esc(x.r)}" data-lkt="${esc(x.n)}"${x.gid ? ` data-lkg="${esc(x.gid)}"` : ''}><span class="db-ic">${LINKS[LK.k][0]}</span><span class="db-tx"><span class="db-t" data-user-text>${esc(x.n || '（名前なし）')}</span>${x.g ? `<span class="db-s"><span data-user-text>${esc(x.g)}</span> · <span>${x.c}本</span></span>` : ''}</span></button>`).join('')
        + (H.length > MAX ? `<div class="db-s" style="padding:8px 0">ほかに ${H.length - MAX}件。名前で探してください</div>` : '') || '<div class="db-empty">見つかりません</div>';
    }
    const L = [...nameCounts(linkField(LK.k))].filter(([n]) => !q || nm(n).includes(q)).sort((a, b) => a[0].localeCompare(b[0], 'ja', { numeric: true }));
    return L.map(([n, c]) => `<button class="db-row db-lk" data-lkn="${esc(n)}"><span class="db-ic">${LINKS[LK.k][0]}</span><span class="db-tx"><span class="db-t" data-user-text>${esc(n)}</span><span class="db-s">${c}本</span></span></button>`).join('') || '<div class="db-empty">見つかりません</div>';
  }
  function linkSheet() {
    $('db-dw').hidden = false; $('db-drt').textContent = 'リンクを貼る';
    $('db-dl').innerHTML = `<div class="db-iadd" style="padding:8px 0">${Object.entries(LINKS).map(([k, [ic, n]]) => `<button class="db-btn${LK.k === k ? ' p' : ''}" data-lkk="${k}">${ic} <span>${n}</span></button>`).join('')}</div>`
      + (LK.k === 'url' ? `<form id="db-lku" style="display:grid;gap:8px"><input class="db-in" name="u" placeholder="https://…" inputmode="url" autocomplete="off" data-user-text><input class="db-in" name="t" placeholder="名前（なくてもよい）" autocomplete="off" data-user-text><button class="db-btn p">貼る</button></form>`
        : LK.k ? `<input class="db-in" id="db-lkq" placeholder="名前で探す" data-user-text><div id="db-lkl">${linkRows()}</div>` : '<div class="db-s">何のリンクを貼るかを選びます</div>');
    const uf = $('db-lku'); if (uf) { uf.elements.u.focus(); uf.onsubmit = e => { e.preventDefault(); const u = okUrl(uf.elements.u.value.trim()); if (!u) { toast('URL を確かめてください'); return; } linkAdd('url', u, uf.elements.t.value.trim()); }; }
    const q = $('db-lkq'); if (q) q.oninput = () => { LK.q = q.value; $('db-lkl').innerHTML = linkRows(); };
  }

  function freeHTML(c) {
    const items = (c.items || []).map((it, i) => {
      const del = `<button class="db-x db-ix" data-act="idel" data-i="${i}" title="この項目を消す" aria-label="この項目を消す">✕</button>`;
      const txt = (ph, cls) => `<input class="db-in db-itx${cls ? ' ' + cls : ''}" data-act="itext" data-i="${i}" value="${esc(it.text || '')}" placeholder="${ph}" data-user-text>`;
      if (it.type === 'text') return `<div class="db-it">${`<textarea class="db-in db-ta${it.big ? ' big' : ''}" data-act="itext" data-i="${i}" placeholder="自由に書く" rows="${it.big ? 2 : 3}"${Number(it.h) >= 30 ? ` style="height:${Math.min(2000, Math.round(Number(it.h)))}px"` : ''} data-user-text>${esc(it.text || '')}</textarea>`}${del}</div>`;
      if (it.type === 'check') return `<div class="db-it"><input type="checkbox" data-act="icheck" data-i="${i}"${it.done ? ' checked' : ''} aria-label="済み">${txt('項目', it.done ? 'done' : '')}${del}</div>`;
      if (it.type === 'counter') return `<div class="db-it">${txt('数えるもの')}<button class="db-cb" data-act="icnt" data-d="-1" data-i="${i}" aria-label="1つ減らす">−</button><b class="db-cn">${Number(it.n) || 0}</b><button class="db-cb" data-act="icnt" data-d="1" data-i="${i}" aria-label="1つ増やす">＋</button>${del}</div>`;
      if (it.type === 'star') return `<div class="db-it">${txt('項目')}<span class="db-stars">${[1, 2, 3, 4, 5].map(k => `<button data-act="istar" data-i="${i}" data-v="${k}" class="${k <= (Number(it.n) || 0) ? 'on' : ''}" aria-label="星${k}">★</button>`).join('')}</span>${del}</div>`;
      if (it.type === 'link') return `<div class="db-it">${linkHTML(it, i)}${del}</div>`;
      return '';
    }).join('');
    return `<div class="db-free">${items || '<div class="db-s">下の「＋」で中身を足します</div>'}<div class="db-iadd">${Object.entries(ITEM_TYPES).map(([k, n]) => `<button class="db-btn s" data-act="iadd" data-t="${k}">＋ ${n}</button>`).join('')}</div></div>`;
  }

  // ── AI のまとめ ──
  const FREQS = [['month', '月に1回'], ['week', '週に1回'], ['manual', '押したときだけ'], ['count', '20件たまったら']];
  const sums = () => Object.values(S.sums).filter(x => okSum(x, x.id)).sort((a, b) => (b.to || 0) - (a.to || 0) || (b.at || 0) - (a.at || 0));
  const lastUpTo = () => Math.max(0, ...sums().map(x => Number(x.upTo) || 0));
  const newSince = () => { const u = lastUpTo(); return own().filter(m => mts(m) > u).length; };
  let busy = null, failMsg = '', sumIdx = 0, openRef = null;
  const tried = new Set();
  const dstr = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  function periodOf(kind) {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    if (kind === 'month') { const to = new Date(d0.getFullYear(), d0.getMonth(), 1), from = new Date(to.getFullYear(), to.getMonth() - 1, 1);
      return { id: `m_${from.getFullYear()}_${from.getMonth() + 1}`, from: from.getTime(), to: to.getTime(), label: `${from.getFullYear()}年${from.getMonth() + 1}月` }; }
    if (kind === 'week') { const to = d0.getTime() - ((d0.getDay() + 6) % 7) * DAY, from = to - 7 * DAY;
      return { id: `w_${dayKey(new Date(from)).replace(/-/g, '_')}`, from, to, label: `${dstr(from)}〜${dstr(to - DAY)} の週` }; }
    if (kind === 'count') { const from = lastUpTo() || (now() - 30 * DAY), t = now();
      return { id: `c_${t}`, from: from + 1, to: t + 1, label: `${dstr(from)}〜${dstr(t)}（20件たまった）` }; }
    const t = now(), from = t - 30 * DAY;
    return { id: `x_${t}`, from, to: t + 1, label: `${dstr(from)}〜${dstr(t)} の30日` };
  }
  function autoCheck() {
    if (busy || !owner() || !window._dashCloudReady?.() || !window._murmursIsReady?.()) return;
    const f = freq(); if (f === 'manual') return;
    let p = null;
    if (f === 'month' || f === 'week') { p = periodOf(f); if (S.sums[p.id]) return; if (!own().some(m => mts(m) >= p.from && mts(m) < p.to)) return; }
    else if (f === 'count') { if (newSince() < 20) return; p = periodOf('count'); }
    if (!p || tried.has(f + '|' + (f === 'count' ? lastUpTo() : p.id))) return;
    tried.add(f + '|' + (f === 'count' ? lastUpTo() : p.id));
    makeSum(p, f);
  }
  async function makeSum(p, mode) {
    const user = window._firebaseCurrentUser?.();
    if (!user || !owner()) { toast('オーナーでログインしているときだけ作れます'); return; }
    const list = own().filter(m => mts(m) >= p.from && mts(m) < p.to).sort((a, b) => mts(a) - mts(b));
    if (!list.length) { toast('この期間のつぶやきがありません'); return; }
    const prev = sums().find(x => (x.to || 0) <= p.from + 1) || sums()[0] || null;
    busy = { start: now(), label: p.label, n: list.length }; failMsg = ''; drawBody();
    const tick = setInterval(() => { const el = document.querySelector('#dbg .db-busy b'); if (el && busy) el.textContent = Math.round((now() - busy.start) / 1000); }, 1000);
    try {
      const res = await fetch('/api/ai-summary', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        idToken: await user.getIdToken(), source: 'murmursum', period: p.label,
        items: list.map(m => ({ d: m.ts, k: (m.kinds || []).map(kindName).filter(Boolean).join('・'), tags: (m.tags || []).join(' '), b: m.body })),
        prev: prev ? { period: prev.label, problems: (prev.problems || []).map(x => x.text), wins: (prev.wins || []).map(x => x.text) } : null,
      }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.summary) throw new Error((d.error || ('HTTP ' + res.status)) + (d.detail ? `（${d.detail}）` : ''));
      let j; try { j = JSON.parse(String(d.summary).replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '').trim()); } catch (e) { throw new Error('結果を読み取れませんでした'); }
      // 番号を、つぶやきの id に直す。実在しない番号は捨てる。根拠の無い課題・手応えは出さない
      const fix = (arr, need) => (Array.isArray(arr) ? arr : []).map(x => ({ text: String(x?.text || '').trim().slice(0, 300),
        refs: [...new Set((Array.isArray(x?.refs) ? x.refs : []).map(n => list[Math.round(Number(n)) - 1]?.id).filter(Boolean))] }))
        .filter(x => x.text && (!need || x.refs.length)).slice(0, 6);
      const sum = { id: p.id, mode, label: p.label, from: p.from, to: p.to, n: list.length, upTo: Math.max(...list.map(mts)),
        lead: String(j?.lead || '').trim().slice(0, 200), problems: fix(j?.problems, true), wins: fix(j?.wins, true), changes: fix(j?.changes, false),
        cost: Number(d.costUsd) || 0, clipped: !!d.clipped, at: now() };
      S.sums[sum.id] = sum; saveLocal(); push(['sums', sum.id], sum);
      sumIdx = 0; if (d.usage) console.log('[dashboard] つぶやきのまとめ tokens:', d.usage, '/ 概算 $', d.costUsd);
      toast(`つぶやきのまとめを作りました（${list.length}件・${Math.round((now() - busy.start) / 1000)}秒）`);
    } catch (e) { failMsg = String(e.message || e); console.warn('[dashboard] つぶやきのまとめ', e); }
    finally { clearInterval(tick); busy = null; if (visible()) drawBody(); }
  }
  function aiHTML(sz) {
    const f = freq(), all = sums(), s = all[Math.min(sumIdx, Math.max(0, all.length - 1))], ns = newSince(), mm = murmurs();
    const canMake = !busy && mm.length && (ns > 0 || !all.length);
    const why = busy ? '' : !mm.length ? 'つぶやきがまだありません' : (!canMake ? '前のまとめの後に新しいつぶやきが無いので、作り直せません' : (all.length ? `前のまとめの後に ${ns}件` : ''));
    const byId = Object.fromEntries(mm.map(m => [m.id, m]));
    const sec = (key, name, arr) => !arr || !arr.length ? '' : `<div class="db-ai-sec"><div class="db-ai-h">${name}</div>${arr.map((x, i) => {
      const k = `${s.id}|${key}|${i}`, op = openRef === k, refs = (x.refs || []).map(id => byId[id]).filter(Boolean);
      return `<div class="db-ai-it"><button class="db-ai-tx" data-act="ref" data-k="${esc(k)}"><span data-user-text>${esc(x.text)}</span>${x.refs?.length ? ` <span class="db-ai-n">もと ${x.refs.length}件 ${op ? '▴' : '▾'}</span>` : ''}</button>${key !== 'p' ? '' : window.wkMurmurAiTracked?.(s.id, x.text) ? '<span class="db-s">🎯 <span>追っている</span></span>' : `<button class="db-btn s" data-act="aitrack" data-i="${i}" data-s="${esc(s.id)}">🎯 <span>課題として追う</span></button>`}
        ${op ? `<div class="db-ai-refs">${refs.map(m => `<div class="db-mur"><div class="db-s">${new Date(mts(m)).toLocaleDateString('ja-JP')}</div><span data-user-text>${esc(m.body)}</span></div>`).join('') || '<div class="db-s">もとのつぶやきは消えています</div>'}</div>` : ''}</div>`; }).join('')}</div>`;
    const head = `<div class="db-ai-bar"><label class="db-s">頻度 <select class="db-sel" data-act="freq">${FREQS.map(([k, n]) => `<option value="${k}"${k === f ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <button class="db-btn${canMake ? ' p' : ''}" data-act="make"${canMake ? '' : ' disabled'}>${all.length ? '最近30日でまとめ直す' : '最近30日でまとめる'}</button><span class="db-s">${why}</span></div>`;
    const bz = busy ? `<div class="db-busy">${esc(busy.label)} のつぶやき ${busy.n}件を AI が読んでいます… <b>0</b>秒</div>` : '';
    const fl = failMsg ? `<div class="db-err">作れませんでした: ${esc(failMsg)}</div>` : '';
    if (!s) return head + bz + fl + empty(f === 'manual' ? 'まだまとめがありません。上のボタンで作ります。' : `まだまとめがありません。頻度「${FREQS.find(x => x[0] === f)[1]}」で、期間が終わって最初にここを開いたときに作ります。上のボタンで今すぐ作ることもできます。`);
    const nav = all.length > 1 ? `<span class="db-ai-nav"><button data-act="sumnav" data-d="1"${sumIdx >= all.length - 1 ? ' disabled' : ''} aria-label="前のまとめ">‹</button>${sumIdx + 1}/${all.length}<button data-act="sumnav" data-d="-1"${sumIdx <= 0 ? ' disabled' : ''} aria-label="次のまとめ">›</button></span>` : '';
    return head + bz + fl + `<div class="db-ai-top"><b>${esc(s.label)}</b> <span class="db-s">つぶやき ${s.n}件から · ${({ month: '月に1回', week: '週に1回', manual: '押して作成', count: '20件たまって' })[s.mode] || ''} · ${new Date(s.at).toLocaleDateString('ja-JP')} 作成${s.cost ? ` · 約${(s.cost * 155).toFixed(1)}円` : ''}</span>${nav}</div>`
      + (s.lead ? `<div class="db-ai-lead" data-user-text>${esc(s.lead)}</div>` : '')
      + `<div class="db-ai-cols">${sec('p', '課題に思っていること', s.problems)}${sec('w', '手応えを感じていること', s.wins)}${sec('c', '前のまとめからの変化', s.changes)}</div>`
      + (!(s.problems || []).length && !(s.wins || []).length ? empty('つぶやきから、根拠つきで言えることがありませんでした') : '')
      + `<div class="db-mark">AI がつぶやきだけを読んで書いたものです。「もと」を押すと、根拠にしたつぶやきが出ます。</div>`;
  }

  // ── 描く ──
  let edit = false, D = null;
  const visible = () => !!$('dashboardTab')?.classList.contains('active');
  const nameOf = k => k.startsWith('free:') ? (card(k.slice(5))?.title || '自由なパーツ') : (W[k]?.n || k);
  function render() {
    const host = $('dashboardTab'); if (!host) return;
    if (!owner()) { host.innerHTML = '<div class="db-wrap"><div class="db-empty">Dashboard は試験中です（オーナーだけ）。</div></div>'; return; }
    host.innerHTML = `<div class="db-wrap${edit ? ' edit' : ''}" id="dbw"><div class="db-head"><h1>Dashboard <span class="db-s">試験版</span></h1><span id="db-sync">${syncHTML()}</span>
      <button class="db-btn" id="db-add"${edit ? '' : ' hidden'}>＋ パーツ</button><button class="db-btn${edit ? ' p' : ''}" id="db-ed">${edit ? '✔ 完了' : '✎ 並べ替え'}</button></div>
      <div class="db-grid" id="dbg"></div></div>
      <div class="db-drawer" id="db-dw" hidden><div class="db-dr" role="dialog" aria-label="パーツを追加"><div class="db-drh"><b id="db-drt">パーツを追加</b><button class="db-x" id="db-dwx" aria-label="閉じる">✕</button></div><div class="db-drl" id="db-dl"></div></div></div>`;
    $('db-ed').onclick = () => { edit = !edit; render(); };
    $('db-add').onclick = () => { $('db-dw').hidden = false; drawDrawer(); };
    $('db-dwx').onclick = () => { $('db-dw').hidden = true; };
    $('db-dw').onclick = e => { if (e.target.id === 'db-dw') $('db-dw').hidden = true; };
    $('db-dl').onclick = onDrawer;
    bindGrid();
    drawBody();
  }
  const draw = render;
  function drawBody() {
    const g = $('dbg'); if (!g) return;
    fillAllOnce();
    const ae = document.activeElement, keep = ae && g.contains(ae) && ae.matches('input,textarea') ? { k: ae.closest('.db-w')?.dataset.k, i: ae.dataset.i, act: ae.dataset.act, s: ae.selectionStart, e: ae.selectionEnd } : null;
    g.innerHTML = layout().map(([k, sz], i) => {
      const free = k.startsWith('free:'), c = free ? card(k.slice(5)) : null;
      let body; try { body = free ? freeHTML(c) : W[k].r(sz); } catch (e) { console.warn('[dashboard]', k, e); body = empty('表示できませんでした'); }
      return `<section class="db-w ${sz}${k === 'today' ? ' k-today' : ''}" data-k="${esc(k)}" data-i="${i}">
        <div class="db-hd"><span class="db-tools"><span class="db-grip" title="ドラッグで並べ替え" aria-label="ドラッグで並べ替え">⠿</span></span>
        ${free ? `<input class="db-title" data-act="ctitle" value="${esc(c.title || '')}" placeholder="題名" aria-label="題名" data-user-text>` : `<h2>${esc(W[k].n)}</h2>`}
        <span class="db-tools"><span class="db-sz">${SIZES.map(s => `<button data-act="size" data-v="${s}" class="${s === sz ? 'on' : ''}">${{ S: '小', M: '中', L: '大' }[s]}</button>`).join('')}</span><button class="db-x" data-act="hide" title="隠す" aria-label="隠す">✕</button></span></div>${body}</section>`;
    }).join('') || `<div class="db-empty" style="grid-column:1/-1">パーツがありません。「✎ 並べ替え」→「＋ パーツ」で足します。</div>`;
    if (keep) { const el = g.querySelector(`.db-w[data-k="${CSS.escape(keep.k || '')}"] [data-act="${keep.act}"]${keep.i != null ? `[data-i="${keep.i}"]` : ''}`); if (el) { el.focus(); try { el.setSelectionRange(keep.s, keep.e); } catch (e) {} } }
    g.querySelectorAll('.db-cal').forEach(c => { c.scrollLeft = c.scrollWidth; });   // カレンダーは狭い画面で入りきらないので、今日（右の端）を見せる
    taWatch(g);
    setTimeout(autoCheck, 0);
  }
  // 自由なパーツの文の欄の高さ（v53.351・オーナー「最後に調節した高さを、どこの端末でも記憶」）。
  // 右下のつまみで高さを変えたら、その項目の h（px）に入れてパーツと一緒に送る（ほかの端末にも届く）。描いた直後の高さは書かない
  let taRO = null; const taT = {};
  function taWatch(g) {
    if (!window.ResizeObserver) return;
    taRO?.disconnect();
    taRO = new ResizeObserver(es => es.forEach(e => {
      const el = e.target, h = el.offsetHeight; if (!h) return;
      if (!el.dataset.h0) { el.dataset.h0 = h; return; }
      if (Math.abs(h - Number(el.dataset.h0)) < 3) return;
      const k = el.closest('.db-w')?.dataset.k || '', i = +el.dataset.i, key = k + '|' + i;
      clearTimeout(taT[key]);
      taT[key] = setTimeout(() => { const c = k.startsWith('free:') && card(k.slice(5)), it = c && c.items && c.items[i];
        if (!it || it.type !== 'text' || !el.isConnected) return;
        const nh = Math.round(el.offsetHeight); if (!nh || Math.abs((Number(it.h) || 0) - nh) < 3) return;
        it.h = nh; el.dataset.h0 = nh; putCard(c); }, 500);
    }));
    g.querySelectorAll('textarea.db-ta').forEach(el => taRO.observe(el));
  }
  function drawDrawer() {
    LK = null; $('db-drt').textContent = 'パーツを追加';
    const on = new Set(layout().map(x => x[0]));
    const hiddenFree = Object.values(S.cards).filter(c => c && !c.del && (c.hidden || !on.has('free:' + c.id)));
    $('db-dl').innerHTML = `<div class="db-legend">${Object.entries(KIND).map(([k, n]) => `<span class="db-tag ${k}">${n}</span>`).join('')}</div>`
      + `<div class="db-dsec">自由なパーツ（中身を自分で作る・いくつでも）</div>`
      + FREE_PRESETS.map(p => `<div class="db-pi"><div class="db-ic">✎</div><div class="db-tx"><div class="db-t">${p.n}</div><div class="db-s">${p.ds}</div></div><button class="db-btn p" data-new="${p.k}">作る</button></div>`).join('')
      + (hiddenFree.length ? `<div class="db-dsec">作った自由なパーツ（隠しているもの）</div>` + hiddenFree.map(c => `<div class="db-pi"><div class="db-ic">✎</div><div class="db-tx"><div class="db-t" data-user-text>${esc(c.title || '（題名なし）')}</div><div class="db-s">項目 ${(c.items || []).length}</div></div><button class="db-btn" data-cdel="${esc(c.id)}">削除</button><button class="db-btn p" data-add="free:${esc(c.id)}">出す</button></div>`).join('') : '')
      + `<div class="db-dsec">用意したパーツ</div>`
      + Object.entries(W).map(([k, w]) => `<div class="db-pi"><div class="db-ic">${w.ic}</div><div class="db-tx"><div class="db-t">${w.n} <span class="db-tag ${w.k}">${KIND[w.k]}</span></div><div class="db-s">${w.ds}</div></div>${on.has(k) ? '<span class="db-s">表示中</span>' : `<button class="db-btn p" data-add="${k}">追加</button>`}</div>`).join('');
  }
  function onDrawer(e) {
    const lk = e.target.closest('[data-lkk]'), ln = e.target.closest('[data-lkn]');
    if (lk && LK) { linkPick(lk.dataset.lkk); return; }
    if (ln && LK) { linkAdd(LK.k, ln.dataset.lkn, ln.dataset.lkt || ln.dataset.lkn, ln.dataset.lkg ? { gid: ln.dataset.lkg } : null); return; }
    const a = e.target.closest('[data-add]'), n = e.target.closest('[data-new]'), dl = e.target.closest('[data-cdel]');
    if (a) { const k = a.dataset.add; if (k.startsWith('free:')) { const c = card(k.slice(5)); if (c && c.hidden) { delete c.hidden; putCard(c, true); } }
      setLayout([...layout().filter(x => x[0] !== k), [k, k.startsWith('free:') ? 'M' : W[k].sz]]); drawBody(); drawDrawer(); }
    else if (n) { const p = FREE_PRESETS.find(x => x.k === n.dataset.new); const c = { id: uid36(), made: now(), title: p.title || '', items: p.items.map(x => ({ id: uid36(), ...x })) };
      putCard(c, true); setLayout([...layout(), ['free:' + c.id, 'M']]); $('db-dw').hidden = true; drawBody();
      setTimeout(() => { const el = document.querySelector(`.db-w[data-k="free:${c.id}"]`); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.querySelector(c.title ? '.db-in' : '.db-title')?.focus(); }, 50); }
    else if (dl) { const c = S.cards[dl.dataset.cdel]; if (!c || !window.confirm(`「${c.title || '題名なし'}」を削除しますか？ 書いた中身も消えます。`)) return;
      S.cards[c.id] = { id: c.id, del: true, at: now() }; saveLocal(); push(['cards', c.id], S.cards[c.id]); drawDrawer(); }
  }
  function bindGrid() {
    const g = $('dbg');
    g.addEventListener('click', e => {
      const w = e.target.closest('.db-w'); const t = e.target.closest('[data-act],[data-open],[data-pick],[data-note]'); if (!t || !w) return;
      const k = w.dataset.k, L = layout(), i = L.findIndex(x => x[0] === k), act = t.dataset.act;
      if (t.dataset.open && !act) { const v = vOf(t.dataset.open); if (!v) return; const at = Number(t.dataset.at) || 0; at ? window.vpOpenAt?.(v.id, at) : window.openVPanel?.(v.id); return; }
      if (t.dataset.pick) { window.wkDrillOpen?.(t.dataset.pick); return; }
      if (t.dataset.note) { window._notesOpenNote?.(t.dataset.note); return; }
      if (act === 'size') { L[i][1] = t.dataset.v; setLayout(L); drawBody(); }
      else if (act === 'hide') { if (k.startsWith('free:')) { const c = card(k.slice(5)); if (c) { c.hidden = true; putCard(c, true); } } L.splice(i, 1); setLayout(L); drawBody(); }
      else if (act === 'reroll') { const d = dayKey(); P.today = { day: d, off: (P.today && P.today.day === d ? Number(P.today.off) || 0 : 0) + 1 }; saveP(); drawBody(); }
      else if (act === 'per') { P.topPer = t.dataset.v; saveP(); drawBody(); }
      else if (act === 'make') makeSum(periodOf('manual'), 'manual');
      else if (act === 'sumnav') { sumIdx = Math.max(0, sumIdx + Number(t.dataset.d)); openRef = null; drawBody(); }
      else if (act === 'msolve') { window.wkMurmurSolve?.(t.dataset.id); drawBody(); }
      else if (act === 'missues') window.wkMurmurOpenIssues?.();
      else if (act === 'aitrack') { const x = S.sums[t.dataset.s]?.problems?.[+t.dataset.i]; if (x) { window.wkMurmurTrackAi?.(t.dataset.s, x.text); drawBody(); } }
      else if (act === 'ref') { openRef = openRef === t.dataset.k ? null : t.dataset.k; drawBody(); }
      else if (k.startsWith('free:')) freeAct(card(k.slice(5)), act, t);
    });
    g.addEventListener('change', e => {
      const t = e.target, act = t.dataset.act, w = t.closest('.db-w'); if (!w) return;
      if (act === 'genre') { P.genre = t.value; saveP(); drawBody(); }
      else if (act === 'freq') { setFreq(t.value); drawBody(); }
      else if (act === 'icheck') { const c = card(w.dataset.k.slice(5)); if (c) { c.items[+t.dataset.i].done = t.checked; putCard(c); drawBody(); } }
    });
    g.addEventListener('input', e => {
      const t = e.target, w = t.closest('.db-w'); if (!w || !w.dataset.k.startsWith('free:')) return;
      const c = card(w.dataset.k.slice(5)); if (!c) return;
      if (t.dataset.act === 'ctitle') { c.title = t.value.slice(0, 80); putCard(c); }
      else if (t.dataset.act === 'itext') { c.items[+t.dataset.i].text = t.value.slice(0, 2000); putCard(c); }
    });
    g.addEventListener('submit', e => {
      const f = e.target.closest('[data-act="mpost"]'); if (!f) return; e.preventDefault();
      const b = f.elements.b.value.trim(); if (!b) return;
      if (window.wkMurmurQuickAdd?.(b)) { toast('書きました（Journal に入りました）'); drawBody(); }
    });
    // ドラッグで並べ替え（指でもマウスでも）
    g.addEventListener('pointerdown', e => {
      const gr = e.target.closest('.db-grip'); if (!gr || !edit) return; e.preventDefault();
      const w = gr.closest('.db-w'), r = w.getBoundingClientRect(), gh = w.cloneNode(true);
      gh.classList.add('db-ghost'); Object.assign(gh.style, { width: r.width + 'px', left: r.left + 'px', top: r.top + 'px' }); document.body.appendChild(gh);
      w.classList.add('db-drag'); D = { w, gh, dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY };
      try { gr.releasePointerCapture?.(e.pointerId); } catch (er) {}
      dragScroll();
    });
  }
  function freeAct(c, act, t) {
    if (!c) return; const i = +t.dataset.i;
    if (act === 'lgo') { const it = c.items[i]; if (it) linkGo(it); }
    else if (act === 'iadd' && t.dataset.t === 'link') { LK = { cid: c.id, k: '', q: '' }; linkSheet(); }
    else if (act === 'iadd') { const ty = t.dataset.t; c.items = [...(c.items || []), { id: uid36(), type: ty, text: '', ...(ty === 'counter' || ty === 'star' ? { n: 0 } : {}) }]; putCard(c); drawBody();
      setTimeout(() => { const els = document.querySelectorAll(`.db-w[data-k="free:${c.id}"] [data-act="itext"]`); els[els.length - 1]?.focus(); }, 0); }
    else if (act === 'idel') { const it = c.items[i]; if (it && (it.text || it.n) && !window.confirm('この項目を消しますか？')) return; c.items.splice(i, 1); putCard(c); drawBody(); }
    else if (act === 'icnt') { const it = c.items[i]; it.n = Math.max(0, (Number(it.n) || 0) + Number(t.dataset.d)); putCard(c); drawBody(); }
    else if (act === 'istar') { const it = c.items[i], v = Number(t.dataset.v); it.n = it.n === v ? v - 1 : v; putCard(c); drawBody(); }
  }
  // v53.332（オーナー「スマホでドラッグできない」）: 画面の上下の端に指を持っていくと画面が動く（スマホは1列で、行き先が画面の外にある）。
  // 指のドラッグはブラウザがスクロールに取ると pointercancel で止まるので、touchmove も止める・止まったら元に戻す
  function dragOver(x, y) {
    if (!D) return; D.gh.style.left = (x - D.dx) + 'px'; D.gh.style.top = (y - D.dy) + 'px';
    const g = $('dbg'), t = document.elementFromPoint(x, y)?.closest('.db-w:not(.db-ghost)');
    if (g && (!t || t.parentNode !== g)) {   // パーツの外: 最初のパーツより上なら先頭へ・最後のパーツより下なら最後へ
      const f = g.firstElementChild, l = g.lastElementChild;
      if (f && f !== D.w && y < f.getBoundingClientRect().top) g.insertBefore(D.w, f);
      else if (l && l !== D.w && y > l.getBoundingClientRect().bottom) g.appendChild(D.w);
      return;
    }
    if (!g || !t || t === D.w) return;
    const ks = [...g.children], a = ks.indexOf(D.w), b = ks.indexOf(t);
    g.insertBefore(D.w, a < b ? t.nextSibling : t);
  }
  function dragScroll() {
    if (!D) return;
    const vh = window.visualViewport?.height || innerHeight, nav = document.querySelector('.mobile-nav, #mnav')?.getBoundingClientRect?.();
    // 上の端は、上に残る見出し（ヘッダー）の下の端から数える（v53.333・オーナー「一気に上までやれない」）。指が見出しにかかったら最速
    const hd = document.querySelector('body > .topbar')?.getBoundingClientRect?.();
    const top = hd && hd.height && hd.bottom > 0 && hd.bottom < vh / 3 ? hd.bottom : 0;
    const bot = nav && nav.height && nav.top < vh ? nav.top : vh, edge = 110, sp = d => Math.min(40, Math.ceil(d / 2.5));
    const v = D.y < top + edge ? -sp(top + edge - D.y) : D.y > bot - edge ? sp(D.y - (bot - edge)) : 0;
    if (v) { scrollBy(0, v); dragOver(D.x, D.y); }
    requestAnimationFrame(dragScroll);
  }
  addEventListener('pointermove', e => { if (!D) return; D.x = e.clientX; D.y = e.clientY; dragOver(e.clientX, e.clientY); });
  addEventListener('touchmove', e => { if (!D) return; e.preventDefault(); const t = e.touches[0]; if (t) { D.x = t.clientX; D.y = t.clientY; dragOver(t.clientX, t.clientY); } }, { passive: false });
  // 指のときは pointercancel が来ても touchmove で続け、指を離した所（touchend）で決める
  addEventListener('pointercancel', e => { if (!D || e.pointerType === 'touch') return; D.gh.remove(); D.w.classList.remove('db-drag'); D = null; drawBody(); });
  addEventListener('touchend', () => dragEnd());
  addEventListener('touchcancel', () => dragEnd());
  addEventListener('pointerup', () => dragEnd());
  function dragEnd() {
    if (!D) return; const g = $('dbg'); D.gh.remove(); D.w.classList.remove('db-drag');
    const L = layout(), by = Object.fromEntries(L.map(x => [x[0], x]));
    const next = [...g.children].map(w => by[w.dataset.k]).filter(Boolean);
    D = null; if (next.length === L.length && next.some((x, i) => x !== L[i])) setLayout(next); drawBody();
  }

  // ── タブ（オーナーだけ出す）──
  function syncNav() {
    const on = owner();
    ['tnav-dashboard', 'fnav-dashboard', 'mnav-dashboard'].forEach(id => { const el = $(id); if (el) el.style.display = on ? '' : 'none'; });
    if (!on && visible()) window.switchTab?.('home');
  }
  setInterval(syncNav, 2000); setTimeout(syncNav, 300);

  window.renderDashboard = () => { syncNav(); render(); if (owner() && !PL) loadPL(); };
  // つぶやきの行き先「目標・覚えたいことに入れる」（v53.360・js/murmurs.js から）: 自由なパーツに1項目足すだけ
  const goalTargets = () => { const L = Object.values(S.cards).filter(c => c && !c.del).sort((a, b) => (a.made || 0) - (b.made || 0)), ts = new Set(L.map(c => c.title));
    return [...L.map(c => ({ id: c.id, title: c.title || '' })), ...FREE_PRESETS.filter(p => p.title && p.k !== 'word' && !ts.has(p.title)).map(p => ({ preset: p.k, title: p.title, isNew: true }))]; };
  function goalAdd(t, text) {
    text = String(text || '').trim(); if (!text) return null;
    let c = t.id ? card(t.id) : null; const p = FREE_PRESETS.find(x => x.k === t.preset);
    if (!c && !p) return null;
    if (!c) { const { text: _x, ...base } = p.items[0]; c = { id: uid36(), made: now(), title: p.title, items: [{ id: uid36(), ...base, text: '' }] }; }
    const can = x => x && ['text', 'check', 'star'].includes(x.type), last = [...(c.items || [])].reverse().find(can), ty = last ? last.type : 'check';
    let it = (c.items || []).find(x => can(x) && !String(x.text || '').trim());   // 空の項目があればそこへ
    if (!it) { it = { id: uid36(), type: ty, text: '', ...(ty === 'star' ? { n: 0 } : {}) }; c.items = [...(c.items || []), it]; }
    if (!it.id) it.id = uid36();
    it.text = (it.type === 'text' ? text : text.replace(/\s*\n\s*/g, ' ')).slice(0, 2000);
    putCard(c, true); if (visible()) drawBody();
    return { cid: c.id, iid: it.id, name: c.title || '' };
  }
  const lastSum = () => { const s = sums()[0]; return s ? { id: s.id, label: s.label || '', problems: (s.problems || []).map(x => ({ text: x.text })) } : null; };
  // タグの名前を変えた・まとめたら、タグのリンクも新しい名前にする（js/tag-ops.js から）。取り消しは、その後に変えていなければ戻す
  const renameTag = (gid, from, to) => { const out = [];
    Object.values(S.cards).forEach(c => { if (!c || c.del) return; let n = 0; (c.items || []).forEach(it => { if (it.type === 'link' && it.lk === 'tg' && it.gid === gid && it.ref === from) { it.ref = to; it.text = to; out.push({ cid: c.id, iid: it.id, from, to }); n++; } }); if (n) putCard(c, true); });
    return out; };
  const restoreTag = L => (L || []).forEach(r => { const c = card(r.cid), it = c && (c.items || []).find(x => x.id === r.iid); if (it && it.ref === r.to) { it.ref = r.from; it.text = r.from; putCard(c, true); } });
  window.wkDash = { goalTargets, goalAdd, lastSum, renameTag, restoreTag, murmurChanged: () => { if (visible() && !D) drawBody(); },
    syncChanged: () => { if (window._dashCloudReady?.()) unsent = 0; syncDraw(); }, applyRemote, playLocal, raw: () => JSON.parse(JSON.stringify(S)), _periodOf: periodOf, _autoCheck: autoCheck, _make: makeSum };
})();
