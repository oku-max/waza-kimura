// ═══ AI ボタンと、作成中の帯を1本にまとめる（v53.024・オーナー決定 mock-ai-menu.html） ═══
// ⚙ の「AI」に、字幕生成・自動ブックマーク・ブックマークの説明が一言の説明つきで並び、
// 「実行」で始まる。実行は、今までのボタンを押したのと同じ関数を引数なしで呼ぶだけ
// （vpGenSubtitle(id) / vpGenChapters(id) / vpBmDescAuto(id)）。中の流れは変えない。
// 「要約」（メモに入れる）は v53.199 で無くした（オーナー決定「AI にはメモには一切触らせない」）。
//
// 字幕が無いと進めないもの（ブックマークの説明）は、字幕が無いと分かった時点で押せない（オーナー指示）。
// 字幕の有無は _vpAiKit.subsOf（vpanel.js）で、確かめられなかったときは「無い」と言わない。
//
// 作成中の帯（左下）は3つで1本（wkAiJobs）。1件なら今までの帯と同じ見た目、2件以上なら
// 「AI 2件 作成中」になり、押すと1件ずつの一覧が開く。各機能は自分の状態を set / clear で知らせるだけ。
// 状態は画面の中だけ（保存しない・動画のデータに書かない）。
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const ORDER = ['sub', 'chap', 'desc', 'note', 'bulk', 'opus', 'opusph', 'opuserr', 'opuswait'];   // opuserr・opuswait＝解説ノート（Opus）の取り込めなかった理由・取り込み待ち（v53.310）   // opusph＝解説ノート（Opus）の写真（v53.295）   // opus＝解説ノート（Opus）へ送る（スマホ・2026-12-13）   // note＝解説ノート（v53.200・js/vp-ainote.js）   // desc＝ブックマークの説明（v53.199）   // bulk＝まとめて作る（bulk.js・v53.190。窓を閉じて続けるとき）

  // ── 作成中の帯（1本） ──
  // job: { phase:'run'|'done'|'fail', title, label, start, go, onGo, dock }
  //   dock … 帯に出すか（窓が開いている間は出さない。数えるのは AI ボタンの件数）
  const jobs = {};
  let listOpen = false, clock = null;
  function render() {
    let dock = document.getElementById('vp-ai-dock');
    const ks = ORDER.filter(k => jobs[k] && jobs[k].dock);
    if (!ks.length) { dock?.remove(); listOpen = false; }
    else {
      if (!dock) { dock = document.createElement('div'); dock.id = 'vp-ai-dock'; dock.className = 'vp-ai-dock'; document.body.appendChild(dock); }
      const row = (k, solo) => {
        const j = jobs[k];
        const lead = j.phase === 'run' ? '<span class="vp-flow-spin"></span>' : j.phase === 'fail' ? '<span>⚠️</span>' : '<span>✔</span>';
        const el = j.phase === 'run' && j.start ? ` · <span class="vp-ai-el" data-k="${k}">${fmt(Date.now() - j.start)}</span>` : '';
        const sm = [j.label, j.title].filter(Boolean).join(' · ');
        return `<div class="vp-ai-row${solo ? ' solo' : ''}" data-ai-kind="${k}">${lead}<span class="vp-chap-chip-t"><b>${esc(j.head)}</b>${el}<small>${esc(sm)}</small></span>`
          + (j.go ? `<i data-go="${k}">${esc(j.go)}</i>` : '')
          + (j.phase !== 'run' ? `<button class="vp-ai-x" data-x="${k}" title="消す">✕</button>` : '') + '</div>';
      };
      if (ks.length === 1) dock.innerHTML = row(ks[0], true);
      else {
        const run = ks.filter(k => jobs[k].phase === 'run').length, fin = ks.length - run;
        // 英語表示で訳せるよう、1つの言い回しを1つの文字のかたまりにする（i18n の TEMPLATE_AUTO '#件 作成中' 等）
        const head = (run ? `<span>${run}件 作成中</span>` : '') + (run && fin ? ' · ' : '') + (fin ? `<span>${fin}件 完了</span>` : '');
        dock.innerHTML = `<div class="vp-ai-head" data-toggle>${run ? '<span class="vp-flow-spin"></span>' : '<span>✔</span>'}<span class="vp-chap-chip-t"><b>AI ${head}</b><small>${ks.map(k => `<span>${esc(jobs[k].name)}</span>`).join(' · ')}</small></span><i>${listOpen ? '閉じる' : '一覧'}</i></div>`
          + (listOpen ? `<div class="vp-ai-list">${ks.map(k => row(k, false)).join('')}</div>` : '');
      }
      dock.onclick = e => {
        const x = e.target.closest('[data-x]'); if (x) { e.stopPropagation(); clear(x.dataset.x); return; }
        if (e.target.closest('[data-toggle]')) { listOpen = !listOpen; render(); return; }
        const r = e.target.closest('[data-ai-kind]');
        // goOnly（元に戻す 等・取り返しに関わる操作）は、その文字を押したときだけ動かす（行のどこを押しても動く、にしない）
        if (r && (!jobs[r.dataset.aiKind]?.goOnly || e.target.closest('[data-go]'))) open(r.dataset.aiKind);
      };
    }
    placeDock();
    // AI ボタンの件数（窓が開いていても数える）
    document.querySelectorAll('.vp-ai-btn').forEach(b => { b.innerHTML = window._wkAiBtnInner(); });
    document.querySelectorAll('.vp-gear-ai').forEach(b => { b.innerHTML = window._wkAiGearBadge(); });   // v53.118 から AI は ⚙ の中
    window.wkVpDrawerRefresh?.();
    const anyRun = ORDER.some(k => jobs[k] && jobs[k].phase === 'run' && jobs[k].start);
    if (anyRun && !clock) clock = setInterval(tick, 1000);
    if (!anyRun && clock) { clearInterval(clock); clock = null; }
    if (menuId) renderMenu();
  }
  // 帯が動画パネルのボタン（スキップの列など）・動画に重なったら、重ならない場所へずらす（2026-12-16 オーナー「ここがじゃまでボタンがおせない」）。
  // 今の場所が空いていれば動かさない。重なったときだけ、いつもの左下にいちばん近い空いた場所を探す（横 40px・縦 16px 刻み）。
  // どこも空いていなければ左下のまま。置き場所は画面の中だけ（保存しない）
  // まずボタンにも動画にも重ならない場所、無ければボタンにだけ重ならない場所（動画の上）。どちらも無ければ左下
  function placeDock() {
    const dock = document.getElementById('vp-ai-dock'); if (!dock) return;
    const vp = document.getElementById('vpanel');
    const rects = sel => vp && vp.getClientRects().length ? [...vp.querySelectorAll(sel)].filter(e => !dock.contains(e))
      .map(e => e.getBoundingClientRect()).filter(r => r.width && r.height && r.bottom > 0 && r.top < innerHeight) : [];
    // 開いている ⚙ の引き出し・小さなメニューは、ボタンだけでなく窓ごと避ける（v53.322・オーナー「プロセス示すウィンドウが邪魔なんだって、裏のボタン押せねーじゃん」。
    // 引き出し #vp-more-menu は body の直下にあり #vpanel の中しか見ていなかったので、引き出しの「その他」の段に帯が重なっていた）
    const pops = [...document.querySelectorAll('#vp-more-menu,.memo-fol-pop,#drl-pop,#vp-ai-menu')].filter(e => !dock.contains(e) && e.getClientRects().length)
      .map(e => e.getBoundingClientRect()).filter(r => r.width && r.height && r.bottom > 0 && r.top < innerHeight);
    const btns = rects('button,a[href],a[onclick],input,select,textarea,[role="button"]').concat(pops), vids = rects('video,iframe,#vpanel-video-wrap');
    const reset = () => { dock.style.left = dock.style.top = dock.style.right = dock.style.bottom = ''; };
    if (!btns.length && !vids.length) return reset();
    const d0 = dock.getBoundingClientRect(), W = d0.width, H = d0.height;
    const hit = (obs, x, y) => obs.some(r => r.right > x && r.left < x + W && r.bottom > y && r.top < y + H);
    const all = btns.concat(vids);
    if (!hit(all, d0.left, d0.top)) return;
    const x0 = 14, y0 = innerHeight - H - 16, xs = [];
    for (let x = 14; x <= innerWidth - W - 14; x += 40) xs.push(x);
    xs.push(Math.max(14, innerWidth - W - 14));
    const find = obs => { let best = null;
      for (let y = y0; y >= 14; y -= 16) for (const x of xs) { if (hit(obs, x, y)) continue; const dist = Math.abs(x - x0) + Math.abs(y - y0); if (!best || dist < best.dist) best = { x, y, dist }; }
      return best; };
    const best = find(all) || find(btns);
    if (!best) return reset();
    const k = window.wkZoomK ? window.wkZoomK() : 1;
    dock.style.right = ''; dock.style.bottom = 'auto';
    dock.style.left = (best.x / k) + 'px'; dock.style.top = (best.y / k) + 'px';
  }
  window._wkAiDockPlace = placeDock;
  setInterval(() => { if (document.getElementById('vp-ai-dock')) placeDock(); }, 700);
  function tick() {
    document.querySelectorAll('.vp-ai-el').forEach(e => { const j = jobs[e.dataset.k]; if (j && j.start) e.textContent = fmt(Date.now() - j.start); });
    document.querySelectorAll('.vp-ai-mel').forEach(e => { e.textContent = fmt(Date.now() - Number(e.dataset.start)); });
  }
  const NAME = { sub: '字幕生成', chap: '自動ブックマーク', desc: 'ブックマークの説明', note: '解説ノート', bulk: '一括作成', opus: '解説ノート（Opus）', opusph: '解説ノート（Opus）の写真', opuserr: '解説ノート（Opus）', opuswait: '解説ノート（Opus）の取り込み待ち' };
  function set(kind, o) {
    jobs[kind] = Object.assign({ name: NAME[kind], dock: true }, jobs[kind] && jobs[kind].phase === o.phase ? jobs[kind] : {}, o);
    clearTimeout(jobs[kind]._t);
    if (o.ttl) jobs[kind]._t = setTimeout(() => clear(kind), o.ttl);
    render();
  }
  function clear(kind) { if (!jobs[kind]) return; clearTimeout(jobs[kind]._t); delete jobs[kind]; render(); }
  function open(kind) {
    const j = jobs[kind]; if (!j) return;
    const f = j.onGo;
    if (j.phase !== 'run') clear(kind);
    f?.();
  }
  window.wkAiJobs = { set, clear, open, get: k => jobs[k] || null };

  // ── 字幕生成の帯（字幕生成は窓を持たないので、ここで帯に載せる。段階の言葉は今までのボタンの文字） ──
  // vpanel.js の vpGenSubtitle が、ボタンから呼ばれたとき（preset なし）だけ呼ぶ。
  window._wkAiSubStep = function (id, txt) {
    const v = (window.videos || []).find(x => x.id === id);
    const cur = jobs.sub;
    set('sub', { phase: 'run', head: '字幕を作成中', label: String(txt || '').replace(/^⏳\s*/, ''), title: v?.title || '', vid: id,
      start: cur && cur.phase === 'run' ? cur.start : Date.now(), go: '', onGo: null });
  };
  window._wkAiSubEnd = function (id, r) {
    if (!jobs.sub) return;   // 何も始めなかった（言語の選択・確認でやめた）
    const v = (window.videos || []).find(x => x.id === id);
    if (r && r.ok) window.wkAiRowsForget?.(id);
    if (r && r.ok) set('sub', { phase: 'done', head: '字幕ができました', label: r.target || '', title: v?.title || '', go: '', ttl: 20000 });
    else if (r && r.skipped) clear('sub');
    else set('sub', { phase: 'fail', head: '字幕を作れませんでした', label: r?.error || '', title: v?.title || '', go: '' });
  };

  // ── AI のメニュー ──
  let menuId = null, menuEl = null, veil = null, subs = null, anchor = null;
  const mobile = () => window.matchMedia('(max-width: 768px)').matches;
  function close() {
    menuEl?.remove(); veil?.remove(); menuEl = veil = null; menuId = null; anchor = null;
    document.removeEventListener('mousedown', onOut, true); document.removeEventListener('keydown', onKey, true);
  }
  const onOut = e => { if (menuEl && !menuEl.contains(e.target) && !e.target.closest?.('.vp-ai-btn')) close(); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };

  window.vpAiMenu = function (id, btn) {
    if (menuId === id) { close(); return; }
    close();
    menuId = id; anchor = btn || document.getElementById('vp-ai-' + id); subs = { loading: true };
    menuEl = document.createElement('div'); menuEl.id = 'vp-ai-menu'; menuEl.className = 'vp-ai-menu' + (mobile() ? ' sheet' : '');
    if (mobile()) { veil = document.createElement('div'); veil.className = 'vp-ai-veil'; veil.onclick = close; document.body.appendChild(veil); }
    document.body.appendChild(menuEl);
    renderMenu();
    setTimeout(() => { document.addEventListener('mousedown', onOut, true); document.addEventListener('keydown', onKey, true); }, 0);
    const K = window._vpAiKit;
    (K ? K.subsOf(id) : Promise.resolve({ ok: false, why: 'error' })).then(r => { if (menuId === id) { subs = r; renderMenu(); } });
  };

  // 1行ずつの中身（AI のメニューと ⚙ の引き出しが同じものを使う。v53.118）
  //   dis … 押せない／busy … 作成中（start は経過の起点）／run … 押したとき（今までのボタンと同じ関数）
  function rowsFor(id, subs) {
    const K = window._vpAiKit || {};
    const v = (window.videos || []).find(x => x.id === id);
    const isGd = v?.pt === 'gdrive';
    // 始められない理由（ログイン・Drive の認証）は、字幕の有無より先に言う
    const block = !window._firebaseCurrentUser?.() ? 'Googleにログインしてください'
      : (isGd && !window.getDriveTokenIfAvailable?.()) ? 'Google Drive の認証が必要です（動画の「Googleで認証して再生」を押してください）' : '';
    const has = subs && subs.ok ? subs.labels.length > 0 : null;   // true / false / null（まだ・確かめられない）
    const el = t => t ? `<span class="vp-ai-mel" data-start="${t}">${fmt(Date.now() - t)}</span>` : '';
    const rows = [];

    if (K.isOwner?.()) {
      const j = jobs.sub && jobs.sub.phase === 'run' && jobs.sub.vid === id ? jobs.sub : null;
      let st = '', cls = '';
      if (block) st = block;
      else if (subs?.loading) st = '字幕を確かめています…';
      else if (has) { st = `${subs.labels.join(' / ')} の字幕がすでに存在しています。再度作成する場合は上書きされます。`; cls = 'warn'; }
      else if (subs && !subs.ok && subs.why === 'error') st = '字幕の有無を確かめられませんでした';
      rows.push({ k: 'sub', ic: '💬', nm: '字幕生成', ds: '音声を文字起こしして字幕を作ります。', st, cls,
        dis: !!(block || (jobs.sub && jobs.sub.phase === 'run')), busy: !!j, start: j?.start,   // 作成中は押せない（今までどおり）
        btn: j ? `<button class="vp-ai-run busy" disabled><span class="vp-flow-spin"></span>${el(j.start)}</button>`
               : `<button class="vp-ai-run" data-run="sub" ${block || (jobs.sub && jobs.sub.phase === 'run') ? 'disabled' : ''}>実行</button>` });
    }
    {
      const cj = K.chapJob?.();
      const mine = cj && cj.id === id;
      const yt = K.ytChaps?.(id);
      // AI を使う作り方はオーナーだけ（v53.181）。ほかの人は YouTube のチャプターの取り込みだけ
      const own = !!K.isOwner?.();
      const isYtV = !!(K.ytChaps && K.ytChaps(id) !== null);   // null＝YouTube の動画ではない
      let st = '', off = false;
      if (block) st = block;
      else if (!own) {
        if (!isYtV) { st = 'YouTubeの動画だけで使えます'; off = true; }
        else if (Array.isArray(yt) && !yt.length) { st = 'この動画にはYouTubeのチャプターがありません'; off = true; }
        else if (Array.isArray(yt)) st = `この動画にはYouTubeのチャプターが${yt.length}個あります（取り込めます）`;
      } else {
        const parts = [];
        if (Array.isArray(yt) && yt.length) parts.push(`この動画にはYouTubeのチャプターが${yt.length}個あります（取り込めます）`);
        if (has === false) parts.push('字幕が無いときは、字幕を作ってからブックマークを検出します');
        st = parts.join('。');
      }
      const btn = mine && cj.phase === 'run' ? `<button class="vp-ai-run busy" data-run="chap"><span class="vp-flow-spin"></span>${el(cj.start)}</button>`
        : mine && cj.phase === 'ready' ? `<button class="vp-ai-run" data-run="chap">確認する</button>`
        : mine ? `<button class="vp-ai-run" data-run="chap">開く</button>`
        : `<button class="vp-ai-run" data-run="chap" ${block || off ? 'disabled' : ''}>実行</button>`;
      rows.push({ k: 'chap', ic: '📑', nm: '自動ブックマーク',
        ds: own ? '話の区切りを見つけて、ブックマークにします。' : 'YouTubeのチャプターを取り込んで、ブックマークにします。', st, cls: '', btn,
        dis: !!((block || off) && !mine), busy: !!(mine && cj.phase === 'run'), start: mine ? cj.start : 0, go: mine && cj.phase === 'ready' ? '確認する' : mine ? '開く' : '' });
    }
    if (K.isOwner?.()) {
      // ブックマークの説明（v53.199）: いまあるブックマークに、字幕から説明だけを入れる。字幕が無ければ押せない
      const bj = window.vpBmDescBusy?.();
      const mine = bj && bj.id === id;
      const c = window.vpBmDescCount?.(id) || { empty: 0, filled: 0 };
      let st = '', cls = '', dis = false;
      if (block) { st = block; dis = true; }
      else if (!(c.empty + c.filled)) { st = '先にブックマークが必要です'; dis = true; }
      else if (subs?.loading) { st = '字幕を確かめています…'; dis = true; }
      else if (has === false) { st = '先に字幕生成が必要です'; cls = 'warn'; dis = true; }
      else st = c.empty ? `説明が空のブックマークが${c.empty}件あります` : 'どのブックマークにも説明があります（作り直せます）';
      if (bj && !mine) dis = true;
      const btn = mine ? `<button class="vp-ai-run busy" disabled><span class="vp-flow-spin"></span>${el(bj.start)}</button>`
        : `<button class="vp-ai-run" data-run="desc" ${dis ? 'disabled' : ''}>実行</button>`;
      rows.push({ k: 'desc', ic: '📝', nm: 'ブックマークの説明', ds: '各ブックマークで語られていることを、説明に入れます。', st, cls, btn,
        dis: !!(dis || mine), busy: !!mine, start: mine ? bj.start : 0 });
    }
    if (false && K.isOwner?.() && window.wkAiNoteState) {   // 2026-12-15 解説ノート（Opus ではない方）は出さない（オーナー「いらない」）。解説ノート（Opus）は下
      // 解説ノート（v53.200）: 字幕から「咀嚼した解説」を作って、動画パネルの「解説」の欄に出す。メモには書かない。
      // 解説がもうあれば、押すと開いて見せるだけ（作り直すのは欄の中の「作り直す」）。無くて字幕も無ければ押せない
      const ns = window.wkAiNoteState(id);
      const mine = ns.busy && ns.busy.id === id;
      let st = '', cls = '', dis = false;
      if (ns.has) st = '';
      else if (block) { st = block; dis = true; }
      else if (subs?.loading) { st = '字幕を確かめています…'; dis = true; }
      else if (has === false) st = '字幕を作ってから解説を作ります';   // v53.209: 字幕が無ければ先に字幕を作る（押せる）
      if (ns.busy && !mine && !ns.has) dis = true;
      const btn = mine ? `<button class="vp-ai-run busy" disabled><span class="vp-flow-spin"></span>${el(ns.busy.start)}</button>`
        : `<button class="vp-ai-run" data-run="note" ${dis ? 'disabled' : ''}>${ns.has ? '開く' : '実行'}</button>`;
      rows.push({ k: 'note', ic: '📖', nm: '解説ノート', ds: '字幕から、噛み砕いた解説を作ります。メモには書きません。', st, cls, btn,
        dis: !!(dis || mine), busy: !!mine, start: mine ? ns.busy.start : 0, go: ns.has ? '開く' : '' });
    }
    if (K.isOwner?.() && window.vpOpusNoteSend) {
      // 解説ノート（Opus）（v53.265・オーナーだけ）: 字幕・ブックマーク・仕切りを Drive の1ファイルに送り、Opus のページを開く。
      // AI はここでは呼ばない（ページの中で、Claude のプランの Opus が作る）。字幕が無ければ押せない
      let st = '', cls = '', dis = false;
      if (block) { st = block; dis = true; }
      else if (subs?.loading) { st = '字幕を確かめています…'; dis = true; }
      else if (has === false) { st = '先に字幕生成が必要です'; cls = 'warn'; dis = true; }
      rows.push({ k: 'opus', ic: '📘', nm: '解説ノート（Opus）', ds: 'この動画の字幕とブックマークを Opus のページへ送って開きます。API は使いません。', st, cls,
        btn: `<button class="vp-ai-run" data-run="opus" ${dis ? 'disabled' : ''}>送る</button>`, dis, busy: false, start: 0 });
    }
    return rows;
  }
  function renderMenu() {
    if (!menuEl || !menuId) return;
    const id = menuId;
    const rows = rowsFor(id, subs);

    menuEl.innerHTML = `<div class="vp-ai-mt"><b>AI</b><button class="vp-ai-mx" data-close title="閉じる">✕</button></div>`
      + rows.map(r => `<div class="vp-ai-it" data-k="${r.k}"><div class="vp-ai-ic">${r.ic}</div><div class="vp-ai-bd"><div class="vp-ai-nm">${r.nm}</div>`
        + `<div class="vp-ai-ds">${r.ds}</div>${r.st ? `<div class="vp-ai-st ${r.cls}">${esc(r.st)}</div>` : ''}</div>${r.btn}</div>`).join('');
    menuEl.querySelector('[data-close]').onclick = close;
    menuEl.querySelectorAll('[data-run]').forEach(b => b.onclick = () => { const k = b.dataset.run; close(); runAi(k, id); });
    place();
  }
  // 実行は今までのボタンを押したのと同じ関数を id だけで呼ぶ
  function runAi(k, vid) {
    if (k === 'sub') window.vpGenSubtitle?.(vid);
    else if (k === 'chap') window.vpGenChapters?.(vid);
    else if (k === 'desc') window.vpBmDescAuto?.(vid);
    else if (k === 'note') window.wkAiNoteGo?.(vid);
    else if (k === 'opus') window.vpOpusNoteSend?.(vid);
  }
  // ⚙ の引き出し（js/vp-drawer.js）から: 字幕の有無を確かめ（同じ動画なら1回だけ）、行の中身を返す。確かめ終わったら onReady
  const subsCache = {};
  window.wkAiRows = function (id, onReady) {
    let c = subsCache[id];
    if (!c || (c.at && Date.now() - c.at > 60000)) {   // ほかの所（一括処理など）で作った字幕も、少したてば拾う
      c = subsCache[id] = { r: { loading: true } };
      const K = window._vpAiKit;
      (K ? K.subsOf(id) : Promise.resolve({ ok: false, why: 'error' })).then(r => { c.r = r; c.at = Date.now(); onReady?.(); });
    }
    return rowsFor(id, c.r);
  };
  // 字幕を作った・別の動画を開いた後は確かめ直す
  window.wkAiRowsForget = id => { if (id) delete subsCache[id]; else Object.keys(subsCache).forEach(k => delete subsCache[k]); };
  window.wkAiRun = runAi;
  function place() {
    if (!menuEl || menuEl.classList.contains('sheet')) return;
    // 表示の大きさ（body.style.zoom）で割り戻す（v53.034。割らないと 1.3 倍ずれて下にはみ出した）
    const k = window.wkZoomK?.() || 1, r0 = anchor?.isConnected ? anchor.getBoundingClientRect() : null;
    const r = r0 && { top: r0.top / k, bottom: r0.bottom / k, left: r0.left / k, right: r0.right / k };
    const w = menuEl.offsetWidth, h = menuEl.offsetHeight, vw = window.innerWidth / k, vh = window.innerHeight / k, m = 8;
    let top = r ? r.bottom + 6 : m;
    if (r && top + h > vh - m && r.top - 6 - h >= m) top = r.top - 6 - h;
    menuEl.style.top = Math.max(m, Math.min(top, vh - h - m)) + 'px';
    menuEl.style.left = Math.max(m, Math.min(r ? r.right - w : m, vw - w - m)) + 'px';
  }
  // 字幕生成の言語のメニューは、押したボタン（今は AI）の下に出す（vpanel.js の _askSubtitleLang が読む）
  // v53.118 から AI ボタンは ⚙ の中。押したショートカット（あれば）→ ⚙ の下に出す
  window._wkAiAnchor = id => document.getElementById('vp-ai-' + id) || document.querySelector(`#vp-sc-${CSS.escape(id)} [data-sc="sub"]`) || document.getElementById('vp-more-btn');
  window._wkAiMenuClose = close;
  window._wkAiMenuRefresh = () => renderMenu();
  // 動画パネルを作り直すとき、ボタンの中身（作成中の件数）を同じに出す
  window._wkAiGearBadge = () => { const n = ORDER.filter(k => jobs[k] && jobs[k].phase === 'run').length;
    return n ? `<span class="vp-ai-n">${n}</span>` : ''; };
  window._wkAiBtnInner = () => { const n = ORDER.filter(k => jobs[k] && jobs[k].phase === 'run').length;
    return 'AI' + (n ? ` <span class="vp-flow-spin"></span><span class="vp-ai-n">${n}</span>` : ''); };
})();
