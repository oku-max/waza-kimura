// ═══ 動画パネルの ⚙ を1つの引き出しに（v53.118・オーナー決定 mock-vp-drawer.html） ═══
// オーナー「引き出しは一つにして、その中に全部入ってると思えば、そこを一回押してそこから探す」
//        「好きなボタンを独立して表示させられる」「4つまで」「デフォルトは何もなし」「線で区切ろう」
//        「ショートカットは端末ごとではなくアカウント全体で。引き出しでも設定画面でも設定できるように」
//
// 引き出しの中身（上から）: 字幕／再生（リピート・シャッフル・リバース・ループ再生＋速度）／
//   残す（ブックマーク・ループを作る・メモに時刻・写真をメモに）／AI（字幕生成・チャプター・要約）／
//   その他（YouTube検索・タイトル編集・リストに追加・Drive を開く）
// 押したら何をするか・いまの状態は vpanel.js の window._vpActKit（今までのボタンと同じ関数を呼ぶだけ）、
// AI は vp-ai.js の wkAiRows / wkAiRun（今までの AI のメニューと同じ決まり）。ここは並べて描くだけ。
//
// ショートカット（⚙ の右に4つまで）の保存:
//   localStorage wk_vpShortcuts = { list, at, uid } と Firestore users/{uid}/data/vpPrefs の shortcuts（firebase.js）。
//   新しい方（at）を採る。選び直したときだけ書く（既定＝何も無い、は書かない）。ほかのアカウントの控えは使わない・送らない。
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // タイルの名前の折り返し位置（v53.308）: 漢字→カタカナの境・「の」の後・「（」の前でだけ折る（「自動ブックマー／ク」と語の途中で折らない）
  function nmWrap(t) { return esc(t).replace(/([\u4e00-\u9fff])(?=[\u30a1-\u30ff])/g, '$1<wbr>').replace(/の/g, 'の<wbr>').replace(/（/g, '<wbr>（'); }
  const fmt = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const svg = b => `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${b}</svg>`;
  const IC = {
    rep: svg('<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>'),
    shuf: svg('<polyline points="17 3 21 6 17 9"/><path d="M2 19H5C9 19 15 6 21 6"/><polyline points="17 15 21 18 17 21"/><path d="M2 5H5C9 5 15 18 21 18"/>'),
    mir: '<b class="vpd-mir">R|Я</b>',
    ab: svg('<path d="M4 7h13a3 3 0 0 1 3 3v1"/><polyline points="14 4 17 7 14 10"/><path d="M20 17H7a3 3 0 0 1-3-3v-1"/><polyline points="10 20 7 17 10 14"/>'),
    bm: svg('<path d="M6 3h12v18l-6-4-6 4z"/>'),
    loop: '<span class="drl-pill">LOOP</span>',
    ts: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2"/><path d="M9 2h6"/>'),
    shot: svg('<path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>'),
    sub: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 13h4M13 13h4M7 16h7"/>'),
    chap: svg('<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>'),
    desc: svg('<path d="M5 4h14v16H5z"/><path d="M8 9h8M8 13h8M8 17h5"/>'),   // ブックマークの説明（v53.199。前の「要約」sum は無くした＝ショートカットに選んでいても出ないだけ）
    note: svg('<path d="M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 0-2 2z"/><path d="M20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2z"/>'),   // 解説ノート（v53.200）
    opus: svg('<path d="M5 4h10l4 4v12H5z"/><path d="M15 4v4h4"/><path d="M9 14l2 2 4-4"/>'),   // 解説ノート（Opus）へ送る（v53.265・オーナーだけ）
    srch: svg('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>'),
    ttl: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
    list: svg('<path d="M4 6h11M4 12h11M4 18h7"/><path d="M18 15v6M15 18h6"/>'),
    info: svg('<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.3"/>'),
    drv: svg('<path d="M8.5 4h7l6 10.5-3.5 6h-12l-3.5-6z"/><path d="M8.5 4l6 10.5H21.5M2.5 14.5L9 4"/>'),
  };
  const NAME = { rep: 'リピート', shuf: 'シャッフル', mir: 'リバース', bm: 'ブックマーク', loop: 'ループを作る', ts: 'メモに時刻', shot: '写真をメモに',
    sub: '字幕生成', chap: '自動ブックマーク', desc: 'ブックマークの説明', note: '解説ノート', opus: '解説ノート（Opus）', srch: 'YouTube検索', ttl: 'タイトル編集', info: 'タグ・情報', list: 'リストに追加', drv: 'Drive を開く' };
  const GROUPS = [
    ['play', '再生', ['rep', 'shuf', 'mir']],
    ['rec', '残す', ['bm', 'loop', 'ts', 'shot', 'info']],
    ['ai', 'AI', ['sub', 'chap', 'desc', 'note', 'opus']],
    ['etc', 'その他', ['srch', 'ttl', 'list', 'drv']],   // タイトル編集は v53.138 で「タグ・情報」の中へ移したが見つからない（オーナー「タイトルを編集する、が消えてるよ」）ので v53.195 でここにも戻した
  ];
  const AI = new Set(['sub', 'chap', 'desc', 'note', 'opus']);
  const REC = new Set(['bm', 'loop', 'ts', 'shot', 'info']);
  const MAX = 4;

  // ── ショートカットの保存 ──
  const LS = 'wk_vpShortcuts';
  const clean = list => [...new Set((Array.isArray(list) ? list : []).map(String).filter(k => NAME[k]))].slice(0, MAX);
  const uidNow = () => window._firebaseCurrentUser?.()?.uid || null;
  function readLocal() { try { const o = JSON.parse(localStorage.getItem(LS) || 'null'); if (o && Array.isArray(o.list)) return o; } catch (e) {} return null; }
  function writeLocal(o) { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {} }
  let cur = readLocal();
  const mine = (o, uid) => !!o && (!o.uid || !uid || o.uid === uid);
  window.wkVpSc = {
    list() { return mine(cur, uidNow()) ? clean(cur.list) : []; },
    set(list) {
      cur = { list: clean(list), at: Date.now(), uid: uidNow() };
      writeLocal(cur);
      window._vpPrefPush?.({ list: cur.list, at: cur.at });
      refreshAll();
    },
    // クラウドから届いた分（firebase.js）。first＝ログイン直後の1回目。戻り値は「送るもの」（手元の方が新しいとき）
    applyRemote(cloud, uid, first) {
      const ok = cloud && Array.isArray(cloud.list) && Number(cloud.at) > 0;
      const loc = mine(cur, uid) && Number(cur?.at) > 0 ? cur : null;
      if (ok && (!loc || Number(cloud.at) >= Number(loc.at))) {
        cur = { list: clean(cloud.list), at: Number(cloud.at), uid };
        writeLocal(cur); refreshAll(); return null;
      }
      if (first && loc && (!ok || Number(loc.at) > Number(cloud.at))) {
        cur = Object.assign({}, loc, { uid }); writeLocal(cur);
        return { list: clean(cur.list), at: Number(cur.at) };
      }
      refreshAll();
      return null;
    },
  };

  // ── その動画でその項目を出すか・いまの状態 ──
  const kit = () => window._vpActKit;
  function applies(k, id) {
    const K = kit(); if (!K) return false;
    if (AI.has(k)) return K.hasAi(id) && aiRow(k, id) != null;
    if (REC.has(k) && !K.inLib(id)) return false;
    if (k === 'info') return !!document.getElementById('vp-info-' + id);   // 動画パネルの下の欄がある時だけ   // ライブラリに無い動画（YouTube検索の動画パネル）には書く先が無い
    if (k === 'drv' || k === 'list') return !K.state(k, id).off;   // Drive の動画だけ・ライブラリにある動画だけ（今までと同じ）
    return true;
  }
  let aiCache = null;   // { id, rows }（1回の描画の中で使い回す）
  function aiRow(k, id) {
    if (!window.wkAiRows) return null;
    if (!aiCache || aiCache.id !== id) aiCache = { id, rows: window.wkAiRows(id, () => { aiCache = null; refreshAll(); }) };
    return aiCache.rows.find(r => r.k === k) || null;
  }
  function stateOf(k, id) {
    if (AI.has(k)) {
      const r = aiRow(k, id) || {};
      return { on: !!r.busy, st: r.busy ? '' : (r.go || ''), off: !!r.dis, why: r.st || '', busy: !!r.busy, start: r.start || 0 };
    }
    return kit().state(k, id) || {};
  }
  function tap(k, id, el) {
    const K = kit(); if (!K) return false;
    const s = stateOf(k, id);
    if (s.off) { window.toast?.(s.why || (AI.has(k) ? '今は実行できません' : '今は使えません')); return true; }
    if (AI.has(k)) { closeDrawer(); window.wkAiRun?.(k, id); return false; }
    if (k === 'info') {   // ショートカットから押したときは引き出しを開いてから
      if (!D || D.id !== id || !D.el.isConnected) window.wkVpDrawerToggle(id, document.getElementById('vp-more-btn') || el);
      showInfo(); return true;
    }
    const keep = K.run(k, id, el);
    return keep;
  }

  // ── ⚙ の右のショートカット ──
  window.wkVpScHTML = function (id) {
    aiCache = null;
    return wkVpSc.list().filter(k => applies(k, id)).map(k => {
      const s = stateOf(k, id);
      const loop = k === 'loop';
      const ic = loop ? (s.on ? '■' : IC.loop) : s.busy ? '<span class="vp-flow-spin"></span>' : IC[k];
      return `<button type="button" data-sc="${k}" class="vp-sc-btn${s.on ? ' on' : ''}${s.off ? ' off' : ''}${loop ? ' vp-drill-hd' : ''}"${loop ? ` id="vp-drill-hd-${esc(id)}"` : ''}`
        + ` title="${esc(NAME[k] + (s.off && s.why ? '（' + s.why + '）' : ''))}" aria-label="${esc(NAME[k])}"`
        + ` onclick="event.stopPropagation();wkVpScTap('${k}','${esc(id)}',this)">${ic}</button>`;
    }).join('');
  };
  window.wkVpScTap = function (k, id, el) { tap(k, id, el); refreshAll(); };
  function renderSc(id) {
    const box = id && document.getElementById('vp-sc-' + id);
    if (box) box.innerHTML = window.wkVpScHTML(id);
  }

  // ── 引き出し ──
  let D = null;   // { id, el, anchor, edit, onOut, onKey }
  // ── タグ・情報（v53.138・オーナー決定 mock-vp-drawer-edit.html）──
  // 動画パネルの下の欄（チャンネル・プレイリスト・タグ・Notes に追加・アーカイブ・タグリセット＝#vp-info-ID）を、
  // 作り直さずにそのまま引き出しの中へ移して見せる（同じ id の部品を2つ作ると、押した操作が見えない方に効くため）。
  // 「← 戻る」・閉じる・パネルの作り直しで元の場所へ戻す。上にタイトルと「✎ 編集」（今までのタイトル編集と同じ）。
  function showInfo() {
    if (!D) return;
    const node = document.getElementById('vp-info-' + D.id); if (!node) return;
    if (!D.info) { const ph = document.createComment('vp-info'); node.before(ph); D.info = { node, ph }; }
    const v = (window.videos || []).find(x => x.id === D.id) || {};
    const box = D.el.querySelector('[data-info]');
    box.innerHTML = `<div class="vpd-gh">タイトル</div><div class="vpd-ttlrow"><span class="vpd-ttltx">${esc(v.title || '')}</span>`
      + `<button type="button" class="vp-pl-btn" data-ttl-ed>✎ 編集</button></div><div data-slot></div>`;
    box.querySelector('[data-slot]').appendChild(node);
    box.querySelector('[data-ttl-ed]').onclick = ev => { ev.stopPropagation(); const id = D.id; closeDrawer(); kit()?.run('ttl', id); };
    D.el.classList.add('info');
    D.el.querySelector('[data-ttl]').textContent = 'タグ・情報';
    D.el.scrollTop = 0;
    place();
  }
  function hideInfo() {
    if (!D || !D.info) return;
    const { node, ph } = D.info;
    if (ph.isConnected) ph.replaceWith(node); else node.remove();   // パネルが作り直されていたら古い方は捨てる
    D.info = null;
    D.el.classList.remove('info');
    D.el.querySelector('[data-info]').innerHTML = '';
    D.el.querySelector('[data-ttl]').textContent = '⚙ プレイヤー';
  }
  function closeDrawer() {
    if (!D) return;
    hideInfo();
    D.el.remove();
    document.removeEventListener('pointerdown', D.onOut, true);
    document.removeEventListener('click', D.onOut, true);
    document.removeEventListener('keydown', D.onKey, true);
    if (window.wkSubMenuSync) window.wkSubMenuSync = null;
    document.getElementById('vp-more-btn')?.classList.remove('on');
    D = null;
  }
  window.wkVpDrawerClose = closeDrawer;
  window.wkVpDrawerToggle = function (id, anchor) {
    if (D && !D.el.isConnected) closeDrawer();   // ほかの所で消された（開いていない）
    if (D) { const same = D.id === id; closeDrawer(); if (same) return; }
    if (!kit() || !id) return;
    window.wkAiRowsForget?.(id);   // 開くたびに字幕の有無を確かめ直す（今までの AI のメニューと同じ）
    const el = document.createElement('div');
    el.id = 'vp-more-menu';          // 以前の ⚙ メニューと同じ id（検査・ほかの所が探す）
    el.className = 'vp-drawer';
    el.innerHTML = `<div class="vpd-h"><button type="button" class="vpd-back" data-back>← 戻る</button><b data-ttl>⚙ プレイヤー</b>`
      + `<button type="button" class="vpd-ed" data-ed>📌 ショートカット</button>`
      + `<button type="button" class="vpd-x" data-x>閉じる ✕</button></div>`
      + `<div class="vpd-hint" data-hint></div>`
      + `<div class="vpd-g vpd-subg"><div class="vpd-subbox"></div></div>`
      + `<div data-groups></div><div data-info></div>`;
    document.body.appendChild(el);
    D = { id, el, anchor, edit: false };
    el.addEventListener('click', e => e.stopPropagation());
    el.querySelector('[data-x]').onclick = () => closeDrawer();
    el.querySelector('[data-back]').onclick = () => { hideInfo(); drawGroups(); };
    el.querySelector('[data-ed]').onclick = () => { D.edit = !D.edit; drawGroups(); };
    kit().subBlock(el.querySelector('.vpd-subbox'), closeDrawer);
    drawGroups();
    place();
    anchor?.classList?.add('on');
    D.onOut = ev => { if (D && !D.el.contains(ev.target) && !ev.target.closest?.('#vp-more-btn') && !(D.anchor && D.anchor.contains?.(ev.target))) closeDrawer(); };
    D.onKey = ev => { if (ev.key === 'Escape' && D) { ev.stopPropagation(); closeDrawer(); } };
    setTimeout(() => {
      if (!D) return;
      document.addEventListener('pointerdown', D.onOut, true);
      document.addEventListener('click', D.onOut, true);
      document.addEventListener('keydown', D.onKey, true);
    }, 0);
  };
  window.wkVpDrawerRefresh = function () { if (D) drawGroups(); };
  // まとめて編集の AI のタイル（js/bulk.js）が同じアイコン・名前の折り方を使う（v53.311）
  window.wkVpdIcon = k => IC[k] || '';
  window.wkVpdName = t => nmWrap(t);

  function drawGroups() {
    if (!D) return;
    const { id, el, edit } = D;
    aiCache = null;
    const pins = wkVpSc.list();
    el.classList.toggle('edit', edit);
    const ed = el.querySelector('[data-ed]');
    ed.classList.toggle('on', edit);
    ed.textContent = edit ? '✓ 選び終わる' : '📌 ショートカット';
    el.querySelector('[data-hint]').innerHTML = edit
      ? `⚙ の横に出すショートカットを${MAX}つまで選べます（いま ${pins.length}/${MAX}）。押すと入れる／外す。<br>アカウント全体で同じものが出ます。` : '';
    const K = kit();
    let html = '';
    for (const [g, gname, keys] of GROUPS) {
      const ks = keys.filter(k => applies(k, id));
      if (!ks.length) continue;
      html += `<div class="vpd-g vpd-g-${g}"><div class="vpd-gh">${gname}</div><div class="vpd-tiles">`;
      for (const k of ks) {
        const s = stateOf(k, id);
        const pinned = pins.includes(k);
        const sub = s.busy && s.start ? `<span class="vpd-st"><span class="vp-ai-mel" data-start="${s.start}">${fmt(Date.now() - s.start)}</span></span>`
          : s.st ? `<span class="vpd-st">${esc(s.st)}</span>` : '';
        const ic = s.busy ? '<span class="vp-flow-spin"></span>' : IC[k];
        html += `<button type="button" class="vpd-tile${s.on ? ' on' : ''}${s.off ? ' off' : ''}${pinned ? ' pinned' : ''}" data-k="${k}"`
          + ` title="${esc(s.off && s.why ? s.why : NAME[k])}"><span class="vpd-pn">📌</span><span class="vpd-ic">${ic}</span><span class="vpd-nm">${nmWrap(NAME[k])}</span>${sub}</button>`;
      }
      html += '</div>';
      if (g === 'play') {
        const rates = K.rates();
        if (rates.length) {
          const r0 = K.rate();
          html += `<div class="vpd-speed">${rates.map(r => `<button type="button" class="vp-rate-chip${Math.abs(r - r0) < 0.001 ? ' on' : ''}" data-rate="${r}">${esc(K.rateLabel(r))}</button>`).join('')}</div>`;
        }
        html += window.wkHeadHideRowHTML?.() || '';   // 上の操作の段の隠し方（縦向きだけ・v53.334・js/vp-head-hide.js）
      }
      if (g === 'ai') {
        // 押せない理由・注意（字幕がすでにある・先に字幕生成が必要 等）は今までの AI のメニューと同じ文で出す
        const notes = ks.map(k => ({ k, r: aiRow(k, id) })).filter(x => x.r && x.r.st);
        if (notes.length) html += `<div class="vpd-notes">${notes.map(x => `<div class="${x.r.cls === 'warn' ? 'warn' : ''}"><b>${NAME[x.k]}</b>: ${esc(x.r.st)}</div>`).join('')}</div>`;
      }
      html += '</div>';
    }
    const box = el.querySelector('[data-groups]');
    box.innerHTML = html;
    box.querySelectorAll('[data-k]').forEach(b => b.onclick = ev => {
      ev.stopPropagation();
      const k = b.dataset.k;
      if (D.edit) { togglePin(k); return; }
      const keep = tap(k, id, (D && D.anchor && D.anchor.isConnected) ? D.anchor : b);   // 窓は ⚙ のそばに出す（タイルは引き出しと一緒に消える）
      if (!keep) closeDrawer();
      refreshAll();
    });
    box.querySelectorAll('[data-rate]').forEach(b => b.onclick = ev => { ev.stopPropagation(); K.setRate(Number(b.dataset.rate)); drawGroups(); });
    box.querySelectorAll('[data-hh]').forEach(b => b.onclick = ev => { ev.stopPropagation(); window.wkHeadHide?.set(b.dataset.hh); drawGroups(); });
    place();   // 中身が変わったら（AI の注意・ショートカットの説明が出た等）位置と高さを測り直す
  }
  function togglePin(k) {
    const pins = wkVpSc.list();
    const i = pins.indexOf(k);
    if (i >= 0) pins.splice(i, 1);
    else if (pins.length >= MAX) { window.toast?.(`ショートカットは${MAX}つまでです。先にどれかを外してください`); return; }
    else pins.push(k);
    wkVpSc.set(pins);
  }
  function place() {
    if (!D) return;
    const el = D.el, a = D.anchor;
    const k = window.wkZoomK?.() || 1;   // 表示の大きさ（body.style.zoom）で割り戻す（v53.034 と同じ）
    const vw = window.innerWidth / k, vh = window.innerHeight / k, m = 8;
    const w = Math.min(420, vw - m * 2);
    el.style.width = w + 'px';
    el.style.maxHeight = 'none';
    const full = el.scrollHeight;                      // 中身の本当の高さ
    const r0 = a?.isConnected ? a.getBoundingClientRect() : null;
    const r = r0 && { top: r0.top / k, bottom: r0.bottom / k, left: r0.left / k, right: r0.right / k };
    // ⚙ の下に出す。下に入りきらなければ、下の端が画面の中に来るまで上へずらす（v53.119。
    // 前は上限を画面全体の高さにして ⚙ の下に置いたので、スマホで下の端が画面の外に出てスクロールもできなかった）
    const mt = m + (window.wkTopInset?.() || 0) / k;   // 上の端の作成中の1行（v53.323）の下から
    let top = r ? r.bottom + 6 : mt;
    if (top + full > vh - m) top = Math.max(mt, vh - m - full);
    el.style.top = top + 'px';
    el.style.maxHeight = Math.floor(vh - m - top) + 'px';   // 入りきらない分は中でスクロール
    let left = r ? r.right - w : (vw - w) / 2;
    left = Math.max(m, Math.min(left, vw - w - m));
    el.style.left = left + 'px';
  }

  // ── 設定の画面（Settings ＞ 再生設定 ＞ プレイヤーのショートカット） ──
  function renderSettings() {
    const box = document.getElementById('vp-sc-settings');
    if (!box) return;
    const pins = wkVpSc.list();
    box.innerHTML = `<div class="vpd-set-n">いま ${pins.length}/${MAX}</div>` + GROUPS.map(([g, gname, keys]) =>
      `<div class="vpd-set-g vpd-g-${g}"><div class="vpd-gh">${gname}</div><div class="vpd-set-row">`
      + keys.map(k => `<button type="button" class="vpd-set-chip${pins.includes(k) ? ' on' : ''}" data-k="${k}"><span class="vpd-ic">${IC[k]}</span>${NAME[k]}</button>`).join('')
      + '</div></div>').join('');
    box.querySelectorAll('[data-k]').forEach(b => b.onclick = () => togglePin(b.dataset.k));
  }
  window.wkVpScSettingsRender = renderSettings;

  function refreshAll() {
    const id = window.openVPanelId;
    if (id) renderSc(id);
    if (D) drawGroups();
    renderSettings();
  }
  window.wkVpScRender = refreshAll;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderSettings);
  else renderSettings();
})();
