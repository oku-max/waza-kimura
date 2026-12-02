// mindmap.js — ノートの「マインドマップ」ブロックの全画面エディタ（v53.091〜・オーナー決定 mock-mindmap.html）
//
// 入口: window.mmOpenEditor(mapData, onSave)。flowchart.js の fcOpenEditor が mapData.mode==='mind' のときだけ呼ぶ。
//
// データの形は今のマップ（flowchart.js）と同じ: { name, nodes, edges, abState, mode:'mind', layout? }
//   nodes: [{ id:'nN', x, y, name, collapsed?, content?, comment?, w?, fx?, fy? }]
//     content は今のマップと同じ（{type:'video',...} / {type:'image',src} / {type:'text',text}）
//     comment … ノードの 📝 メモ（今のマップと同じ欄）。w … ノードの幅。fx, fy … 自由配置の位置
//   edges: [{ id:'eN', from, to, label:'' }]  親 → 子。木の形は edges から組み立てる（子の順番＝edges の並び）
//          [{ id, from, to, label, rel:true }] … 関係線（木とは別の点線。木の形には使わない）
//   layout … 'right' / 'both' / 'free'（ノートのブロックに保存。notes.js が受け取る）
//   x, y は画面に並べた位置を書いておく（前の版のアプリで開いたときも同じ形に見えるように）
// 守ること:
//   - 受け取った nodes / edges のうち、木に入らないもの（親が2つある線・見つからない端の線など）も消さずにそのまま返す。
//   - abState・知らない欄は触らずに返す。
//   - 動画は「付ける」だけ。動画のデータ（v.*）には書かない（ブックマーク・動画のメモの編集は既存のマップの部品どおりライブラリに書く）。
(function(){
  'use strict';
  const HG = 46, VG = 12, ROOT_GAP = 60;
  let _nodes = [], _edges = [], _abState = {}, _name = '', _onSave = null;
  let _sel = null, _editing = null, _newIds = new Set();
  let _fresh = new Set(); // 自由配置で、置いたばかりのノード（重ならない所までずらす。画面の中だけ）
  let _layout = 'right';
  let _tableOn = false;         // 表で見る（v53.101・画面の中だけ）
  let _bg = '';                 // マップの背景色（ブロックの mapBg・v53.100）
  let _past = [], _future = [];
  let _panX = 0, _panY = 0, _zoom = 1;
  let _els = {}, _pos = {}, _sz = {};
  let _saveTimer = null, _dirty = false, _wired = false;
  let _nc = 0, _ec = 0;
  let _linking = null;          // 関係線を引いている途中（元のノードの id）
  let _inDock = false;          // 最後に押したのが再生の段の中か（段の操作中のキーでノードを消さない）
  let _dockId = null;           // 再生の段（v53.096・オーナー決定 mock-mm-video.html の C）で再生しているノードの id
  let _tree = null;             // { kids:{id:[ids]}, parent:{id:id}, roots:[ids] }
  // ノードの大きさが変わったら並べ直す（動画を ▶ でその場に開いた・閉じた・メモを開いた等）
  let _roRaf = 0;
  const _ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (_roRaf) return; _roRaf = requestAnimationFrame(() => { _roRaf = 0; if (isOpen()) doLayout(); });
  }) : null;

  const $ = id => document.getElementById('mm-' + id);
  const K = () => (window.wkZoomK ? window.wkZoomK() : 1);
  const esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  // 動画の一覧から見るだけの動画（v53.167・オーナー「リストは見えたまま、マップ上に再生画面が立ち上がってサクサクプレビュー」）。
  // マップのノードではない（_nodes に入れない・保存しない）。再生の段はこの id でも開けるよう、node() だけがこれを返す
  const PV = '__mm_preview'; let _pv = null, _pvKey = null;
  const node = id => id === PV ? _pv : _nodes.find(n => n.id === id);
  const isOpen = () => $('overlay')?.classList.contains('open');
  const isFree = () => _layout === 'free';
  function toast(t){ (window.toast || window.showToast)?.(t); }

  // ── 木 ────────────────────────────────────────────────────
  function buildTree(){
    const ids = new Set(_nodes.map(n => n.id));
    const kids = {}, parent = {};
    _nodes.forEach(n => { kids[n.id] = []; });
    _edges.forEach(e => {
      if (e.rel) return; // 関係線は木に使わない
      if (!ids.has(e.from) || !ids.has(e.to) || e.from === e.to) return;
      if (parent[e.to] != null) return; // 親が2つある線は木に使わない（データには残す）
      for (let p = e.from; p != null; p = parent[p]) if (p === e.to) return; // 輪にならないか
      parent[e.to] = e.from; kids[e.from].push(e.to);
    });
    const roots = _nodes.filter(n => parent[n.id] == null).map(n => n.id);
    _tree = { kids, parent, roots };
  }
  const kidsOf = id => _tree.kids[id] || [];
  const parentOf = id => _tree.parent[id];
  function isDesc(a, b){ for (let p = parentOf(a); p != null; p = parentOf(p)) if (p === b) return true; return false; }
  function descCount(id){ return kidsOf(id).reduce((a, c) => a + 1 + descCount(c), 0); }
  function treeEdge(from, to){ return _edges.find(e => !e.rel && e.from === from && e.to === to); }

  // ── 保存 ──────────────────────────────────────────────────
  function _out(){
    return {
      name: _name,
      nodes: JSON.parse(JSON.stringify(_nodes)).map(n => { delete n._memoOpen; return n; }), // 画面の中だけの印は保存しない
      edges: JSON.parse(JSON.stringify(_edges)),
      abState: (() => { const a = JSON.parse(JSON.stringify(_abState)); delete a[PV]; return a; })(), // 見るだけの動画は保存しない
      layout: _layout,
      mapBg: _bg,
    };
  }
  function changed(){ _dirty = true; clearTimeout(_saveTimer); _saveTimer = setTimeout(save, 2000); }
  function save(){ clearTimeout(_saveTimer); _saveTimer = null; if (!_dirty || !_onSave) return; _dirty = false; _writePositions(); _onSave(_out()); }
  // 前の版のアプリ（自由配置のマップ）で開いても同じ形に見えるよう、画面に並べた位置を x, y に書く
  function _writePositions(){ _nodes.forEach(n => { const p = _pos[n.id]; if (p){ n.x = Math.round(p.x); n.y = Math.round(p.y); } }); }

  // ── 元に戻す ──────────────────────────────────────────────
  const snapState = () => JSON.stringify({ n: _nodes, e: _edges, s: _sel, bg: _bg, ly: _layout });
  function snap(){ _past.push(snapState()); if (_past.length > 200) _past.shift(); _future = []; syncUndo(); }
  function restore(s){ const o = JSON.parse(s); _nodes = o.n; _edges = o.e; _sel = o.s; _bg = o.bg || ''; _applyBg(); if (o.ly && o.ly !== _layout){ _layout = o.ly; _syncLayoutBtns(); } }
  function undo(){ if (!_past.length) return; endEdit(true); _future.push(snapState()); restore(_past.pop()); changed(); render(); syncUndo(); }
  function redo(){ if (!_future.length) return; endEdit(true); _past.push(snapState()); restore(_future.pop()); changed(); render(); syncUndo(); }
  function syncUndo(){ const u = $('undo'), r = $('redo'); if (u) u.disabled = !_past.length; if (r) r.disabled = !_future.length; }

  // ── 開く・閉じる ──────────────────────────────────────────
  window.mmOpenEditor = function(mapData, onSave){
    _ensureOverlay();
    _onSave = onSave;
    _name = mapData.name || 'マインドマップ';
    _nodes = (mapData.nodes || []).map(n => ({ ...n }));
    _edges = (mapData.edges || []).map(e => ({ ...e }));
    _abState = JSON.parse(JSON.stringify(mapData.abState || {}));
    _layout = ['right', 'both', 'free'].includes(mapData.layout) ? mapData.layout : 'right';
    _bg = typeof mapData.mapBg === 'string' ? mapData.mapBg : ''; _applyBg();
    $('set').classList.remove('open');
    _tableOn = false; _syncTableBtn();
    _nc = Math.max(0, ..._nodes.map(n => parseInt(String(n.id).replace(/^n/, '')) || 0));
    _ec = Math.max(0, ..._edges.map(e => parseInt(String(e.id).replace(/^e/, '')) || 0));
    _past = []; _future = []; _dirty = false; _newIds = new Set(); _fresh = new Set(); _editing = null; _linking = null;
    _dockId = null; $('dock-body').innerHTML = ''; $('overlay').classList.remove('mm-docked');
    $('shelf-btn').style.display = _shelfOn() ? '' : 'none'; if (!_shelfOn()) _shClose(true); else if (_sh.open) _shRender();
    let fresh = false;
    if (!_nodes.length){ _nodes.push({ id: 'n' + (++_nc), x: 0, y: 0, name: '中心のテーマ' }); fresh = true; }
    buildTree();
    _sel = _tree.roots[0];
    Object.values(_els).forEach(el => { _ro?.unobserve(el); el.remove(); }); _els = {};
    $('title').textContent = _name;
    _syncLayoutBtns();
    $('overlay').classList.add('open');
    syncUndo();
    render();
    requestAnimationFrame(() => { fit(); if (fresh) startEdit(_sel); });
  };
  function close(){
    endEdit();
    _endLink();
    _blurBody();
    _closeDock(true); _shClose(true);
    window._fcVidKit?.unbind();   // 再生を止め、待っているループ・ブックマークの変更をこちらへ知らせてから外す
    save();
    $('overlay').classList.remove('open');
    $('sheet').classList.remove('open');
    _menuClose();
    window._notesFcVideoCallback = null;
  }

  // ── 画面 ──────────────────────────────────────────────────
  function _ensureOverlay(){
    if (document.getElementById('mm-overlay')) return;
    const o = document.createElement('div');
    o.id = 'mm-overlay';
    o.innerHTML = `
<div id="mm-top">
  <button id="mm-back">←<span class="mm-cl"> 戻る</span></button>
  <span id="mm-title" contenteditable="true" spellcheck="false" data-user-text></span>
  <button id="mm-ly-btn" class="mm-c-only" title="並べ方">右へ ▾</button>
  <span class="mm-seg mm-c-hide"><button id="mm-ly-right" title="右へ広げる">右へ</button><button id="mm-ly-both" title="左右へ広げる">左右へ</button><button id="mm-ly-free" title="ノードを好きな位置に置く">自由配置</button></span>
  <span class="mm-sp"></span>
  <button id="mm-undo" title="元に戻す（⌘/Ctrl+Z）">↶</button>
  <button id="mm-redo" title="やり直す（⌘/Ctrl+Shift+Z）">↷</button>
  <span class="mm-zoom"><button id="mm-zout" title="縮小">−</button><span id="mm-zlbl">100%</span><button id="mm-zin" title="拡大">＋</button></span>
  <button id="mm-fit" class="mm-c-hide">全体を表示</button>
  <button id="mm-tbl-btn" class="mm-c-hide" title="ノードを1行ずつの表で見る">☰ 表で見る</button>
  <button id="mm-set-btn" class="mm-c-hide" title="ノードとマップの見た目・操作">⚙ 設定</button>
  <button id="mm-shelf-btn" title="動画を取り込む（一覧から選んでドラッグでマップへ）" style="display:none">🎬<span class="mm-shb-l"> 動画の取込み</span></button>
  <button id="mm-more" class="mm-c-only" title="ほかの操作">⋯</button>
</div>
<div id="mm-set"></div>
<div id="mm-table"></div>
<div id="mm-wrap"><div id="mm-world"><svg id="mm-tlines" class="mm-lines"><g id="mm-tree-g"></g></svg><div id="mm-grids"></div><svg id="mm-edges" class="mm-lines"><g id="mm-rel-paths"></g></svg><div id="mm-rels"></div></div></div>
<div id="mm-banner"><span>つなぐ先のノードを押してください</span><button id="mm-banner-x">やめる</button></div>
<div id="mm-hint"><span class="mm-pc"><b>Tab</b> 子を作る　<b>Enter</b> 兄弟を作る　<b>Shift+Enter</b> 改行　<b>Esc</b> 入力を終える　<b>矢印</b> 移動　<b>Space</b> 名前を直す　<b>Delete</b> 枝ごと消す</span><span class="mm-touch">押して選ぶ → もう一度押すと名前を直す</span>　<span id="mm-hint-drag"></span></div>
<div id="mm-bar">
  <button id="mm-k-child">＋ 子</button>
  <button id="mm-k-sib">＋ 兄弟</button>
  <button id="mm-k-edit" title="名前を直す">✎<span class="mm-cl"> 名前</span></button>
  <button id="mm-k-att" title="付ける">📎<span class="mm-cl"> 付ける</span></button>
  <button id="mm-k-link" title="つなぐ">↗<span class="mm-cl"> つなぐ</span></button>
  <button id="mm-k-del" title="削除"><span class="mm-c-only">🗑</span><span class="mm-cl">削除</span></button>
</div>
<div id="mm-sheet">
  <div class="mm-sh-hd"><b id="mm-sh-title" data-user-text></b><button id="mm-sh-close">閉じる</button></div>
  <div id="mm-sh-body"></div>
  <button id="mm-sh-remove">このノードから外す</button>
</div>
<div id="mm-menu"></div>
<div id="mm-shelf"></div>
<div id="mm-dock"><div class="mm-dock-grip" title="ドラッグで大きさを変える"></div><div class="mm-dock-hd"><span id="mm-dock-ttl" data-user-text></span><button id="mm-dock-vp" title="動画パネルで開く">⛶<span> 動画パネルで開く</span></button><button id="mm-dock-menu" class="node-menu-btn" title="メニュー">⋮</button><button id="mm-dock-x" title="閉じる">✕</button></div><div id="mm-dock-body"></div></div>`;
    document.body.appendChild(o);
    _wire();
  }

  function _wire(){
    if (_wired) return; _wired = true;
    $('back').onclick = close;
    const tt = $('title');
    tt.addEventListener('blur', () => { const v = tt.textContent.trim() || 'マインドマップ'; if (v !== _name){ _name = v; changed(); } tt.textContent = _name; });
    tt.addEventListener('keydown', e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter'){ e.preventDefault(); tt.blur(); } e.stopPropagation(); });
    $('ly-right').onclick = () => setLayout('right');
    $('ly-both').onclick = () => setLayout('both');
    $('ly-free').onclick = () => setLayout('free');
    // スマホ（v53.167・オーナー決定 mock-mm-landscape.html の A）: 並べ方は1つのボタン、全体を表示・表で見る・設定は ⋯ の中。押したら今までのボタンと同じ
    $('ly-btn').onclick = e => _menu(e.currentTarget, [['right', '右へ'], ['both', '左右へ'], ['free', '自由配置']].map(([k, l]) => ({ label: (k === _layout ? '✓ ' : '') + l, fn: () => setLayout(k) })));
    $('more').onclick = e => _menu(e.currentTarget, [{ label: '全体を表示', fn: () => $('fit').click() }, { label: (_tableOn ? '✓ ' : '') + '☰ 表で見る', fn: () => $('tbl-btn').click() }, { label: '⚙ 設定', fn: () => $('set-btn').click() }]);
    $('undo').onclick = undo; $('redo').onclick = redo; $('fit').onclick = fit;
    $('zin').onclick = () => _zoomBy(1.25); $('zout').onclick = () => _zoomBy(1 / 1.25);
    $('banner-x').onclick = _endLink;
    $('set-btn').onclick = () => { const s = $('set'); s.classList.toggle('open'); $('set-btn').classList.toggle('on', s.classList.contains('open')); _setSync(); };
    _wireSet();
    $('tbl-btn').onclick = () => { if (_editing) endEdit(); _tableOn = !_tableOn; _syncTableBtn(); render(); if (!_tableOn) requestAnimationFrame(() => _sel && ensureVisible(_sel)); };
    _wireTable();
    _wireGrids();
    $('dock-x').onclick = _closeDock;
    _wireDockGrip(); _wireDlist(); _shWire();
    $('dock-body').addEventListener('loadedmetadata', () => _fitDockVideo(), true); // 動画の縦横比が分かったら測り直す（メディアの出来事は伝わらないので捕まえる側で）
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (_dockId) _fitDockVideo(); }).observe($('dock'));
    // 段の中の ⋮ は、この画面のメニュー（動画パネルで開く・変える・外す）
    $('dock').addEventListener('click', e => { const b = e.target.closest('.node-menu-btn'); if (!b || !_dockId) return; e.stopPropagation(); e.preventDefault(); _vidMenu(_dockId, b); }, true);
    const bar = (id, fn) => { const b = $(id); b.addEventListener('pointerdown', e => e.preventDefault());
      b.addEventListener('click', () => { _blurBody(); const k = _editing ? endEdit() : _sel; const t = (k && node(k)) ? k : (node(_sel) ? _sel : null); if (t) fn(t, b); }); };
    bar('k-child', addChild); bar('k-sib', addSibling); bar('k-edit', startEdit); bar('k-del', removeNode);
    bar('k-att', _attachMenu); bar('k-link', _startLink);
    $('sh-close').onclick = () => $('sheet').classList.remove('open');
    $('sh-remove').onclick = () => { const id = $('sheet').dataset.id; const n = node(id); if (!n) return; snap(); delete n.content; changed(); $('sheet').classList.remove('open'); render(); };
    document.addEventListener('pointerdown', ev => { if (!ev.target.closest('#mm-menu')) _menuClose(); _inDock = !!ev.target.closest?.('#mm-dock'); }, true);

    const wrap = $('wrap');
    wrap.addEventListener('pointerdown', e => {
      if (e.target.closest('.mm-node,.mm-rel-lbl,.mm-grid input,.mm-grid button,.mm-gc.empty,.mm-grh')) return;
      if (_editing) endEdit();
      _blurBody();
      const k = K(); const sx = e.clientX / k - _panX, sy = e.clientY / k - _panY;
      wrap.classList.add('panning');
      const mv = ev => { _panX = ev.clientX / k - sx; _panY = ev.clientY / k - sy; applyView(); };
      const up = () => { wrap.classList.remove('panning'); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    wrap.addEventListener('wheel', e => {
      if (e.target.closest('.mm-vid-slot .bm-list')) return;
      e.preventDefault(); const k = K();
      if (e.ctrlKey || e.metaKey) _zoomAt(_zoom * Math.exp(-e.deltaY * .01), e.clientX / k, e.clientY / k);
      else { _panX -= e.deltaX / k; _panY -= e.deltaY / k; applyView(); }
    }, { passive: false });
    let pinch = null;
    wrap.addEventListener('touchstart', e => { if (e.touches.length === 2){ const k = K(); const [a, b] = e.touches;
      pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: _zoom, cx: (a.clientX + b.clientX) / 2 / k, cy: (a.clientY + b.clientY) / 2 / k, px: _panX, py: _panY }; } }, { passive: true });
    wrap.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2){ const [a, b] = e.touches;
      const z = Math.max(.3, Math.min(2, pinch.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch.d));
      _zoom = z; _panX = pinch.cx - (pinch.cx - pinch.px) * z / pinch.z; _panY = pinch.cy - (pinch.cy - pinch.py) * z / pinch.z; applyView(); } }, { passive: true });
    wrap.addEventListener('touchend', () => { pinch = null; });

    document.addEventListener('keydown', _onKey);
    // 入力中・作成中の再読み込みでも、最後の変更を送る
    addEventListener('pagehide', () => { if (isOpen()){ endEdit(true); _blurBody(); save(); } });
  }

  function _syncLayoutBtns(){
    ['right', 'both', 'free'].forEach(l => $('ly-' + l).classList.toggle('on', l === _layout));
    $('ly-btn').textContent = ({ right: '右へ', both: '左右へ', free: '自由配置' })[_layout] + ' ▾';
    $('hint-drag').textContent = 'ドラッグで好きな位置へ（ほかのノードの上に落とすと、その下へ付け替え）・「右へ」「左右へ」で並べ直す';
    $('overlay').classList.toggle('mm-free', isFree());
  }
  function setLayout(l){
    if (l === _layout) return;
    snap(); // 並べ方の切り替えも ↶ で戻せる（ドラッグで自由配置になったのを戻すため）
    // 自由配置に入るときは、いま見えている位置をそのまま置き場所にする（まだ置き場所の無いノードだけ）
    if (l === 'free') _nodes.forEach(n => { const p = _pos[n.id]; if (p && n.fx == null){ n.fx = Math.round(p.x); n.fy = Math.round(p.y); } });
    _layout = l; _syncLayoutBtns(); changed(); doLayout(); setTimeout(fit, 220);
  }

  // ── 描画 ──────────────────────────────────────────────────
  function visible(){
    const out = [], seen = new Set();
    const walk = id => { if (seen.has(id)) return; seen.add(id); out.push(id); const n = node(id); if (!n?.collapsed) kidsOf(id).forEach(walk); };
    _tree.roots.forEach(walk);
    return out;
  }
  function _bodyHTML(n){
    const c = n.content; let h = '';
    if (c?.type === 'image' && c.src) h += `<img class="mm-img" src="${esc(c.src)}" alt="" draggable="false" title="押すと大きく表示">`;
    if (c?.type === 'text') h += `<div class="mm-text" data-user-text data-ph="テキストを入力…">${esc(c.text || '')}</div>`;
    const isVid = c?.type === 'video' && c.videoId && window._fcVidKit;
    if (!isVid && (n.comment || n._memoOpen)) h += `<div class="mm-memo"><span class="mm-memo-ico">📝</span><div class="mm-memo-txt" data-user-text data-ph="メモを追加…">${esc(n.comment || '')}</div></div>`;
    return h;
  }
  function render(){
    buildTree();
    if (_sel && !node(_sel)) _sel = _tree.roots[0];
    const world = $('world');
    const vis = new Set(visible());
    const kit = window._fcVidKit;
    if (kit) kit.bind(_nodes, _abState, changed, id => id === PV ? _pv : null); // 動画の部品（flowchart.js）にいまの配列を渡す。ループ・ブックマークの変更はこちらの保存に乗る
    Object.keys(_els).forEach(id => { if (!vis.has(id)){ kit?.drop(id); _ro?.unobserve(_els[id]); _els[id].remove(); delete _els[id]; } });
    vis.forEach(id => {
      let el = _els[id];
      if (!el){ el = document.createElement('div'); el.className = 'mm-node mm-notrans'; el.dataset.id = id;
        el.innerHTML = '<div class="mm-main"></div><div class="mm-body"></div><div class="mm-vid-slot"></div><div class="mm-rs" title="ドラッグで幅を変える"></div>';
        world.appendChild(el); _els[id] = el; _wireNode(el); _ro?.observe(el); }
      if (_editing === id) return;
      const n = node(id);
      const c = n.content;
      const isVid = c?.type === 'video' && c.videoId;
      // 動画はノードの中では小さな行（サムネ・タイトル1行・▶）だけ。再生は再生の段（スマホは下・PC は右）で、
      // 中身は既存のマップと同じ部品（ループ・ブックマーク・📝）。ノードの大きさは変えない（v53.096）
      el.querySelector('.mm-vid-slot').innerHTML = (isVid && kit) ? _vrowHTML(n) : '';
      el.classList.toggle('has-vid', !!(isVid && kit));
      el.classList.toggle('playing', _dockId === id);
      const body = el.querySelector('.mm-body');
      if (!body.contains(document.activeElement)) body.innerHTML = _bodyHTML(n); // 本文・メモを打っている間は作り直さない
      const badge = (isVid && !kit) ? '<span class="mm-badge v" data-att="1" title="動画を開く">🎬</span>' : '';
      const kc = kidsOf(id).length;
      el.querySelector('.mm-main').innerHTML = `<span class="mm-lbl" data-user-text>${esc(n.name)}</span>${badge}` +
        (kc ? `<button class="mm-fold${n.collapsed ? ' closed' : ''}" data-fold="1">${n.collapsed ? '+' + descCount(id) : '−'}</button>` : '');
      el.style.width = n.w ? n.w + 'px' : '';
      _styleNode(el, n);
      el.classList.toggle('mm-w', !!n.w);
      el.classList.toggle('root', _tree.roots[0] === id);
    });
    Object.keys(_els).forEach(id => _els[id].classList.toggle('sel', id === _sel));
    _setSync();
    if (_tableOn) _renderTable();
    // 再生中のノードが消えた・動画を外した・ほかの動画に変えたら段を閉じる
    if (_dockId){ const dn = node(_dockId); if (!dn || dn.content?.type !== 'video' || String(dn.content.videoId) !== $('dock').dataset.vid) _closeDock(true); }
    doLayout();
  }
  // 枝ごとの並べ方（v53.102・mukuri から）: ノードの ly（right 横へ／down 組織図／timeline タイムライン／list ツリー表／matrix マトリックス）。
  // 上へたどって最初の指定がその枝の並べ方（受け継ぐ）。タイムライン・マトリックスの下は、指定が無ければツリー表で垂らす
  const LYS = ['right', 'down', 'timeline', 'list', 'matrix'];
  const lyOf = id => { const v = node(id)?.ly; return LYS.includes(v) ? v : null; };
  const modeOf = id => { for (let c = id; c != null; c = parentOf(c)){ const v = lyOf(c); if (v) return (c !== id && (v === 'timeline' || v === 'matrix')) ? 'list' : v; } return null; };
  const childMode = (c, m) => lyOf(c) || ((m === 'timeline' || m === 'matrix') ? 'list' : m);
  const DV = 34, DH = 16, IND = 26;
  function _kidsShown(id, sz){ const n = node(id); return n?.collapsed ? [] : kidsOf(id).filter(k => sz[k]); }
  // 箱: 枝ぜんぶを左上 (0,0) の箱に並べる。items = [[id, x, y, lk(親からの線の形)]]、nx, ny = 自分の位置
  function _box(id, m, sz, edge){ // edge: 横から入る枝の頭（親の線が左から来るので、自分を左に寄せて子の上を線が横切らないようにする）
    const s = sz[id], ks = _kidsShown(id, sz);
    if (m === 'matrix') return _matrixBox(id, sz);
    if (!ks.length) return { w: s.w, h: s.h, nx: 0, ny: 0, items: [[id, 0, 0, null]], grids: [] };
    const cb = ks.map(k => ({ k, b: _box(k, childMode(k, m), sz) }));
    const items = [], grids = [];
    const put = (b, x0, y0, lk, k) => { b.items.forEach(([i, x, y, l]) => items.push([i, x0 + x, y0 + y, i === k ? lk : l]));
      (b.grids || []).forEach(g => grids.push({ ...g, x: g.x + x0, y: g.y + y0 })); };
    let w, h, nx = 0, ny = 0;
    if (m === 'down'){
      const rowW = cb.reduce((a, c) => a + c.b.w, 0) + DH * (cb.length - 1);
      w = Math.max(s.w, rowW); nx = edge ? 0 : (w - s.w) / 2;
      let x = edge ? 0 : (w - rowW) / 2, y = s.h + DV; h = 0;
      cb.forEach(c => { put(c.b, x, y, 'down', c.k); x += c.b.w + DH; h = Math.max(h, y + c.b.h); });
    } else if (m === 'list'){
      let y = s.h + VG; w = s.w;
      cb.forEach(c => { put(c.b, IND, y, 'list', c.k); y += c.b.h + VG; w = Math.max(w, IND + c.b.w); });
      h = y - VG;
    } else if (m === 'timeline'){
      const C = Math.max(s.h / 2, ...cb.map(c => c.b.ny + sz[c.k].h / 2));
      ny = C - s.h / 2; let x = s.w + HG; h = ny + s.h;
      cb.forEach(c => { const y0 = C - (c.b.ny + sz[c.k].h / 2); put(c.b, x, y0, 'timeline', c.k); x += c.b.w + HG; h = Math.max(h, y0 + c.b.h); });
      w = x - HG;
    } else { // right（箱の中で横へ）
      const colH = cb.reduce((a, c) => a + c.b.h, 0) + VG * (cb.length - 1);
      h = Math.max(s.h, colH); ny = (h - s.h) / 2;
      let y = (h - colH) / 2; w = s.w;
      cb.forEach(c => { put(c.b, s.w + HG, y, 'right', c.k); y += c.b.h + VG; w = Math.max(w, s.w + HG + c.b.w); });
    }
    items.unshift([id, nx, ny, null]);
    return { w, h, nx, ny, items, grids };
  }
  // マトリックス（v53.110・mukuri の mindmap-layout.ts の placeMatrix と同じ作り＝Xmind 方式の格子）:
  // 選んだノードが格子全体（上に題、その下に列の見出し）、子が左端の行の見出し、孫がマス（node.col で列。無ければ1列目）。
  // 同じマスのものは縦に積む。マスのノードの子は、マスの中で横に広がる小さな木。行・マスへの線は出さない
  const M_COL = 90, M_ROW = 44, M_LAB = 32, M_PAD = 10, M_GAP = 8;
  const colOf = c => { const v = node(c)?.col; return Number.isInteger(v) && v >= 0 ? v : 0; };
  function _textW(t){ let w = 0; for (const ch of String(t)) w += ch.charCodeAt(0) < 256 ? 7 : 12; return w + 20; }
  function _matrixBox(id, sz){
    const s = sz[id], n = node(id);
    const rows = _kidsShown(id, sz);
    const base = Array.isArray(n.matrixCols) ? n.matrixCols : [];
    let cols = Math.max(1, base.length);
    const cellsOf = {};
    rows.forEach(r => { cellsOf[r] = _kidsShown(r, sz).map(c => ({ c, j: colOf(c), b: _box(c, lyOf(c) || 'right', sz) }));
      cellsOf[r].forEach(x => { cols = Math.max(cols, x.j + 1); }); });
    const labels = Array.from({ length: cols }, (_, j) => (typeof base[j] === 'string' && base[j]) ? base[j] : `ラベル${j + 1}`);
    const colW = labels.map(l => Math.max(M_COL, _textW(l)));
    const rowH = {};
    rows.forEach(r => { const st = new Array(cols).fill(0), cnt = new Array(cols).fill(0);
      cellsOf[r].forEach(x => { colW[x.j] = Math.max(colW[x.j], x.b.w + M_PAD * 2); st[x.j] += x.b.h + (cnt[x.j] ? M_GAP : 0); cnt[x.j]++; });
      rowH[r] = Math.max(M_ROW, sz[r].h + M_PAD, Math.max(0, ...st) + M_PAD * 2); });
    let col0W = Math.max(M_COL, ...rows.map(r => sz[r].w + M_PAD * 2));
    const titleH = Math.max(s.h + 12, 40);
    const gw0 = col0W + colW.reduce((a, b) => a + b, 0);
    if (s.w + 24 > gw0) col0W += s.w + 24 - gw0;
    const w = col0W + colW.reduce((a, b) => a + b, 0);
    const h = titleH + M_LAB + rows.reduce((a, r) => a + rowH[r], 0);
    const nx = (w - s.w) / 2, ny = (titleH - s.h) / 2;
    const items = [[id, nx, ny, null]], grids = [];
    const colX = []; let ax = col0W; colW.forEach(cw => { colX.push(ax); ax += cw; });
    let cy = titleH + M_LAB;
    rows.forEach(r => { const rh = rowH[r];
      items.push([r, M_PAD, cy + (rh - sz[r].h) / 2, 'none']);
      const byCol = {}; cellsOf[r].forEach(x => (byCol[x.j] = byCol[x.j] || []).push(x));
      Object.keys(byCol).forEach(j => { const list = byCol[j];
        const tot = list.reduce((a, x) => a + x.b.h, 0) + M_GAP * (list.length - 1);
        let yy = cy + (rh - tot) / 2;
        list.forEach(x => { x.b.items.forEach(([i, xx, y, l]) => items.push([i, colX[j] + M_PAD + xx, yy + y, i === x.c ? 'none' : l]));
          (x.b.grids || []).forEach(g => grids.push({ ...g, x: g.x + colX[j] + M_PAD, y: g.y + yy }));
          yy += x.b.h + M_GAP; }); });
      cy += rh; });
    grids.unshift({ id, x: 0, y: 0, w, h, titleH, labelH: M_LAB, col0W, colW, labels,
      rows: rows.map(r => ({ id: r, h: rowH[r], filled: labels.map((_, j) => cellsOf[r].some(x => x.j === j)) })) });
    return { w, h, nx, ny, items, grids };
  }
  // 箱を置く。dir < 0（左側）は左右を反転する
  function _placeBox(pos, b, x0, y0, dir, sz, ownLk){
    const flip = dir < 0 && !(b.grids && b.grids.length); // 格子は左右を反転しない（行の見出しはいつも左）
    b.items.forEach(([i, x, y, lk], idx) => {
      const xx = flip ? x0 + (b.w - x - sz[i].w) : x0 + x;
      pos[i] = { x: xx, y: y0 + y, side: dir < 0 ? -1 : 1, lk: idx === 0 ? ownLk : lk };
    });
    (b.grids || []).forEach(g => _gridAcc.push({ ...g, x: g.x + x0, y: g.y + y0 }));
  }
  let _gridAcc = [], _grids = [];
  function _autoPositions(sz){
    const memo = {};
    // ext: 自分の中心から上 u・下 d にどれだけ広がるか（箱は自分が上にあることが多いので上下で違う）
    const ext = id => { if (memo[id]) return memo[id]; const s = sz[id] || { w: 0, h: 30 };
      const m = modeOf(id);
      if (m && m !== 'right'){ const b = _box(id, m, sz, !_tree.roots.includes(id)); const u = b.ny + s.h / 2; return memo[id] = { u, d: b.h - u, b, m }; }
      const ks = _kidsShown(id, sz);
      let u = s.h / 2, d = s.h / 2;
      if (ks.length){ const es = ks.map(ext); const tot = es.reduce((a, e) => a + e.u + e.d, 0) + VG * (ks.length - 1);
        // 子の並びは自分の中心にそろえる（今までどおり）
        u = Math.max(u, tot / 2); d = Math.max(d, tot / 2); }
      return memo[id] = { u, d }; };
    const pos = {};
    const place = (id, ax, cy, dir, lk) => { const s = sz[id]; const e = ext(id);
      if (e.b){ _placeBox(pos, e.b, dir > 0 ? ax : ax - e.b.w, cy - e.u, dir, sz, lk); return; } // 箱ごと親の横の空いた所へ（箱が親の側へはみ出さない）
      const x = dir > 0 ? ax : ax - s.w; pos[id] = { x, y: cy - s.h / 2, side: dir, lk };
      const ks = _kidsShown(id, sz); if (ks.length) kids(ks, dir > 0 ? x + s.w + HG : x - HG, cy, dir); };
    const kids = (list, ax, cy, dir) => { const es = list.map(ext); const tot = es.reduce((a, e) => a + e.u + e.d, 0) + VG * (list.length - 1); let y = cy - tot / 2;
      list.forEach((k, i) => { place(k, ax, y + es[i].u, dir, null); y += es[i].u + es[i].d + VG; }); };
    let baseY = 0;
    _tree.roots.forEach((rid, ri) => {
      if (!sz[rid]) return;
      const r = sz[rid]; const re = ext(rid);
      if (re.b){ // 中心のテーマから箱の並べ方
        const cy = ri === 0 ? 0 : baseY + re.u;
        _placeBox(pos, re.b, -re.b.nx - r.w / 2, cy - re.u, 1, sz, null); pos[rid].side = 0;
        baseY = cy + re.d + ROOT_GAP; return;
      }
      const ks = _kidsShown(rid, sz);
      let R = ks, L = [];
      if (_layout === 'both' && ri === 0){
        const sub = k => { const e = ext(k); return e.u + e.d; };
        const tot = ks.reduce((a, k) => a + sub(k), 0); let acc = 0; R = []; L = [];
        ks.forEach(k => { if (acc < tot / 2 || !R.length){ R.push(k); acc += sub(k); } else L.push(k); });
      }
      const hOf = list => list.reduce((a, k) => { const e = ext(k); return a + e.u + e.d; }, 0) + VG * Math.max(0, list.length - 1);
      const half = Math.max(r.h, hOf(R), hOf(L)) / 2;
      const cy = ri === 0 ? 0 : baseY + half;
      pos[rid] = { x: -r.w / 2, y: cy - r.h / 2, side: 0 };
      if (R.length) kids(R, r.w / 2 + HG, cy, 1);
      if (L.length) kids(L, -r.w / 2 - HG, cy, -1);
      baseY = cy + half + ROOT_GAP;
    });
    return pos;
  }
  // 自由配置: 置き場所（fx, fy）があればそこ。無いノード（後から作った・前は自動で並んでいた）は親の右・兄弟の下に置いて、その場所を覚える
  function _freePositions(sz){
    const pos = {};
    visible().forEach(id => {
      const n = node(id); if (!sz[id]) return;
      if (n.fx == null || n.fy == null){
        const pid = parentOf(id), p = pid != null ? pos[pid] : null;
        if (p){
          const sibs = kidsOf(pid).filter(k => k !== id && pos[k]);
          const below = sibs.reduce((m, k) => Math.max(m, pos[k].y + sz[k].h), -1e9);
          n.fx = Math.round(p.x + sz[pid].w + HG); n.fy = Math.round(below > -1e9 ? below + VG : p.y);
        } else { n.fx = 0; n.fy = 0; }
        _dirty = true; _fresh.add(id);
      }
      pos[id] = { x: n.fx, y: n.fy, side: 0 };
    });
    // 子が親より左にあれば左側の線
    Object.keys(pos).forEach(id => { const pid = parentOf(id); if (pid == null || !pos[pid]) return;
      pos[id].side = (pos[id].x + sz[id].w / 2) >= pos[pid].x ? 1 : -1; // 左側は子の真ん中が親の左の端より左のときだけ（v53.144・ツリー表で下に字下げした短い名前の子が「左側」になり、線が親の右端から子を突き抜けていた）
      const pm = modeOf(pid); if (pm && pm !== 'right' && pm !== 'matrix') pos[id].lk = pm; }); // 線の形は親の並べ方（自動の並びと同じ）
    // マトリックスの中は自由配置でも格子に並べる（いちばん外側のマトリックスから）
    Object.keys(pos).forEach(id => { if (lyOf(id) !== 'matrix') return;
      for (let p = parentOf(id); p != null; p = parentOf(p)) if (lyOf(p) === 'matrix') return;
      const b = _box(id, 'matrix', sz); const q = pos[id];
      _placeBox(pos, b, q.x - b.nx, q.y - b.ny, 1, sz, q.lk); pos[id].side = q.side; });
    _settleFresh(pos, sz);
    return pos;
  }
  // 置いたばかりのノード（とその枝）が、ほかのノードに重なっていたら、重ならない所まで下へずらす（v53.116・オーナー「新しいノードをつくるときは重ならないように」）。
  // 動かすのは置いたばかりのものだけ（ほかのノードは動かさない）。マトリックスの中は格子が決めるので触らない
  function _settleFresh(pos, sz){
    if (!_fresh.size) return;
    const inMatrix = id => { for (let p = parentOf(id); p != null; p = parentOf(p)) if (lyOf(p) === 'matrix') return true; return false; };
    const roots = [..._fresh].filter(id => pos[id] && !_fresh.has(parentOf(id)) && !inMatrix(id));
    _fresh = new Set();
    const M = 10;
    roots.forEach(rid => {
      const grp = new Set(_subtree(rid).filter(g => pos[g] && sz[g]));
      const box = () => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        grp.forEach(g => { const q = pos[g], z = sz[g]; x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x + z.w); y1 = Math.max(y1, q.y + z.h); });
        return { x0, y0, x1, y1 }; };
      for (let k = 0; k < 400; k++){
        const b = box(); let hit = -1e9;
        Object.keys(pos).forEach(o => { if (grp.has(o) || !sz[o]) return; const q = pos[o], z = sz[o];
          if (q.x < b.x1 + M && q.x + z.w + M > b.x0 && q.y < b.y1 + M && q.y + z.h + M > b.y0) hit = Math.max(hit, q.y + z.h); });
        // マトリックスの格子（見出しの行・空いたマス）も避ける（v53.144・オーナーの画面「重なってるよね？」。ノードの四角だけを見ていたので、格子の上に乗った）
        _gridAcc.forEach(g => { if (grp.has(g.id)) return;
          if (g.x < b.x1 + M && g.x + g.w + M > b.x0 && g.y < b.y1 + M && g.y + g.h + M > b.y0) hit = Math.max(hit, g.y + g.h); });
        if (hit === -1e9) break;
        const dy = hit + VG - b.y0;
        grp.forEach(g => { pos[g].y += dy; const n = node(g); if (n){ n.fx = Math.round(pos[g].x); n.fy = Math.round(pos[g].y); } });
        _dirty = true;
      }
    });
  }
  function doLayout(){
    const sz = {};
    Object.keys(_els).forEach(id => { sz[id] = { w: _els[id].offsetWidth, h: _els[id].offsetHeight }; });
    _sz = sz;
    _gridAcc = [];
    const pos = isFree() ? _freePositions(sz) : _autoPositions(sz);
    _pos = pos; _grids = _gridAcc;
    _drawGrids();
    Object.keys(_els).forEach(id => { const p = pos[id]; if (!p) return; const el = _els[id];
      el.classList.toggle('mm-plain', p.lk === 'none'); el.classList.toggle('mm-mrow', p.lk === 'none' && lyOf(parentOf(id)) === 'matrix');
      el.classList.toggle('mm-mroot', _grids.some(g => g.id === id));
      if (!el.classList.contains('mm-dragging')) el.style.transform = `translate(${p.x}px,${p.y}px)`;
      const f = el.querySelector('.mm-fold'); if (f){ f.classList.toggle('l', p.side < 0); f.classList.toggle('r', p.side >= 0); }
      requestAnimationFrame(() => el.classList.remove('mm-notrans')); });
    _drawLines();
  }
  // 自由配置の木の線（v53.146・オーナー「ノードのつながり変じゃない？世の中のマインドマップアプリとくらべてみ？」）。
  // 自由に置けるマインドマップ（MindNode・Whimsical 等）と同じく、親と子の向かい合っている辺どうしをなめらかにつなぐ。
  // マトリックスは格子の外枠につなぐ（前は題まで線が格子の中に入り込んでいた）。
  // ツリー表・組織図・タイムラインの線の形は、子がその並べ方らしい位置にあるときだけ使う（前は位置に関わらず使い、親の左下の子へ逆向きのかぎ形・格子を貫く幹になっていた）
  function _boxOf(id, q, z){ const g = _grids.find(x => x.id === id); return g ? { x: g.x, y: g.y, w: g.w, h: g.h, my: g.y + Math.min(g.titleH, g.h) / 2 } : { x: q.x, y: q.y, w: z.w, h: z.h, my: q.y + z.h / 2 }; }
  function _freeLine(pid, id, p, ps, c, cs){
    const P = _boxOf(pid, p, ps), R = _boxOf(id, c, cs), lk = c.lk;
    const below = R.y >= P.y + P.h - 1, rightOf = R.x >= P.x + P.w - 1, leftOf = R.x + R.w <= P.x + 1;
    if (lk === 'list' && below){ const a1 = P.x + 12;
      if (R.x >= a1) return `M${a1},${P.y + P.h} L${a1},${R.my} L${R.x},${R.my}`;   // 右に字下げした子: 幹から横へ
      if (R.x + R.w > a1) return `M${a1},${P.y + P.h} L${a1},${R.y}`; }             // 幹の上にかかる子（格子など）: 幹をその上の辺まで
    if (lk === 'timeline' && rightOf) return `M${P.x + P.w},${P.my} L${R.x},${R.my}`;
    if (rightOf || leftOf){ const x1 = rightOf ? P.x + P.w : P.x, x2 = rightOf ? R.x : R.x + R.w, mx = (x1 + x2) / 2; return `M${x1},${P.my} C${mx},${P.my} ${mx},${R.my} ${x2},${R.my}`; }
    const down = R.y + R.h / 2 >= P.y + P.h / 2;
    const a1 = P.x + P.w / 2, b1 = down ? P.y + P.h : P.y, a2 = R.x + R.w / 2, b2 = down ? R.y : R.y + R.h, my = (b1 + b2) / 2;
    return `M${a1},${b1} C${a1},${my} ${a2},${my} ${a2},${b2}`;
  }
  function _drawLines(){
    const pos = _pos, sz = _sz;
    // 木の線は1本ずつ（枝の色・太さは子のノードから上へたどって最初に指定のあるもの＝子孫に受け継がれる。v53.100）
    let d = '';
    Object.keys(pos).forEach(id => { const pid = parentOf(id); if (pid == null || !pos[pid]) return;
      const p = pos[pid], c = pos[id], ps = sz[pid], cs = sz[id], right = c.side > 0;
      if (c.lk === 'none') return; // マトリックスの行・マスへの線は出さない（格子で分かる）
      const x1 = right ? p.x + ps.w : p.x, y1 = p.y + ps.h / 2, x2 = right ? c.x : c.x + cs.w, y2 = c.y + cs.h / 2, mx = (x1 + x2) / 2;
      let pd = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
      if (isFree()) pd = _freeLine(pid, id, p, ps, c, cs);
      else if (c.lk === 'down'){ const a1 = p.x + ps.w / 2, b1 = p.y + ps.h, a2 = c.x + cs.w / 2, b2 = c.y, my = (b1 + b2) / 2; pd = `M${a1},${b1} C${a1},${my} ${a2},${my} ${a2},${b2}`; }
      else if (c.lk === 'list'){ const a1 = right ? p.x + 12 : p.x + ps.w - 12, b1 = p.y + ps.h; pd = `M${a1},${b1} L${a1},${y2} L${x2},${y2}`; }
      else if (c.lk === 'timeline') pd = `M${x1},${y1} L${x2},${y2}`;
      const col = _inh(id, 'bc'), w = _inh(id, 'bw');
      const st = (col ? `stroke:${esc(col)};stroke-opacity:1;` : '') + (w ? `stroke-width:${+w};` : '');
      d += `<path class="mm-tp" data-to="${esc(id)}" data-lk="${c.lk || ''}" d="${pd}"${st ? ` style="${st}"` : ''}/>`; });
    $('tree-g').innerHTML = d;
    // 関係線（点線・文字付き）。両端が見えているものだけ
    let rd = '', lbl = '';
    _edges.forEach(e => {
      if (!e.rel || !pos[e.from] || !pos[e.to]) return;
      const a = pos[e.from], b = pos[e.to], as = sz[e.from], bs = sz[e.to];
      const ax = a.x + as.w / 2, ay = a.y + as.h / 2, bx = b.x + bs.w / 2, by = b.y + bs.h / 2;
      const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
      const cx = mx - dy / len * 40, cy = my + dx / len * 40; // 少し曲げて木の線と見分ける
      // 端はノードの枠の外から（中心から枠までを切る）
      const clip = (x, y, s, tx, ty) => { const ddx = tx - x, ddy = ty - y; const t = Math.min(s.w / 2 / (Math.abs(ddx) || 1e-6), s.h / 2 / (Math.abs(ddy) || 1e-6), 1); return [x + ddx * t, y + ddy * t]; };
      const [sx, sy] = clip(ax, ay, as, cx, cy), [ex, ey] = clip(bx, by, bs, cx, cy);
      rd += `<path class="mm-rel" d="M${sx},${sy} Q${cx},${cy} ${ex},${ey}"/>`;
      const lx = (sx + 2 * cx + ex) / 4, ly = (sy + 2 * cy + ey) / 4;
      lbl += `<div class="mm-rel-lbl${e.label ? '' : ' empty'}" data-eid="${esc(e.id)}" style="left:${lx}px;top:${ly}px" data-user-text>${e.label ? esc(e.label) : '…'}</div>`;
    });
    $('rel-paths').innerHTML = rd;
    $('rels').innerHTML = lbl;
    $('rels').querySelectorAll('.mm-rel-lbl').forEach(el => el.addEventListener('click', ev => { ev.stopPropagation(); _relMenu(el.dataset.eid, el); }));
  }
  function applyView(){
    $('world').style.transform = `translate(${_panX}px,${_panY}px) scale(${_zoom})`;
    const z = $('zlbl'); if (z) z.textContent = Math.round(_zoom * 100) + '%';
  }
  function _zoomAt(z, cx, cy){
    z = Math.max(.3, Math.min(2, z));
    _panX = cx - (cx - _panX) * z / _zoom; _panY = cy - (cy - _panY) * z / _zoom; _zoom = z; applyView();
  }
  function _zoomBy(f){ const { W, top, bot } = _area(); _zoomAt(_zoom * f, W / 2, (top + bot) / 2); }
  function _area(){
    const k = K(); const top = $('top').getBoundingClientRect().bottom / k; const br = $('bar').getBoundingClientRect(); let bot = (br.height ? br.top : innerHeight) / k, W = innerWidth / k; // 浮かぶ列を隠しているとき（スマホで一覧・段が下）は画面の下まで
    // 再生の段・動画の一覧の外が見える所（両方開いているときは、段は一覧の横／縦向きは一覧の上 v53.167）
    if (_sh.open){ const r = $('shelf').getBoundingClientRect(); if (_shelfSide()) W = Math.min(W, r.left / k); else bot = Math.min(bot, r.top / k); }
    if (_dockId){ const r = $('dock').getBoundingClientRect(); if (r.left / k > 1) W = Math.min(W, r.left / k); else bot = Math.min(bot, r.top / k); }
    return { W, top, bot };
  }
  function fit(){
    const ids = Object.keys(_pos); if (!ids.length) return;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    ids.forEach(id => { const p = _pos[id], el = _els[id]; if (!el) return; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + el.offsetWidth); y1 = Math.max(y1, p.y + el.offsetHeight); });
    const { W, top, bot } = _area(); const H = bot - top;
    _zoom = Math.max(.35, Math.min(1.1, Math.min((W - 60) / (x1 - x0 + 60), (H - 60) / (y1 - y0 + 60))));
    _panX = W / 2 - (x0 + x1) / 2 * _zoom; _panY = top + H / 2 - (y0 + y1) / 2 * _zoom; applyView();
  }
  function ensureVisible(id){
    const el = _els[id]; if (!el) return; const k = K();
    const r = el.getBoundingClientRect(); const { W, top, bot } = _area();
    const L = r.left / k, R = r.right / k, T = r.top / k, B = r.bottom / k;
    let dx = 0, dy = 0;
    if (R > W - 12) dx = W - 12 - R; if (L < 12) dx = 12 - L;
    if (B > bot - 8) dy = bot - 8 - B; if (T < top + 8) dy = top + 8 - T;
    if (dx || dy){ _panX += dx; _panY += dy; const w = $('world'); w.style.transition = 'transform .18s'; applyView(); setTimeout(() => { w.style.transition = ''; }, 200); }
  }

  // ── 作る・消す・付け替える ────────────────────────────────
  function select(id){ _sel = id; Object.keys(_els).forEach(k => _els[k].classList.toggle('sel', k === id)); _setSync(); if (_tableOn) _tblSel(); }
  function _newNode(name){ const n = { id: 'n' + (++_nc), x: 0, y: 0, name: name || '' }; _nodes.push(n); return n; }
  function _newEdge(from, to, atIndex, extra){ const e = { id: 'e' + (++_ec), from, to, label: '', ...(extra || {}) }; if (atIndex == null) _edges.push(e); else _edges.splice(atIndex, 0, e); return e; }
  function addChild(pid){
    snap(); const p = node(pid); if (p.collapsed) delete p.collapsed;
    const n = _newNode(''); _newEdge(pid, n.id); _newIds.add(n.id); _sel = n.id; changed(); render(); startEdit(n.id);
  }
  function addSibling(id){
    const pid = parentOf(id); if (pid == null) return addChild(id);
    snap(); const n = _newNode(''); const e = treeEdge(pid, id);
    if (Number.isInteger(node(id)?.col) && node(id).col > 0) n.col = node(id).col; // マトリックスのマスは同じ列に
    _newEdge(pid, n.id, e ? _edges.indexOf(e) + 1 : null);
    if (isFree() && _pos[id]){ const s = _sz[id] || { h: 30 }; n.fx = Math.round(_pos[id].x); n.fy = Math.round(_pos[id].y + s.h + VG);  _fresh.add(n.id); }
    _newIds.add(n.id); _sel = n.id; changed(); render(); startEdit(n.id);
  }
  function _subtree(id){ const out = [id]; kidsOf(id).forEach(k => out.push(..._subtree(k))); return out; }
  function removeNode(id){
    if (_tree.roots[0] === id){ toast('中心のテーマは消せません'); return; }
    const all = _subtree(id); const many = all.length > 1;
    snap();
    const pid = parentOf(id); const sib = pid != null ? kidsOf(pid) : _tree.roots; const i = sib.indexOf(id);
    const gone = new Set(all);
    _nodes = _nodes.filter(n => !gone.has(n.id));
    _edges = _edges.filter(e => !gone.has(e.from) && !gone.has(e.to));
    buildTree();
    const rest = pid != null ? kidsOf(pid) : _tree.roots;
    _sel = rest[Math.min(i, rest.length - 1)] || pid || _tree.roots[0];
    changed(); render();
    if (many) toast(`${all.length}個のノードを消しました（↶ で戻せます）`);
  }
  function reparent(id, to, noSnap){
    if (id === to || isDesc(to, id) || parentOf(id) === to || _tree.roots[0] === id) return false;
    if (!noSnap) snap();
    const old = parentOf(id); if (old != null){ const e = treeEdge(old, id); if (e) _edges.splice(_edges.indexOf(e), 1); }
    _newEdge(to, id); const t = node(to); if (t.collapsed) delete t.collapsed;
    _sel = id; changed(); render(); return true;
  }

  // ── 名前の入力 ────────────────────────────────────────────
  function startEdit(id){
    const el = _els[id]; if (!el && !_tableOn) return;
    if (_editing && _editing !== id) endEdit();
    _editing = id; select(id);
    const lbl = _lblOf(id); if (!lbl){ _editing = null; return; }
    lbl.contentEditable = 'true'; lbl.focus();
    const r = document.createRange(); r.selectNodeContents(lbl); if (_newIds.has(id)) r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    lbl.oninput = () => { if (!_tableOn) doLayout(); };
    lbl.onkeydown = e => {
      if (e.isComposing || e.keyCode === 229) return; // 日本語の変換中は何もしない
      if (e.key === 'Escape'){ e.preventDefault(); endEdit(); }
      else if (e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); const k = endEdit(); if (k) addSibling(k); }
      else if (e.key === 'Tab'){ e.preventDefault(); const k = endEdit(); if (k) addChild(k); }
      e.stopPropagation();
    };
    lbl.onpaste = _plainPaste;
    lbl.onblur = () => { if (_editing === id) endEdit(); };
    _tableOn ? lbl.scrollIntoView({ block: 'nearest' }) : ensureVisible(id);
  }
  function _plainPaste(e){ e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, t); }
  // 入力を終える。残ったノードの id を返す（作ったばかりで空のまま抜けたノードは消して null）
  function endEdit(silent){
    const id = _editing; if (!id) return null; _editing = null;
    const lbl = _lblOf(id);
    const txt = lbl ? lbl.innerText.replace(/​/g, '').replace(/\n+$/, '') : '';
    if (lbl){ lbl.contentEditable = 'false'; lbl.onblur = null; lbl.oninput = null; lbl.onkeydown = null; }
    const wasNew = _newIds.has(id); _newIds.delete(id);
    const n = node(id); if (!n) return null;
    if (!txt.trim()){
      if (wasNew && _tree.roots[0] !== id){
        // 作ってすぐ空で抜けた → 無かったことに（元に戻すの履歴も1つ戻す）
        const pid = parentOf(id); const sib = pid != null ? kidsOf(pid) : []; const i = sib.indexOf(id);
        _nodes = _nodes.filter(x => x.id !== id); _edges = _edges.filter(e => e.from !== id && e.to !== id);
        _past.pop(); syncUndo(); buildTree();
        const rest = pid != null ? kidsOf(pid) : [];
        _sel = rest[Math.max(0, Math.min(i, rest.length) - 1)] || pid || _tree.roots[0];
        if (!silent) render();
        return null;
      }
      // 名前を空にした → 元の名前のまま
    } else if (txt !== n.name){ if (!wasNew) snap(); n.name = txt; changed(); }
    if (wasNew && isFree()) _fresh.add(id); // 名前を打って幅が広がったぶん、もう一度だけ重なりを見る
    if (!silent) render();
    return id;
  }

  // ── 本文・メモ（ノードの中で直接書く）───────────────────
  function _editBody(id, el, kind){
    const n = node(id); if (!n) return;
    el.contentEditable = 'true'; el.focus();
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    el.onpaste = _plainPaste;
    el.onkeydown = e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Escape'){ e.preventDefault(); el.blur(); } e.stopPropagation(); };
    el.oninput = () => doLayout();
    el.onblur = () => {
      el.contentEditable = 'false'; el.onblur = null;
      const v = el.innerText.replace(/​/g, '').replace(/\n+$/, '');
      const nn = node(id); if (!nn){ render(); return; }
      if (kind === 'text'){ if (nn.content?.type === 'text' && v !== (nn.content.text || '')){ snap(); nn.content.text = v; changed(); } }
      else { const cur = nn.comment || ''; if (v.trim() !== cur){ snap(); if (v.trim()) nn.comment = v; else delete nn.comment; changed(); } delete nn._memoOpen; }
      render();
    };
  }
  function _blurBody(){ const a = document.activeElement; if (a && a.closest?.('#mm-overlay .mm-body')) a.blur(); }

  // ── ノードの指の動き ──────────────────────────────────────
  function _wireNode(el){
    el.addEventListener('pointerdown', e => {
      const id = el.dataset.id;
      if (_linking){ e.stopPropagation(); e.preventDefault(); _finishLink(id); return; }
      if (_editing === id) return;
      if (e.target.closest('[data-fold],[data-att]')){ e.stopPropagation(); return; }
      if (e.target.closest('.mm-vid-slot')){ e.stopPropagation(); if (_editing) endEdit(); select(id); return; } // 動画の行（押すと再生の段）
      if (e.target.closest('.mm-rs')){ e.stopPropagation(); e.preventDefault(); _resize(id, el, e); return; }
      const bodyEl = e.target.closest('.mm-text,.mm-memo-txt');
      if (bodyEl){ e.stopPropagation(); if (_editing) endEdit(); select(id); if (bodyEl.isContentEditable) return;
        setTimeout(() => _editBody(id, bodyEl, bodyEl.classList.contains('mm-text') ? 'text' : 'memo'), 0); return; }
      if (e.target.closest('.mm-img')){ e.stopPropagation(); select(id); return; }
      e.stopPropagation();
      if (_editing) endEdit();
      _blurBody();
      const k = K(); const wasSel = _sel === id; const sx = e.clientX, sy = e.clientY; const p0 = _pos[id];
      // ドラッグはいつも自由に動かす（v53.103・オーナー決定 A）。枝ごと動く。並べ直すのは上の「右へ」「左右へ」
      const free = isFree();
      const group = _subtree(id).filter(x => _els[x] && _pos[x]);
      let drag = false, target = null;
      const move = ev => {
        const dx = (ev.clientX - sx) / k / _zoom, dy = (ev.clientY - sy) / k / _zoom;
        if (!drag && Math.hypot(dx * _zoom, dy * _zoom) > 6 && p0){ drag = true; group.forEach(g => _els[g].classList.add('mm-dragging')); }
        if (!drag) return;
        group.forEach(g => { _els[g].style.transform = `translate(${_pos[g].x + dx}px,${_pos[g].y + dy}px)`; });
        const under = document.elementsFromPoint(ev.clientX, ev.clientY).map(x => x.closest?.('.mm-node')).find(x => x && !group.includes(x.dataset.id));
        let t = under ? under.dataset.id : null;
        if (t && (lyOf(t) === 'matrix' || lyOf(parentOf(t)) === 'matrix') && _gridHit(id, ev.clientX, ev.clientY)) t = null; // 格子の題・行の見出しの上はマスとして扱う
        if (target && _els[target]) _els[target].classList.remove('mm-drop');
        target = (t && _tree.roots[0] !== id && !isDesc(t, id) && parentOf(id) !== t) ? t : null;
        if (target) _els[target].classList.add('mm-drop');
        _dropCue(target, target ? null : _gridHit(id, ev.clientX, ev.clientY), ev); // 落とすと何が起きるかを、色と一言で出す（v53.146）
      };
      const up = ev => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        if (drag){
          group.forEach(g => _els[g]?.classList.remove('mm-dragging'));
          const dx = (ev.clientX - sx) / k / _zoom, dy = (ev.clientY - sy) / k / _zoom;
          _dropCue(null, null);
          // ノードの上で離したらそのノードの後ろ（子）へ・マスの空いている所で離したらそのマスへ（v53.146・オーナー「セルの中に入れるのと、そのノードの後ろにつける時の違いが分からない」。前はマスの中のノードの上でも必ずマスに入った）
          if (!target && _gridDrop(id, ev)) return; // マトリックスのマスは行×列へ
          if (target){ _els[target]?.classList.remove('mm-drop');
            snap();
            if (free) _placeUnder(id, target, group); // 落とした所に重ねず、新しい親の横（兄弟の下）へ枝ごと並べる（v53.106）
            if (reparent(id, target, true)) toast(`「${node(target)?.name || '無題'}」の下に移しました`); else { changed(); doLayout(); } }
          else if (ev.type !== 'pointercancel'){
            snap();
            if (!free){ // 自動の並びから: いま見えている位置をそのまま置き場所にして自由配置へ
              _nodes.forEach(n => { const p = _pos[n.id]; if (p){ n.fx = Math.round(p.x); n.fy = Math.round(p.y); } });
              _layout = 'free'; _syncLayoutBtns(); toast('自由配置にしました（「右へ」「左右へ」で並べ直せます）');
            }
            group.forEach(g => { const n = node(g); n.fx = Math.round(_pos[g].x + dx); n.fy = Math.round(_pos[g].y + dy); }); changed(); doLayout();
          } else doLayout();
          return;
        }
        if (ev.type === 'pointercancel') return;
        if (wasSel) startEdit(id); else select(id);
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    el.addEventListener('click', e => {
      const id = el.dataset.id;
      if (e.target.closest('[data-fold]')){ const n = node(id); snap(); if (n.collapsed) delete n.collapsed; else n.collapsed = true; changed(); render(); return; }
      if (e.target.closest('[data-att]')){ select(id); openAttachment(id); return; }
      if (e.target.closest('.mm-vrow')){ select(id); _toggleDock(id); return; }
      if (e.target.closest('.mm-img')){ select(id); openAttachment(id); }
    });
    el.addEventListener('dblclick', e => { const id = el.dataset.id; if (_editing !== id && !e.target.closest('[data-fold],[data-att],.mm-vid-slot,.mm-body,.mm-rs')) startEdit(id); });
  }
  // 自由配置で付け替えたとき: 枝の形はそのまま、新しい親の横・今いる子の枝の下へ枝ごと置く（v53.106・オーナー「つながったら自動的に整列」）
  function _placeUnder(id, to, group){
    const P = _pos[to], ps = _sz[to], me = _pos[id]; if (!P || !ps || !me) return;
    const gs = new Set(group);
    const dir = (P.side || 0) < 0 ? -1 : 1;
    // 今いる子の枝（動かしている枝は除く）の下の端
    let below = -1e9;
    kidsOf(to).filter(k => !gs.has(k)).forEach(k => _subtree(k).forEach(x => { const q = _pos[x], z = _sz[x]; if (q && z) below = Math.max(below, q.y + z.h); }));
    // 動かす枝の範囲（自分の位置からのずれ）
    let gx0 = 1e9, gx1 = -1e9, gy0 = 1e9;
    group.forEach(g => { const q = _pos[g], z = _sz[g]; if (!q || !z) return; gx0 = Math.min(gx0, q.x); gx1 = Math.max(gx1, q.x + z.w); gy0 = Math.min(gy0, q.y); });
    const nx = dir > 0 ? P.x + ps.w + HG + (me.x - gx0) : P.x - HG - (gx1 - me.x);
    const ny = below > -1e9 ? below + VG + (me.y - gy0) : P.y + ps.h / 2 - (_sz[id]?.h || 30) / 2;
    const ddx = nx - me.x, ddy = ny - me.y;
    group.forEach(g => { const n = node(g), q = _pos[g]; if (n && q){ n.fx = Math.round(q.x + ddx); n.fy = Math.round(q.y + ddy); } });
  }
  // ノードの幅を変える（右下のつまみ）
  function _resize(id, el, e){
    const n = node(id); if (!n) return;
    const k = K(), sx = e.clientX, w0 = el.offsetWidth; let moved = false;
    const mv = ev => { const w = Math.max(80, Math.min(640, Math.round(w0 + (ev.clientX - sx) / k / _zoom)));
      if (!moved){ moved = true; snap(); }
      n.w = w; el.style.width = w + 'px'; el.classList.add('mm-w'); doLayout(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (moved) changed(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }

  // ── 関係線 ────────────────────────────────────────────────
  function _startLink(id){
    _linking = id; select(id);
    $('banner').classList.add('open'); $('overlay').classList.add('mm-linking');
  }
  function _endLink(){ _linking = null; $('banner')?.classList.remove('open'); $('overlay')?.classList.remove('mm-linking'); }
  function _finishLink(to){
    const from = _linking; _endLink();
    if (!from || from === to || !node(from) || !node(to)) return;
    if (_edges.some(e => e.rel && ((e.from === from && e.to === to) || (e.from === to && e.to === from)))){ toast('もうつながっています'); return; }
    snap(); const e = _newEdge(from, to, null, { rel: true }); changed(); render();
    setTimeout(() => _relLabel(e.id), 30);
  }
  function _relLabel(eid){
    const e = _edges.find(x => x.id === eid); if (!e) return;
    const el = $('rels').querySelector(`[data-eid="${CSS.escape(eid)}"]`); if (!el) return;
    el.textContent = e.label || ''; el.classList.remove('empty'); el.contentEditable = 'true'; el.focus();
    const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    el.onpaste = _plainPaste;
    el.onkeydown = ev => { if (ev.isComposing || ev.keyCode === 229) return; if (ev.key === 'Enter' || ev.key === 'Escape'){ ev.preventDefault(); el.blur(); } ev.stopPropagation(); };
    el.onblur = () => { el.contentEditable = 'false'; el.onblur = null;
      const v = el.innerText.replace(/\s+/g, ' ').trim(); const ee = _edges.find(x => x.id === eid);
      if (ee && v !== (ee.label || '')){ snap(); ee.label = v; changed(); }
      _drawLines(); };
  }
  function _relMenu(eid, el){
    _menu(el, [
      { label: '✏ 文字を直す', fn: () => _relLabel(eid) },
      { label: '🗑 この線を消す', fn: () => { snap(); _edges = _edges.filter(x => x.id !== eid); changed(); _drawLines(); } },
    ]);
  }

  // ── 見た目と設定（v53.100・mukuri から: 文字・形・塗り・枝の色と太さ・背景・畳む・コピー・独立ノード）──
  // 見た目はノードの欄に入れるだけ（fs・bold・align・shape・fill・bc・bw）。指定の無い欄は書かない＝前の版のアプリには今までと同じに見える
  const FILLS = ['#fde2e2', '#fdebd0', '#fff3bf', '#d3f9d8', '#d0ebff', '#e5dbff', '#e9ecef', '#343a40'];
  const LINES = ['#e03131', '#f08c00', '#e0b000', '#2f9e44', '#1c7ed6', '#7048e8', '#868e96', '#111111'];
  const BGS = ['#ffffff', '#fff9db', '#ebfbee', '#e7f5ff', '#f3f0ff', '#f1f3f5', '#212529'];
  const DARK = new Set(['#343a40', '#111111', '#212529']);
  const FS = [['', '標準'], [12, '小'], [17, '大'], [22, '特大']];
  const CLIP_KEY = 'wk_mmClip';
  let _setTab = 'node';
  function _inh(id, f){ for (let c = id; c != null; c = parentOf(c)){ const v = node(c)?.[f]; if (v != null && v !== '') return v; } return null; }
  function _applyBg(){ const w = $('wrap'); if (!w) return; w.style.background = _bg || ''; $('overlay').classList.toggle('mm-darkbg', DARK.has(_bg)); }
  function _styleNode(el, n){
    el.style.fontSize = n.fs ? n.fs + 'px' : '';
    el.style.fontWeight = n.bold ? '700' : '';
    el.style.textAlign = n.align || '';
    el.style.background = n.fill || '';
    el.style.color = n.fill ? (DARK.has(n.fill) ? '#fff' : '#1a1a1a') : '';
    el.classList.toggle('mm-sh-none', n.shape === 'none');
    el.classList.toggle('mm-sh-pill', n.shape === 'pill');
  }
  // 1つの欄を変える。同じ値・既定（空）に戻すときは欄を消す
  function setStyle(id, f, v){
    const n = node(id); if (!n) return;
    const cur = n[f] == null ? '' : n[f];
    if (String(cur) === String(v == null ? '' : v)) return;
    snap();
    if (v == null || v === '' || v === false) delete n[f]; else n[f] = v;
    if (f === 'ly' && isFree()) _rearrangeBranch(id); // 自由配置でも、選んだ枝だけその並べ方で置き直す（v53.109）
    changed(); render();
  }
  // 自由配置で枝の並べ方を選んだとき: 自分の位置はそのまま、見えている子孫を並べ方どおりに置き直す（fx, fy を書く）。ほかの枝は動かさない
  function _rearrangeBranch(id){
    const p = _pos[id], s = _sz[id]; if (!p || !s) return;
    const m = modeOf(id) || 'right';
    const b = _box(id, m, _sz, parentOf(id) != null);
    const dir = (p.side || 0) < 0 ? -1 : 1;
    const x0 = dir > 0 ? p.x - b.nx : p.x - b.w + b.nx + s.w, y0 = p.y - b.ny;
    b.items.forEach(([i, x, y]) => { const n = node(i), z = _sz[i]; if (!n || !z) return;
      n.fx = Math.round(dir > 0 ? x0 + x : x0 + (b.w - x - z.w)); n.fy = Math.round(y0 + y); });
  }
  function setBg(v){ if ((_bg || '') === (v || '')) return; snap(); _bg = v || ''; _applyBg(); changed(); _setSync(); }
  function foldAll(close){
    const hasKids = _nodes.filter(n => kidsOf(n.id).length);
    const tgt = close ? hasKids.filter(n => !_tree.roots.includes(n.id) && !n.collapsed && lyOf(parentOf(n.id)) !== 'matrix') : _nodes.filter(n => n.collapsed);
    if (!tgt.length) return;
    snap(); tgt.forEach(n => { if (close) n.collapsed = true; else delete n.collapsed; });
    if (close && !visible().includes(_sel)) _sel = _tree.roots[0];
    changed(); render(); setTimeout(fit, 220);
  }
  // 独立ノード（親の無いノード）。自由配置なら見えている所の真ん中、自動なら中心のテーマの下に並ぶ
  function addFloating(){
    snap(); const n = _newNode('');
    if (isFree()){ const { W, top, bot } = _area(); n.fx = Math.round((W / 2 - _panX) / _zoom - 40); n.fy = Math.round(((top + bot) / 2 - _panY) / _zoom - 15); _fresh.add(n.id); }
    _newIds.add(n.id); _sel = n.id; changed(); render(); startEdit(n.id);
  }
  // 枝のコピー: ノードとその子孫・中の線（木の線と、両端が中にある関係線）・動画のループとブックマーク（abState）を写す。この端末だけ（localStorage）
  function _clip(){ try { const c = JSON.parse(localStorage.getItem(CLIP_KEY) || 'null'); return c && Array.isArray(c.nodes) && c.nodes.length ? c : null; } catch (e) { return null; } }
  function copyBranch(id){
    const ids = _subtree(id), set = new Set(ids);
    const clip = { root: id,
      nodes: ids.map(k => { const o = JSON.parse(JSON.stringify(node(k))); delete o._memoOpen; return o; }),
      edges: _edges.filter(e => set.has(e.from) && set.has(e.to)).map(e => ({ ...e })),
      ab: Object.fromEntries(ids.filter(k => _abState[k]).map(k => [k, JSON.parse(JSON.stringify(_abState[k]))])) };
    try { localStorage.setItem(CLIP_KEY, JSON.stringify(clip)); } catch (e) { toast('コピーできませんでした（大きすぎます）'); return; }
    toast(ids.length > 1 ? `${ids.length}個のノードをコピーしました` : 'ノードをコピーしました'); _setSync();
  }
  // 貼り付け: 新しい id で足すだけ（今あるノードには触らない）。pid があればその子に、無ければ独立ノードとして
  function pasteBranch(pid){
    const c = _clip(); if (!c) return;
    snap();
    const map = {};
    c.nodes.forEach(o => { map[o.id] = 'n' + (++_nc); });
    c.nodes.forEach(o => { const n = { ...JSON.parse(JSON.stringify(o)), id: map[o.id] }; delete n.fx; delete n.fy; _nodes.push(n); });
    c.edges.forEach(e => { if (map[e.from] && map[e.to]) _newEdge(map[e.from], map[e.to], null, { label: e.label || '', ...(e.rel ? { rel: true } : {}) }); });
    Object.keys(c.ab || {}).forEach(k => { if (map[k]) _abState[map[k]] = JSON.parse(JSON.stringify(c.ab[k])); });
    const r = map[c.root] || map[c.nodes[0].id];
    if (pid != null && node(pid)){ _newEdge(pid, r); delete node(pid).collapsed; }
    else if (isFree()){ const { W, top, bot } = _area(); const n = node(r); n.fx = Math.round((W / 2 - _panX) / _zoom - 40); n.fy = Math.round(((top + bot) / 2 - _panY) / _zoom - 15);  _fresh.add(r); }
    _sel = r; changed(); render();
    requestAnimationFrame(() => ensureVisible(r));
    toast(c.nodes.length > 1 ? `${c.nodes.length}個のノードを貼り付けました` : 'ノードを貼り付けました');
  }
  function _sw(list, cur, f, none){
    return `<div class="mm-sw">` + (none ? `<button data-f="${f}" data-v="" class="mm-sw0${!cur ? ' on' : ''}" title="なし">✕</button>` : '') +
      list.map(c => `<button data-f="${f}" data-v="${c}" class="${cur === c ? 'on' : ''}" style="background:${c}" title="${c}"></button>`).join('') + `</div>`;
  }
  function _seg(f, cur, opts){ return `<span class="mm-seg">` + opts.map(([v, l]) => `<button data-f="${f}" data-v="${v}" class="${String(cur == null ? '' : cur) === String(v) ? 'on' : ''}">${l}</button>`).join('') + `</span>`; }
  function _setSync(){
    const box = $('set'); if (!box || !box.classList.contains('open')) return;
    if (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    const n = node(_sel);
    const tabs = `<div class="mm-set-tabs"><button data-tab="node" class="${_setTab === 'node' ? 'on' : ''}">ノード</button><button data-tab="map" class="${_setTab === 'map' ? 'on' : ''}">マップ</button><button class="mm-set-x" data-x="1" title="閉じる">✕</button></div>`;
    let h = '';
    if (_setTab === 'node'){
      if (!n) h = '<p class="mm-set-note">ノードを選んでください</p>';
      else h = `<div class="mm-set-row"><label>文字の大きさ</label>${_seg('fs', n.fs, FS)}</div>
<div class="mm-set-row"><label>文字</label><span class="mm-seg"><button data-f="bold" data-v="${n.bold ? '' : '1'}" class="${n.bold ? 'on' : ''}"><b>B</b> 太字</button></span>${_seg('align', n.align, [['', '標準'], ['left', '左'], ['center', '中央'], ['right', '右']])}</div>
<div class="mm-set-row"><label>形</label>${_seg('shape', n.shape, [['', '四角'], ['pill', '丸'], ['none', '枠なし']])}</div>
<div class="mm-set-row"><label>塗り</label>${_sw(FILLS, n.fill, 'fill', true)}</div>
<div class="mm-set-row"><label>枝の色<small>（下の枝にも受け継ぐ）</small></label>${_sw(LINES, n.bc, 'bc', true)}</div>
<div class="mm-set-row"><label>枝の太さ</label>${_seg('bw', n.bw, [['', '標準'], [1, '細い'], [3, '太い'], [5, 'とても太い']])}</div>
<div class="mm-set-row"><label>この枝の並べ方<small>（下の枝にも受け継ぐ）</small></label>${_seg('ly', n.ly, [['', '受け継ぐ'], ['right', '横へ'], ['down', '組織図'], ['timeline', 'タイムライン'], ['list', 'ツリー表'], ['matrix', 'マトリックス']])}${isFree() ? '<p class="mm-set-note">自由配置では、選ぶとこの枝だけ並べ直します</p>' : ''}</div>
<div class="mm-set-row mm-set-acts"><button data-act="copy">枝をコピー</button><button data-act="paste"${_clip() ? '' : ' disabled'}>子として貼り付け</button></div>`;
    } else {
      h = `<div class="mm-set-row"><label>背景</label>${_sw(BGS, _bg, 'bg', true)}</div>
<div class="mm-set-row mm-set-acts"><button data-act="foldall">すべて畳む</button><button data-act="openall">すべて開く</button></div>
<div class="mm-set-row mm-set-acts"><button data-act="float">＋ 独立したノード</button><button data-act="pastefloat"${_clip() ? '' : ' disabled'}>独立して貼り付け</button></div>
<p class="mm-set-note">⌘/Ctrl+C で枝をコピー、⌘/Ctrl+V で選んだノードの下に貼り付け</p>`;
    }
    box.innerHTML = tabs + `<div class="mm-set-body">${h}</div>`;
  }
  function _wireSet(){
    const box = $('set');
    box.addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); }); // 名前の入力を閉じない
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.x){ box.classList.remove('open'); $('set-btn').classList.remove('on'); return; }
      if (b.dataset.tab){ _setTab = b.dataset.tab; _setSync(); return; }
      if (_editing) endEdit();
      const a = b.dataset.act;
      if (a === 'copy') return node(_sel) && copyBranch(_sel);
      if (a === 'paste') return pasteBranch(node(_sel) ? _sel : null);
      if (a === 'pastefloat') return pasteBranch(null);
      if (a === 'float') return addFloating();
      if (a === 'foldall') return foldAll(true);
      if (a === 'openall') return foldAll(false);
      const f = b.dataset.f; if (!f) return;
      const v = b.dataset.v;
      if (f === 'bg') return setBg(v);
      setStyle(_sel, f, (f === 'fs' || f === 'bw') ? (v ? +v : '') : (f === 'bold' ? !!v : v));
    });
  }

  // ── 表で見る（v53.101・mukuri から）: 1ノード1行・字下げで親子。名前とメモをその場で直す・作る・消す・付け替えはマップと同じ操作 ──
  // 表は画面の中だけの見え方（保存しない）。畳んだ枝も全部出す
  function _lblOf(id){
    if (_tableOn) return $('table')?.querySelector(`tr[data-id="${CSS.escape(id)}"] .mm-tn`) || null;
    return _els[id]?.querySelector('.mm-lbl') || null;
  }
  function _tblOrder(){ const out = [], seen = new Set(); const w = id => { if (seen.has(id)) return; seen.add(id); out.push(id); kidsOf(id).forEach(w); }; _tree.roots.forEach(w); return out; }
  function _depth(id){ let d = 0; for (let p = parentOf(id); p != null; p = parentOf(p)) d++; return d; }
  function _syncTableBtn(){
    const b = $('tbl-btn'); if (!b) return;
    b.textContent = _tableOn ? '🧠 マップで見る' : '☰ 表で見る'; b.classList.toggle('on', _tableOn);
    $('overlay').classList.toggle('mm-tbl', _tableOn);
  }
  function _attIco(c){ return !c ? '' : c.type === 'video' ? '🎬' : c.type === 'image' ? '🖼' : c.type === 'text' ? '💬' : ''; }
  function _renderTable(){
    const box = $('table'); if (!box) return;
    if (_editing || box.contains(document.activeElement) && document.activeElement.isContentEditable) return; // 打っている間は作り直さない
    const rows = _tblOrder().map(id => { const n = node(id); const d = _depth(id); const c = n.content;
      const att = c ? `<button class="mm-ta" data-att="1" title="開く">${_attIco(c)} <span data-user-text>${esc(c.type === 'video' ? (c.title || '動画') : c.type === 'text' ? String(c.text || '').slice(0, 40) : '画像')}</span></button>` : '';
      const kc = kidsOf(id).length;
      return `<tr data-id="${esc(id)}" class="${id === _sel ? 'sel' : ''}${d === 0 ? ' root' : ''}">` +
        `<td class="mm-tc-name"><span class="mm-tind" style="width:${d * 18}px"></span>${kc ? `<span class="mm-tk">${kc}</span>` : '<span class="mm-tk0">・</span>'}<span class="mm-tn" data-user-text>${esc(n.name)}</span></td>` +
        `<td class="mm-tc-att">${att}</td>` +
        `<td class="mm-tc-memo"><div class="mm-tm" contenteditable="true" data-user-text data-ph="メモ">${esc(n.comment || '')}</div></td></tr>`; }).join('');
    box.innerHTML = `<table><thead><tr><th>ノード</th><th>付けたもの</th><th>メモ</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
  function _tblSel(){ $('table')?.querySelectorAll('tr[data-id]').forEach(tr => tr.classList.toggle('sel', tr.dataset.id === _sel)); }
  function _wireTable(){
    const box = $('table');
    box.addEventListener('click', e => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return; const id = tr.dataset.id; if (!node(id)) return;
      if (e.target.closest('[data-att]')){ select(id); return openAttachment(id); }
      if (e.target.closest('.mm-tm')){ select(id); return; }
      if (e.target.closest('.mm-tn') && _sel === id && _editing !== id) return startEdit(id);
      if (_editing && _editing !== id) endEdit();
      select(id);
    });
    // メモ: 離れたときに書く（変わったときだけ・空にしたら欄を消す）
    box.addEventListener('focusout', e => { const m = e.target.closest?.('.mm-tm'); if (!m) return;
      const id = m.closest('tr').dataset.id, n = node(id); if (!n) return;
      const v = m.innerText.replace(/\n+$/, ''); if (v === (n.comment || '')) return;
      snap(); if (v.trim()) n.comment = v; else delete n.comment; changed(); });
    box.addEventListener('keydown', e => { if (!e.target.closest?.('.mm-tm')) return; if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape'){ e.preventDefault(); e.target.blur(); } e.stopPropagation(); });
    box.addEventListener('paste', e => { if (e.target.closest?.('.mm-tm')) _plainPaste(e); });
  }

  // ── マトリックスの格子（v53.111・mukuri の MindmapEditor.tsx と同じ操作）──
  // 空いたマスを押すとそこに書き込む・行の見出しの欄を押すと行の名前を直す・列の見出しはその場で直す・右の ＋ で列、下の ＋ で行を足す
  let _gridHTML = '';
  function _drawGrids(){
    const box = $('grids'); if (!box) return;
    const ae = document.activeElement; if (ae && ae.classList?.contains('mm-glab') && box.contains(ae)) return; // 列の見出しを打っている間は作り直さない
    const h = _grids.map(g => `<div class="mm-grid" data-gid="${esc(g.id)}" style="left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px">` +
      `<div class="mm-gt" style="height:${g.titleH}px"></div>` +
      `<div class="mm-gl" style="height:${g.labelH}px"><div style="width:${g.col0W}px"></div>` +
        g.colW.map((w, j) => `<div class="mm-glc" style="width:${w}px"><input class="mm-glab" data-j="${j}" value="${esc(g.labels[j])}" data-user-text spellcheck="false">` +
          (g.colW.length > 1 ? `<button class="mm-gdel-c" data-j="${j}" title="この列を消す">×</button>` : '') + `</div>`).join('') + `</div>` +
      g.rows.map(r => `<div class="mm-grow" style="height:${r.h}px"><div class="mm-grh" data-row="${esc(r.id)}" style="width:${g.col0W}px" title="押して行の見出しを入力">` +
        (g.rows.length > 1 ? `<button class="mm-gdel-r" data-row="${esc(r.id)}" title="この行を消す">×</button>` : '') + `</div>` +
        g.colW.map((w, j) => `<div class="mm-gc${r.filled[j] ? '' : ' empty'}" data-row="${esc(r.id)}" data-j="${j}" style="width:${w}px"${r.filled[j] ? '' : ' title="押して書き込む"'}></div>`).join('') + `</div>`).join('') +
      `<button class="mm-gadd-c" title="列を追加" style="top:${g.titleH + g.labelH / 2 - 11}px">＋</button>` +
      `<button class="mm-gadd-r" title="行を追加" style="left:${g.col0W / 2 - 11}px">＋</button></div>`).join('');
    if (h !== _gridHTML){ box.innerHTML = h; _gridHTML = h; }
  }
  function addCell(rowId, j){
    if (!node(rowId)) return;
    snap(); const r = node(rowId); if (r.collapsed) delete r.collapsed;
    const n = _newNode(''); if (j > 0) n.col = j;
    _newEdge(rowId, n.id); _newIds.add(n.id); _sel = n.id; changed(); render(); startEdit(n.id);
  }
  // 列を消す（v53.147・オーナー「削除したい列はどうすればいいの」）。右の列は1つずつ左へ詰める。
  // 中にノードがあれば数を見せて確かめ、枝ごと消す。↶ 1回で列もノードも戻る。最後の1列は消さない
  function delCol(gid, j){
    const n = node(gid), g = _grids.find(x => x.id === gid); if (!n || !g || g.labels.length <= 1) return;
    const inCol = []; kidsOf(gid).forEach(r => kidsOf(r).forEach(c => { if (colOf(c) === j) inCol.push(c); }));
    const all = inCol.flatMap(c => _subtree(c));
    const name = g.labels[j] || `ラベル${j + 1}`;
    if (all.length && !confirm(`列「${name}」を消すと、中の${all.length}個のノードも消えます（↶ で戻せます）。消しますか？`)) return;
    snap();
    const gone = new Set(all);
    _nodes = _nodes.filter(x => !gone.has(x.id));
    _edges = _edges.filter(e => !gone.has(e.from) && !gone.has(e.to));
    kidsOf(gid).forEach(r => kidsOf(r).forEach(c => { const x = node(c); if (x && colOf(c) > j){ const v = colOf(c) - 1; if (v > 0) x.col = v; else delete x.col; } }));
    const next = g.labels.slice(); next.splice(j, 1); n.matrixCols = next;
    buildTree(); if (gone.has(_sel)) _sel = gid;
    changed(); render(); toast(`列「${name}」を消しました（↶ で戻せます）`);
  }
  // 行を消す（v53.167・オーナー「マトリックスの行や列の削除の仕方がいまいちわかんない」）。行の見出しの右上の ×。
  // 行は格子のノードの子なので、行のノードを枝ごと消す（中のマスのノードも）。中にノードがあれば数を見せて確かめる。↶ 1回で戻る。最後の1行は消さない
  function delRow(gid, rowId){
    const r = node(rowId); if (!r || parentOf(rowId) !== gid || kidsOf(gid).length <= 1) return;
    const inner = _subtree(rowId).length - 1, name = r.name || '無題';
    if (inner && !confirm(`行「${name}」を消すと、中の${inner}個のノードも消えます（↶ で戻せます）。消しますか？`)) return;
    snap();
    const gone = new Set(_subtree(rowId));
    _nodes = _nodes.filter(x => !gone.has(x.id));
    _edges = _edges.filter(e => !gone.has(e.from) && !gone.has(e.to));
    buildTree(); if (gone.has(_sel)) _sel = gid;
    changed(); render(); toast(`行「${name}」を消しました（↶ で戻せます）`);
  }
  function _setLabel(gid, j, v){
    const n = node(gid), g = _grids.find(x => x.id === gid); if (!n || !g) return;
    const next = g.labels.slice(); next[j] = v.trim() || `ラベル${j + 1}`;
    if (JSON.stringify(next) === JSON.stringify(g.labels)) return;
    snap(); n.matrixCols = next; changed(); render();
  }
  function _wireGrids(){
    const box = $('grids');
    box.addEventListener('pointerdown', e => { if (e.target.closest('input,button,.mm-gc.empty,.mm-grh')){ e.stopPropagation(); if (_editing && !e.target.closest('input')) endEdit(); } });
    box.addEventListener('click', e => {
      const gEl = e.target.closest('.mm-grid'); if (!gEl) return; const gid = gEl.dataset.gid;
      const c = e.target.closest('.mm-gc.empty'); if (c) return addCell(c.dataset.row, +c.dataset.j);
      const dr = e.target.closest('.mm-gdel-r'); if (dr) return delRow(gid, dr.dataset.row);
      const rh = e.target.closest('.mm-grh'); if (rh && node(rh.dataset.row)){ select(rh.dataset.row); return startEdit(rh.dataset.row); }
      if (e.target.closest('.mm-gadd-c')){ const n = node(gid), g = _grids.find(x => x.id === gid); if (!n || !g) return;
        snap(); n.matrixCols = g.labels.concat(`ラベル${g.labels.length + 1}`); changed(); render(); return; }
      if (e.target.closest('.mm-gadd-r')) return addChild(gid);
      const dc = e.target.closest('.mm-gdel-c'); if (dc) return delCol(gid, +dc.dataset.j);
    });
    box.addEventListener('change', e => { const i = e.target.closest('.mm-glab'); if (i) _setLabel(i.closest('.mm-grid').dataset.gid, +i.dataset.j, i.value); });
    box.addEventListener('keydown', e => { const i = e.target.closest('.mm-glab'); if (!i) return; e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter' || e.key === 'Escape'){ e.preventDefault(); if (e.key === 'Escape') i.value = i.defaultValue; i.blur(); } });
    box.addEventListener('focusout', e => { if (e.target.classList?.contains('mm-glab')) setTimeout(() => { _gridHTML = ''; _drawGrids(); }, 0); });
  }
  // マスのノードをドラッグで落とした所の行×列へ（mukuri の onNodeDragStop と同じ）。格子の外なら null（ふだんの動き）
  // マトリックスのマスへ落とす。v53.145 から、マスの外のノード（ほかの枝・独立したノード）も落とした所の行×列に入る
  // （オーナー「既存のノードをマトリックスのセルの中に入れられない」。前はそのマトリックスのマスのノードだけが対象で、外のノードは格子の上に置かれるだけだった）
  // ドラッグ中の行き先の見せ方（v53.146・オーナー「移動先のセルの色を変えるなどして分かりやすく」）。マスは色を付け、指のそばに一言
  function _dropCue(target, hit, ev){
    document.querySelectorAll('#mm-grids .mm-gc-drop').forEach(e => e.classList.remove('mm-gc-drop'));
    let tip = $('drop-tip'); if (!target && !hit){ if (tip) tip.style.display = 'none'; return; }
    if (!tip){ tip = document.createElement('div'); tip.id = 'mm-drop-tip'; $('wrap').appendChild(tip); }
    let txt;
    if (hit){ const c = document.querySelector(`#mm-grids .mm-grid[data-gid="${CSS.escape(hit.g.id)}"] [data-row="${CSS.escape(hit.row)}"][data-j="${hit.j}"]`); if (c) c.classList.add('mm-gc-drop');
      txt = `マスに入れる：${node(hit.row)?.name || '無題'} × ${hit.g.labels[hit.j] || ''}`; }
    else { const inCell = Number.isInteger(node(target)?.col) || lyOf(parentOf(parentOf(target))) === 'matrix';
      txt = `「${node(target)?.name || '無題'}」の後ろにつなぐ` + (inCell ? '（マスの中）' : ''); }
    tip.textContent = txt; tip.className = hit ? 'cell' : 'node'; tip.style.display = 'block';
    if (ev){ const k = K(), r = $('wrap').getBoundingClientRect(); tip.style.left = (ev.clientX - r.left) / k + 14 + 'px'; tip.style.top = (ev.clientY - r.top) / k + 16 + 'px'; }
  }
  // 指の下のマス（行×列）。マスに入れられないときは null（_gridDrop と、ドラッグ中のマスの色づけ v53.146 が同じ判定を使う）
  function _gridHit(id, cx, cy){
    if (_tree.roots[0] === id) return null; // 中心のテーマはマスに入れない
    const pid = parentOf(id);
    const k = K(), wx = (cx / k - _panX) / _zoom, wy = (cy / k - _panY) / _zoom;
    const mine = new Set(_subtree(id));
    const g = _grids.find(x => !mine.has(x.id) && pid !== x.id && lyOf(x.id) === 'matrix'      // 自分の枝の中の格子・自分が行の見出しの格子は対象外（今までどおり）
      && wx >= x.x && wx <= x.x + x.w && wy >= x.y + x.titleH + x.labelH && wy <= x.y + x.h);
    if (!g) return null;
    let j = 0, ax = g.x + g.col0W; g.colW.forEach((w, i) => { if (wx >= ax) j = i; ax += w; });
    let row = g.rows[0]?.id, ay = g.y + g.titleH + g.labelH; g.rows.forEach(r => { if (wy >= ay) row = r.id; ay += r.h; });
    return row ? { g, row, j } : null;
  }
  function _gridDrop(id, ev){
    const h = _gridHit(id, ev.clientX, ev.clientY); if (!h) return false;
    const pid = parentOf(id), row = h.row, j = h.j;
    const n = node(id); if (row === pid && colOf(id) === j){ doLayout(); return true; } // 同じマス
    snap();
    if (row !== pid){ const e = pid != null ? treeEdge(pid, id) : null; if (e) _edges.splice(_edges.indexOf(e), 1); _newEdge(row, id); } // 親の無いノードは線を足すだけ
    if (j > 0) n.col = j; else delete n.col;
    _sel = id; changed(); render(); return true;
  }

  // ── キー ──────────────────────────────────────────────────
  function _onKey(e){
    if (!isOpen() || _editing) return;
    if (window.openVPanelId) return; // 動画パネルを上に開いている間は触らない
    if (e.key === 'Escape' && _linking){ e.preventDefault(); _endLink(); return; }
    if (_inDock && _dockId && e.key !== 'Escape') return; // 再生の段を操作中（ループ・ブックマーク）は、ノードを作る・消すキーを効かせない
    const t = e.target; if (t && (t.closest?.('input,textarea,select,[contenteditable="true"],#mm-dock,#mm-menu,#mm-shelf'))) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z'){ e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y'){ e.preventDefault(); redo(); return; }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'c' && !String(getSelection() || '')){ if (node(_sel)){ e.preventDefault(); copyBranch(_sel); } return; }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'v' && _clip()){ e.preventDefault(); pasteBranch(node(_sel) ? _sel : null); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape'){ if ($('sheet').classList.contains('open')){ $('sheet').classList.remove('open'); e.preventDefault(); } else if (_dockId){ _closeDock(); e.preventDefault(); } else if (_sh.open){ _shClose(); e.preventDefault(); } return; }
    const n = node(_sel); if (!n) return;
    if (_tableOn && /^Arrow/.test(e.key)){ e.preventDefault(); const o = _tblOrder(); const i = o.indexOf(_sel);
      const to = e.key === 'ArrowUp' ? o[i - 1] : e.key === 'ArrowDown' ? o[i + 1] : e.key === 'ArrowLeft' ? parentOf(_sel) : kidsOf(_sel)[0];
      if (to != null && node(to)){ select(to); $('table').querySelector(`tr[data-id="${CSS.escape(to)}"]`)?.scrollIntoView({ block: 'nearest' }); } return; }
    const side = _pos[_sel]?.side || 1, isRoot = parentOf(_sel) == null;
    const toChild = dir => { const n2 = node(_sel);
      const ks = kidsOf(_sel).filter(k => !isRoot || isFree() || ((_pos[k]?.side || 1) === dir) || n2.collapsed);
      if (!ks.length) return; if (n2.collapsed){ snap(); delete n2.collapsed; changed(); render(); } select(ks[0]); };
    switch (e.key){
      case 'Tab': e.preventDefault(); addChild(_sel); break;
      case 'Enter': e.preventDefault(); addSibling(_sel); break;
      case 'F2': case ' ': e.preventDefault(); startEdit(_sel); break;
      case 'Delete': case 'Backspace': e.preventDefault(); removeNode(_sel); break;
      case 'ArrowRight': e.preventDefault(); (isRoot || side > 0) ? toChild(1) : select(parentOf(_sel)); break;
      case 'ArrowLeft': e.preventDefault(); (isRoot || side < 0) ? toChild(-1) : select(parentOf(_sel)); break;
      case 'ArrowUp': case 'ArrowDown': { e.preventDefault(); const pid = parentOf(_sel); const arr = pid != null ? kidsOf(pid) : _tree.roots;
        const i = arr.indexOf(_sel) + (e.key === 'ArrowUp' ? -1 : 1); if (arr[i]) select(arr[i]); break; }
      default: return;
    }
    if (_sel && !_tableOn) ensureVisible(_sel);
  }

  // ── 小さなメニュー ────────────────────────────────────────
  function _menu(anchor, items){
    const m = $('menu');
    m.innerHTML = items.map((it, i) => `<button data-i="${i}"${it.disabled ? ' disabled' : ''}>${it.label}</button>`).join('');
    m.onclick = ev => { const b = ev.target.closest('[data-i]'); if (!b || b.disabled) return; _menuClose(); items[+b.dataset.i].fn(); };
    const k = K(), r = anchor.getBoundingClientRect();
    m.classList.add('open');
    const mw = m.offsetWidth, mh = m.offsetHeight, W = innerWidth / k, H = innerHeight / k;
    let top = r.bottom / k + 4; if (top + mh > H - 8) top = r.top / k - mh - 4;
    m.style.left = Math.max(8, Math.min(r.left / k, W - mw - 8)) + 'px';
    m.style.top = Math.max(8, top) + 'px';
  }
  function _menuClose(){ $('menu')?.classList.remove('open'); }

  // ── 付ける（動画・画像・テキスト・メモ）──────────────────
  function _attachMenu(id, btn){
    const n = node(id); if (!n) return;
    const isVid = n.content?.type === 'video';
    _menu(btn, [
      { label: '🎬 動画（ライブラリから）', fn: () => pickVideo(id) },
      { label: '📋 動画（カスタムリストから）', fn: () => pickFromList(id) },
      { label: 'LOOP ループ', fn: () => pickFromDrill(id) },
      { label: '🔗 動画（URL で）', fn: () => pickVideoUrl(id) },
      { label: '🖼 画像（ファイル・スナップショット）', fn: () => pickImage(id) },
      { label: '💬 テキスト', fn: () => addText(id) },
      { label: '📝 メモ', fn: () => openMemo(id), disabled: false },
    ].concat(n.content ? [{ label: (isVid ? '🎬' : n.content.type === 'image' ? '🖼' : '💬') + ' 付けたものを外す', fn: () => { snap(); delete n.content; changed(); render(); } }] : []));
  }
  // ライブラリから選んだときと同じ形にする（既存のマップの受け渡しと同じ・ブックマークも持ってくる）
  function _vdToContent(vd){
    const platform = vd?.platform || 'youtube';
    const storeId = platform === 'youtube' ? (vd?.ytId || vd?.videoId) : vd?.videoId;
    if (!storeId) return null;
    const bms = (vd?.bookmarks || []).map(b => { const o = { label: b.label || '', a: b.time ?? b.a ?? 0 }; const end = b.endTime ?? b.b; if (end != null) o.b = end; return o; });
    return { content: { type: 'video', videoId: storeId, platform, ytId: vd?.ytId || undefined, vmHash: vd?.vmHash || undefined, title: vd?.title || '', channel: vd?.channel || '' }, bms };
  }
  // ライブラリの動画（window.videos の1件）から（notes.js の _notesAddFromLib と同じ読み方）
  function _vdOfLib(v){
    const platform = v.pt || v.src || 'youtube';
    const ytId = v.ytId || (platform === 'youtube' ? v.id : null);
    return { videoId: v.id, platform, ytId: ytId || undefined, vmHash: v.vmHash || undefined, title: v.title || '', channel: v.channel || v.ch || '', bookmarks: v.bookmarks || [] };
  }
  // 3つの入口（URL の窓の上にも出す）
  const _srcTabs = (id, cur) => `<div class="mm-srcs">` + [['lib', '🎬 ライブラリ'], ['list', '📋 カスタムリスト'], ['drill', 'LOOP ループ'], ['url', '🔗 URL']]
    .map(([k, l]) => `<button class="mm-src${k === cur ? ' on' : ''}" data-src="${k}">${l}</button>`).join('') + `</div>`;
  function _wireSrcTabs(id){
    $('sh-body').querySelectorAll('.mm-src').forEach(b => b.onclick = () => { const k = b.dataset.src;
      if (k === 'url') return pickVideoUrl(id);
      $('sheet').classList.remove('open');
      if (k === 'lib') pickVideo(id); else if (k === 'list') pickFromList(id); else pickFromDrill(id); });
  }
  // カスタムリストから（v53.114・オーナー「既存のパーツでやらせろよ」）: リストの窓（ライブラリの「リスト」と同じ窓）で選び、
  // そのリストの動画だけにしたフィルターの窓（ライブラリから選ぶときと同じ窓・サムネつき）で動画を選ぶ。リスト・動画には書かない
  function pickFromList(id){
    if (!node(id)) return;
    if (!window.cvOpenViewPickerFor || !window.uniOpenForNote){ toast('リストの選択画面を開けませんでした'); return; }
    window.cvOpenViewPickerFor(vid => {
      const view = (window._cvGetViews?.() || []).find(v => v && v.id === vid); if (!view || !node(id)) return;
      window._notesFcVideoCallback = function(vd){
        window.uniClose?.();
        const r = _vdToContent(vd); if (r) _setVideo(id, r.content, r.bms);
      };
      // 条件で作ったリストは、ライブラリと同じく「保存した絞り込み」として窓に掛ける（そこから変えられる・v53.162）。手で選んだリストはその動画だけ
      const ds = window._cvDynSnap?.(view);
      if (ds) window.uniOpenForNote('__fc__', { fresh: true, preset: ds.snap, q: ds.q });
      else window.uniOpenForNote('__fc__', { scope: window._cvViewVideos?.(view) || [], fresh: true }); // そのリストの動画だけ・ライブラリの絞り込みは持ち込まない
    });
  }
  // ドリルから（v53.114）: Drill タブと同じフィルターの窓（サムネつきの該当ドリル）で選ぶ。
  // そのドリルの動画を付け、区間をループの開始・終了に入れる（ドリルのデータには書かない）
  function pickFromDrill(id){
    if (!node(id)) return;
    if (!window.wkDrillPickFor){ toast('ループの選択画面を開けませんでした'); return; }
    window.wkDrillPickFor(d => {
      const v = (window.videos || []).find(x => x.id === d.vid);
      if (!v){ toast('この動画はライブラリにありません'); return; }
      const r = _vdToContent(_vdOfLib(v)); if (!r || !node(id)) return;
      const nn = node(id); const hadName = !!nn.name;
      _setVideo(id, r.content, r.bms);
      if (!hadName) nn.name = d.title || nn.name; // 名前が空ならドリルの名前
      const st = _abState[id]; if (st){ st.a = d.a; st.b = d.b; st.looping = true; st.abOpen = true; } // ドリルの区間をループ
      changed(); render();
    });
  }
  function _setVideo(id, content, bms){
    const nn = node(id); if (!nn) return;
    snap();
    window._fcVidKit?.drop(id);
    nn.content = content;
    _abState[id] = { a: null, b: null, looping: false, activeTab: 'a', bookmarks: bms || [], abOpen: false };
    if (!nn.name) nn.name = content.title || '';
    changed(); render(); toast('動画を付けました');
  }
  function pickVideo(id){
    if (!node(id)) return; // すでに付いていれば置き換える（↶ で戻せる）
    if (!window.uniOpenForNote){ toast('動画の選択画面を開けませんでした'); return; }
    window._notesFcVideoCallback = function(vd){
      window.uniClose?.();
      const r = _vdToContent(vd); if (r) _setVideo(id, r.content, r.bms);
    };
    window.uniOpenForNote('__fc__', { fresh: true }); // 何も絞っていないライブラリから（v53.146）
  }
  // URL で付ける（既存のマップの「URLで追加」と同じく YouTube）
  function pickVideoUrl(id){
    _sheet(id, '🔗 動画を URL で付ける', _srcTabs(id, 'url') + `<input id="mm-url-in" class="mm-url-in" type="text" placeholder="https://www.youtube.com/watch?v=..."><button id="mm-url-ok" class="mm-url-ok">付ける</button><div class="mm-url-msg" id="mm-url-msg"></div>`, true);
    _wireSrcTabs(id);
    const inp = document.getElementById('mm-url-in'), ok = document.getElementById('mm-url-ok');
    const go = () => {
      const u = inp.value.trim(); const m = u.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/); const yt = m ? m[1] : (/^[A-Za-z0-9_-]{11}$/.test(u) ? u : null);
      if (!yt){ document.getElementById('mm-url-msg').textContent = 'YouTube の URL を入れてください'; return; }
      $('sheet').classList.remove('open');
      const v = _libVid(yt);
      const bms = (v?.bookmarks || []).map(b => { const o = { label: b.label || '', a: b.time ?? 0 }; if (b.endTime != null) o.b = b.endTime; return o; });
      _setVideo(id, { type: 'video', videoId: yt, platform: 'youtube', ytId: yt, title: v?.title || '', channel: v?.channel || v?.ch || '' }, bms);
    };
    ok.onclick = go;
    inp.onkeydown = e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter'){ e.preventDefault(); go(); } e.stopPropagation(); };
    setTimeout(() => inp.focus(), 60);
  }
  function pickImage(id){
    if (!node(id)) return;
    const put = c => { const nn = node(id); if (!nn || !c?.src) return; snap(); window._fcVidKit?.drop(id); nn.content = { type: 'image', src: c.src }; changed(); render(); toast('画像を付けました'); };
    if (window._fcVidKit?.pickImage) return window._fcVidKit.pickImage(put); // 既存のマップと同じ窓（ファイル・貼り付け／動画のスナップショット）
    toast('画像の選択画面を開けませんでした');
  }
  function addText(id){
    const n = node(id); if (!n) return;
    if (n.content?.type !== 'text'){ snap(); window._fcVidKit?.drop(id); n.content = { type: 'text', text: '' }; changed(); render(); }
    const el = _els[id]?.querySelector('.mm-text'); if (el) _editBody(id, el, 'text');
  }
  function openMemo(id){
    const n = node(id); if (!n) return;
    if (n.content?.type === 'video' && window._fcVidKit){ // 動画のノードのメモは既存のマップと同じ 📝（動画のメモ）。再生の段の中にある
      if (_dockId !== id) _openDock(id);
      setTimeout(() => { const b = $('dock-body').querySelector('.node-cmt-btn'); if (b && !b.classList.contains('open')) b.click(); }, 60); return;
    }
    n._memoOpen = true; render();
    const el = _els[id]?.querySelector('.mm-memo-txt'); if (el) _editBody(id, el, 'memo');
  }
  function _vidMenu(id, btn){
    const n = node(id); const v = n?.content?.videoId ? _libVid(n.content.videoId) : null;
    _menu(btn, [].concat(v && window.openVPanel ? [{ label: '▶ 動画パネルで開く', fn: () => _openVP(id) }] : [], [
      { label: '🔄 ほかの動画に変える', fn: () => pickVideo(id) },
      { label: 'このノードから外す', fn: () => { const nn = node(id); if (!nn) return; snap(); delete nn.content; changed(); render(); } },
    ]));
  }
  // ── 再生の段（v53.096・オーナー決定 mock-mm-video.html の C）─────────────
  // スマホは画面の下、PC（横幅 900px 以上）は右側。マップは残りの所に見え、押したノードがその真ん中に来る。
  // 中身は既存のマップの動画ノードの部品そのもの（flowchart.js の _fcVidKit）。同時に1本。
  // 段・一覧を右側に出す横長の画面（CSS の @media と同じ。v53.174 から開いた折りたたみ・横向きのタブレットも＝オーナー「動画サイズ小さいな」）
  const _WIDE = '(min-width:900px), (orientation:landscape) and (min-width:700px) and (min-height:561px)';
  const _dockSide = () => matchMedia(_WIDE).matches;
  const _compact = () => matchMedia('(orientation:landscape) and (max-height:560px), (max-width:560px), (pointer:coarse) and (max-width:960px)').matches; // スマホ（CSS の @media と同じ・v53.167） // CSS の @media と同じ（表示の大きさでは変わらない）
  function _thumbOf(c){
    const raw = String(c.videoId || '').replace(/^yt-/, '').replace(/^gd-/, ''); const p = c.platform || 'youtube';
    if (p === 'youtube') return `https://img.youtube.com/vi/${encodeURIComponent(c.ytId || raw)}/mqdefault.jpg`;
    if (p === 'gdrive') return `https://drive.google.com/thumbnail?id=${encodeURIComponent(raw)}&sz=w120`;
    return '';
  }
  function _vrowHTML(n){
    const c = n.content; const v = _libVid(c.videoId); const t = v?.title || c.title || '動画';
    const th = _thumbOf(c); const on = _dockId === n.id;
    return `<div class="mm-vrow" title="${on ? '閉じる' : '再生'}"><span class="mm-vth">${th ? `<img src="${esc(th)}" alt="" loading="lazy" draggable="false" onerror="this.style.visibility='hidden'">` : ''}</span>` +
      `<span class="mm-vt" data-user-text>${esc(t)}</span><button class="mm-vplay" tabindex="-1">${on ? '■' : '▶'}</button></div>`;
  }
  // ── 再生の段の中身: ループとブックマークだけ（v53.151・オーナー決定 mock-mm-dock.html）──────────────
  // 「フル機能は要らない。それなら動画パネルを出す。ブックマークとループぐらいは」。見た目は動画パネルの部品のクラスを使う。
  // ブックマークはライブラリの動画のもの（v.bookmarks）を毎回読む。前はノードに付けた瞬間に写して持ち（abState.bookmarks）、
  // 後から動画パネルで足したものが出ず、ここで足すと古い写しでライブラリのブックマークを丸ごと書き直していた。
  // 足すときは1件足すだけ。ライブラリに無い動画（URL で付けた）は書く先が無いので、今までどおりノードの写しを使う。
  // ループはこの動画のループ（drills.js・読むだけ）とノードの区間（abState の a・b）。↻ でノードの区間に入れてくり返す（今までのループ再生と同じ欄）
  let _dlTick = null, _dlEdit = null, _dlSig = '', _dlCur = null;
  const _fmtT = s => { s = Math.max(0, Math.floor(+s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  function _dlData(){
    const n = node(_dockId); if (!n?.content?.videoId) return null;
    const v = _libVid(n.content.videoId), st = _abState[n.id] || {};
    const same = d => st.a != null && st.b != null && Math.abs(st.a - d.a) < 0.6 && Math.abs(st.b - d.b) < 0.6;
    const loops = (v && window.wkDrills?.list ? window.wkDrills.list().filter(d => d.vid === v.id) : [])
      .sort((x, y) => x.a - y.a).map(d => ({ a: +d.a, b: +d.b, name: d.title || 'ループ', mine: same(d) }));
    if (st.a != null && st.b != null && !loops.some(r => r.mine)) loops.unshift({ a: +st.a, b: +st.b, name: 'このノードの区間', mine: true });
    const bms = v ? (v.bookmarks || []).map((b, i) => ({ t: +b.time || 0, label: b.label || '', star: b.star === true ? 1 : (+b.star || 0), i }))
      : (st.bookmarks || []).map((b, i) => ({ t: +b.a || 0, label: b.label || '', star: 0, i }));
    bms.sort((x, y) => x.t - y.t || x.i - y.i); // 出すのは時刻の順（データの並びは変えない）
    const divs = v && Array.isArray(v.bmDividers) ? v.bmDividers.filter(d => d && Number.isFinite(+d.time)).slice().sort((a, b) => a.time - b.time) : [];
    return { n, v, st, loops, bms, divs };
  }
  function _dlRender(){
    const box = document.getElementById('mm-dlist'); const D = _dlData(); if (!box || !D) return;
    const { v, st, loops, bms, divs } = D;
    _dlSig = JSON.stringify([bms.map(b => [b.t, b.label, b.star]), divs.map(d => [d.time, d.label]), loops.map(r => [r.a, r.b, r.name])]);
    const lp = loops.map(r => { const on = r.mine && st.looping;
      return `<div class="vp-loop-row"><button class="vp-loop-t${on ? ' on' : ''}" data-la="${r.a}" data-lb="${r.b}" title="${on ? 'ループを止める' : 'この区間をくり返し再生'}">${_fmtT(r.a)}–${_fmtT(r.b)}</button>` +
        `<span class="vp-loop-nm"><b data-user-text>${esc(r.name)}</b><small>${_fmtT(r.b - r.a)}${r.mine ? ' · <span class="mm-dmine">● このノード</span>' : ''}</small></span></div>`; }).join('');
    let di = 0, rows = '';
    bms.forEach(b => {
      // 仕切りは「その時刻以降の最初のブックマークの直前」（動画パネルと同じ決まり）
      while (di < divs.length && divs[di].time <= b.t + 0.001){ rows += `<div class="mm-ddiv" data-user-text>${esc(divs[di].label || '')}</div>`; di++; }
      const ed = _dlEdit === b.i;
      rows += `<div class="vp-bm-rowwrap mm-dbm" data-bi="${b.i}" data-t="${b.t}"><div class="vp-bm-line"><button class="vp-bm-tbtn mm-dt" data-t="${b.t}" title="ここから再生">${_fmtT(b.t)}</button>` +
        (ed ? `<input class="mm-dname" value="${esc(b.label)}" placeholder="名前（空でもよい）" data-user-text>` : `<span class="vp-bm-ttl" data-user-text>${esc(b.label) || '<i class="mm-dnone">名前なし</i>'}</span>`) +
        (b.star ? `<span class="mm-dstar">${'★'.repeat(Math.min(3, b.star))}</span>` : '') + `</div></div>`;
    });
    // ブックマークが上・ループが下（v53.152・オーナー「ループはブックマークの下に配置」）
    // それぞれ見出しの丸い ＋／− で畳める（v53.154・動画パネルの見出しと同じ形）。畳んだかはこの端末だけ（wk_mmDockFold）
    const F = _dlFold(), cur = (() => { const t = window._fcVidKit?.time?.(_dockId) || 0; let c = null; bms.forEach(b => { if (b.t <= t + 0.25) c = b; }); return c; })();
    const playLp = loops.find(r => r.mine && st.looping);
    const fb = (k, sum) => `<button class="mm-dfold" data-fold="${k}" aria-expanded="${!F[k]}" title="${F[k] ? '開く' : '畳む'}">${F[k] ? '＋' : '−'}</button>`;
    box.innerHTML =
      `<div class="mm-dsec${F.bm ? ' folded' : ''}"><div class="mm-dhd">${fb('bm')}<span class="mm-dlbl mm-dfhit" data-fold="bm">🔖 ブックマーク</span><span class="mm-dn mm-dfhit" data-fold="bm">${bms.length}件${F.bm && cur ? ` <span class="mm-dcur">▶ ${_fmtT(cur.t)} ${esc(cur.label)}</span>` : ''}</span><button class="mm-dadd" title="今の位置でブックマーク">＋ 今の位置</button></div>` +
        (F.bm ? '' : (rows || `<div class="mm-dempty">ブックマークはまだありません</div>`)) + `</div>` +
      `<div class="mm-dsec${F.lp ? ' folded' : ''}"><div class="mm-dhd">${fb('lp')}<span class="mm-dlbl mm-dlbl-lp mm-dfhit" data-fold="lp">↻ ループ</span><span class="mm-dn mm-dfhit" data-fold="lp">${loops.length}本${F.lp && playLp ? ` <span class="mm-dcur">↻ ${esc(playLp.name)}</span>` : ''}</span></div>` +
        (F.lp ? '' : (lp || `<div class="mm-dempty">${v ? 'この動画のループはまだありません。作る・直すのは動画パネルで（⚙ ＞ 残す ＞ ループを作る）' : 'ループはありません'}</div>`)) + `</div>`;
    _dlCur = cur ? cur.i : null;
    const inp = box.querySelector('.mm-dname'); if (inp){ inp.focus(); inp.select(); }
    _dlNow(true);
    _fitDockVideo();
  }
  const DFOLD_KEY = 'wk_mmDockFold';
  function _dlFold(){ try { const o = JSON.parse(localStorage.getItem(DFOLD_KEY) || '{}'); return { bm: !!o.bm, lp: !!o.lp }; } catch (e) { return { bm: false, lp: false }; } }
  function _dlFoldToggle(k){ const f = _dlFold(); f[k] = !f[k]; try { localStorage.setItem(DFOLD_KEY, JSON.stringify(f)); } catch (e) {} _dlRender(); }
  function _dlNow(force){
    const box = document.getElementById('mm-dlist'); const kit = window._fcVidKit; if (!box || !_dockId || !kit?.time) return;
    const t = kit.time(_dockId); let cur = null;
    box.querySelectorAll('.mm-dbm').forEach(r => { if (+r.dataset.t <= t + 0.25) cur = r; });
    box.querySelectorAll('.mm-dbm.now').forEach(r => { if (r !== cur) r.classList.remove('now'); });
    if (cur && !cur.classList.contains('now')) cur.classList.add('now');
  }
  function _dlStart(){ _dlStop(); _dlTick = setInterval(() => {
    if (!_dockId) return _dlStop();
    if (_dlEdit == null){ const D = _dlData(); if (D){ const sig = JSON.stringify([D.bms.map(b => [b.t, b.label, b.star]), D.divs.map(d => [d.time, d.label]), D.loops.map(r => [r.a, r.b, r.name])]); if (sig !== _dlSig) return _dlRender(); } }
    if (_dlFold().bm && _dlEdit == null){ const t = window._fcVidKit?.time?.(_dockId) || 0; const D = _dlData(); let c = null; D?.bms.forEach(b => { if (b.t <= t + 0.25) c = b.i; }); if (c !== _dlCur) return _dlRender(); }
    _dlNow(); }, 500); }
  function _dlStop(){ if (_dlTick){ clearInterval(_dlTick); _dlTick = null; } }
  function _dlName(val, cancel){
    const D = _dlData(); const i = _dlEdit; _dlEdit = null; if (!D || i == null){ _dlRender(); return; }
    const txt = String(val || '').trim();
    if (!cancel && txt){
      if (D.v){ const b = D.v.bookmarks?.[i]; if (b && b.label !== txt){ b.label = txt; window.debounceSave?.(); } }
      else { const b = D.st.bookmarks?.[i]; if (b && b.label !== txt){ b.label = txt; changed(); } }
    }
    _dlRender();
  }
  function _wireDlist(){
    const body = $('dock-body');
    body.addEventListener('click', e => {
      const box = e.target.closest('#mm-dlist'); if (!box || !_dockId) return; const kit = window._fcVidKit; const id = _dockId;
      const fd = e.target.closest('[data-fold]'); if (fd){ _dlFoldToggle(fd.dataset.fold); return; }
      const lt = e.target.closest('.vp-loop-t');
      if (lt){ const st = _abState[id] || (_abState[id] = { a: null, b: null, looping: false, activeTab: 'a', bookmarks: [], abOpen: false });
        const a = +lt.dataset.la, b = +lt.dataset.lb;
        if (lt.classList.contains('on')) st.looping = false;
        else { st.a = a; st.b = b; st.looping = true; kit?.seek?.(id, a); }
        changed(); _dlRender(); return; }
      const tb = e.target.closest('.mm-dt'); if (tb){ kit?.seek?.(id, +tb.dataset.t); setTimeout(() => _dlNow(), 120); return; }
      if (e.target.closest('.mm-dadd')){
        const D = _dlData(); if (!D) return;
        if (_dlFold().bm){ const f = _dlFold(); f.bm = false; try { localStorage.setItem(DFOLD_KEY, JSON.stringify(f)); } catch (err) {} } // 足したら名前を打てるように開く
        const t = Math.max(0, Math.floor((kit?.time?.(id) || 0) * 10) / 10);
        if (D.v){ if (!Array.isArray(D.v.bookmarks)) D.v.bookmarks = [];
          const o = { time: t, endTime: null, label: '', note: '' }; D.v.bookmarks.push(o); D.v.bookmarks.sort((x, y) => x.time - y.time);
          _dlEdit = D.v.bookmarks.indexOf(o); window.debounceSave?.(); }
        else { if (!Array.isArray(D.st.bookmarks)) D.st.bookmarks = [];
          const o = { label: '', a: t }; D.st.bookmarks.push(o); D.st.bookmarks.sort((x, y) => (x.a || 0) - (y.a || 0));
          _dlEdit = D.st.bookmarks.indexOf(o); changed(); }
        toast('🔖 ブックマークを追加しました'); _dlRender(); return; }
    });
    body.addEventListener('keydown', e => { const i = e.target.closest('.mm-dname'); if (!i) return; e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter'){ e.preventDefault(); _dlName(i.value); } else if (e.key === 'Escape'){ e.preventDefault(); _dlName('', true); } });
    body.addEventListener('focusout', e => { const i = e.target.closest?.('.mm-dname'); if (i && _dlEdit != null) setTimeout(() => { if (_dlEdit != null && document.activeElement !== i) _dlName(i.value); }, 0); });
    $('dock-vp').addEventListener('click', e => { e.stopPropagation(); if (_dockId) _openVP(_dockId); });
  }
  function _toggleDock(id){ if (_dockId === id) _closeDock(); else _openDock(id); }
  function _openDock(id){
    const kit = window._fcVidKit; const n = node(id); if (!kit || !n || n.content?.type !== 'video' || !n.content.videoId) return;
    _closeDock(true); // 動画の一覧は開いたまま（段は一覧の横・縦向きは上に出る v53.167）
    kit.bind(_nodes, _abState, changed, id => id === PV ? _pv : null);
    const st = _abState[id] || (_abState[id] = { a: null, b: null, looping: false, activeTab: 'a', bookmarks: [], abOpen: false });
    st.vidOpen = true; // 段の中ではいつも開いた形（▶ の開閉は使わない）
    const k = K(); const ov = $('overlay');
    ov.style.setProperty('--mm-top-h', ($('top').getBoundingClientRect().bottom / k) + 'px');
    ov.style.setProperty('--mm-bar-h', (_compact() ? 0 : $('bar').getBoundingClientRect().height / k) + 'px'); ov.classList.toggle('mm-dside', _dockSide() || (_sh.open && _shelfSide()));
    _applyDockSize();
    const v = _libVid(n.content.videoId);
    $('dock-ttl').textContent = n.name || v?.title || n.content.title || '';
    $('dock').dataset.vid = String(n.content.videoId);
    const w = document.createElement('div'); w.className = 'fc-node vid-node'; w.id = 'fc-node-' + id; w.innerHTML = kit.html(n);
    $('dock-body').innerHTML = ''; $('dock-body').appendChild(w); kit.wire(w, n);
    // 動画の下はループとブックマークだけ（v53.151・オーナー決定 mock-mm-dock.html。前の部品のループ再生・ブックマークの欄は CSS で隠す）
    const dl = document.createElement('div'); dl.className = 'mm-dlist'; dl.id = 'mm-dlist'; $('dock-body').appendChild(dl);
    $('dock-vp').style.display = v && window.openVPanel ? '' : 'none';
    $('dock-menu').style.display = id === PV ? 'none' : ''; // 見るだけの動画にはノードのメニュー（変える・外す）は無い
    _dockId = id; ov.classList.add('mm-docked');
    _dlEdit = null; _dlRender(); _dlStart();
    render();
    _fitDockVideo(); requestAnimationFrame(_fitDockVideo);
    if (id !== PV) setTimeout(() => { if (_dockId === id) _focusNode(id); }, 260);
    if (_sh.open) _shRender();
  }
  function _closeDock(quiet){
    if (!_dockId) return;
    const id = _dockId; _dockId = null;
    _dlStop(); _dlEdit = null;
    window._fcVidKit?.drop(id);
    if (_abState[id]) _abState[id].vidOpen = false;
    $('dock-body').innerHTML = ''; delete $('dock').dataset.vid;
    $('overlay').classList.remove('mm-docked');
    if (id === PV){ delete _abState[PV]; _pv = null; _pvKey = null; if (_sh.open) _shRender(); }
    if (!quiet) render(); else _els[id]?.classList.remove('playing');
  }
  // 段の大きさ（スマホ＝高さ・PC＝幅）。この端末だけに覚える（表示の好み・マップのデータには書かない）
  const DOCK_KEY = 'wk_mmDock';
  function _dockPref(){ try { return JSON.parse(localStorage.getItem(DOCK_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function _dockLimits(){
    const k = K(); const top = $('top').getBoundingClientRect().bottom / k, bar = $('bar').getBoundingClientRect().height / k, H = innerHeight / k, W = innerWidth / k;
    return { hMin: 160, hMax: Math.max(160, H - top - bar - 90), wMin: 300, wMax: Math.max(300, W - 260) };
  }
  function _applyDockSize(){
    const p = _dockPref(), L = _dockLimits(), ov = $('overlay');
    const k = K(), avail = innerHeight / k - $('top').getBoundingClientRect().bottom / k - $('bar').getBoundingClientRect().height / k;
    const h = Math.min(L.hMax, Math.max(L.hMin, p.h || Math.round(avail * 0.5)));
    const w = Math.min(L.wMax, Math.max(L.wMin, p.w || 440));
    ov.style.setProperty('--mm-dock-h', h + 'px'); ov.style.setProperty('--mm-dock-w', w + 'px');
  }
  // 動画の大きさは段の高さから決める（タイトル行・ループ・ブックマークの見出しを引いた残り）。横幅を超えるときだけ横幅に合わせる
  function _fitDockVideo(){
    const body = $('dock-body'); const wrap = body.querySelector('.node-yt-div'); if (!wrap) return;
    // Drive の <video> は読み込めたら本当の縦横比で（v53.174。4:3 の枠に 16:9 の動画が入って上下が黒く小さく見えていた）
    const gv = wrap.querySelector('video'), real = gv && gv.videoWidth && gv.videoHeight ? gv.videoWidth / gv.videoHeight : 0;
    const ratio = real || (wrap.dataset.platform === 'gdrive' ? 4 / 3 : 16 / 9);
    const dock = $('dock'); let used = 0;
    if (!_dockSide()) used += dock.querySelector('.mm-dock-grip')?.offsetHeight || 0; // PC ではつまみは左の縁に重なるので高さを取らない
    used += dock.querySelector('.mm-dock-hd')?.offsetHeight || 0;
    // 下のループとブックマークの欄に、段の4割（最低150px）を残す。欄はその中だけでスクロールするので、どの高さでも下が切れない（v53.151）
    // 畳んで中身が少ないときは、そのぶん動画を大きくする（v53.154）
    const dl = document.getElementById('mm-dlist'); const need = dl ? [...dl.children].reduce((a, c) => a + c.offsetHeight, 0) + 22 : 150;
    // 一覧から見ているとき（PV）は見るのが目的なので動画を先に大きくし、下の欄は見出しの分だけ残す（中はスクロール。v53.173・オーナー「プレビュー画面がスマホだと小さすぎる」）
    const keep = _dockId === PV ? Math.min(Math.max(60, need), 76) : Math.min(Math.max(150, dock.clientHeight * 0.4), Math.max(60, need));
    const bw = body.clientWidth; const hMax = Math.max(90, dock.clientHeight - used - keep);
    const h = Math.min(hMax, bw / ratio), w = h * ratio;
    wrap.style.aspectRatio = 'auto'; wrap.style.height = Math.floor(h) + 'px'; wrap.style.width = Math.floor(w) + 'px'; wrap.style.margin = '0 auto';
  }
  function _wireDockGrip(){
    const g = $('dock').querySelector('.mm-dock-grip');
    g.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      const k = K(), side = _dockSide(), L = _dockLimits(), ov = $('overlay'), d = $('dock');
      const s0 = side ? e.clientX : e.clientY, v0 = side ? d.offsetWidth : d.offsetHeight; let v = v0;
      d.classList.add('mm-resizing');
      const mv = ev => { const dlt = ((side ? ev.clientX : ev.clientY) - s0) / k; // 上（PC は左）へ動かすと大きくなる
        v = Math.round(side ? Math.min(L.wMax, Math.max(L.wMin, v0 - dlt)) : Math.min(L.hMax, Math.max(L.hMin, v0 - dlt)));
        ov.style.setProperty(side ? '--mm-dock-w' : '--mm-dock-h', v + 'px'); _fitDockVideo(); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        d.classList.remove('mm-resizing');
        if (v !== v0){ const p = _dockPref(); p[side ? 'w' : 'h'] = v; try { localStorage.setItem(DOCK_KEY, JSON.stringify(p)); } catch (err) {} }
        if (_dockId) _focusNode(_dockId); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
  }
  // そのノードが見える所（再生の段の外）の真ん中に来るように動かす
  function _focusNode(id){
    const p = _pos[id], el = _els[id]; if (!p || !el) return;
    const { W, top, bot } = _area();
    _panX = W / 2 - (p.x + el.offsetWidth / 2) * _zoom; _panY = (top + bot) / 2 - (p.y + el.offsetHeight / 2) * _zoom;
    const w = $('world'); w.style.transition = 'transform .25s'; applyView(); setTimeout(() => { w.style.transition = ''; }, 260);
  }
  function _libVid(videoId){ return (window.videos || []).find(v => v.id === videoId || v.ytId === videoId); }
  // 動画パネルで開く。前後の動画は、このマップに付いている動画（既存のマップと同じ）
  function _openVP(id){
    const n = node(id); const v = n && _libVid(n.content?.videoId); if (!v || !window.openVPanel) return;
    const order = visible().concat(_nodes.map(x => x.id)).filter((x, i, a) => a.indexOf(x) === i);
    const list = order.map(x => node(x)).filter(x => x?.content?.type === 'video').map(x => _libVid(x.content.videoId)).filter((x, i, a) => x && a.indexOf(x) === i);
    window._noteVidList = list.length > 1 ? list : null;
    // 再生の段で鳴っている動画は止めてから開く（v53.152・オーナー「再生したまま動画パネルを呼ぶとマップの動画の音が鳴ったまま」）。
    // 同じ動画なら、段で見ていた位置から動画パネルで続ける（カードのプレビューの「開く」と同じ vpOpenAt）
    let t = 0;
    if (_dockId){ if (_dockId === id) t = window._fcVidKit?.time?.(id) || 0; _closeDock(); }
    if (t >= 1 && window.vpOpenAt) window.vpOpenAt(v.id, t); else window.openVPanel(v.id);
  }
  function openAttachment(id){
    const n = node(id); const c = n?.content; if (!c) return;
    if (c.type === 'video'){
      if (window._fcVidKit) return _openDock(id);
      if (_libVid(c.videoId) && window.openVPanel) return _openVP(id);
      // ライブラリに無い動画（URL で付けた等）は、横の窓で埋め込みを出す
      return _sheet(id, '🎬 ' + (c.title || n.name || '動画'), _embedHTML(c));
    }
    if (c.type === 'image') return _sheet(id, '🖼 ' + (n.name || '画像'), `<img class="mm-sh-img" src="${esc(c.src)}" alt="">`);
    if (c.type === 'text') return _sheet(id, '💬 ' + (n.name || 'テキスト'), `<div class="mm-sh-txt">${esc(c.text).replace(/\n/g, '<br>')}</div>`);
  }
  function _embedHTML(c){
    const raw = String(c.videoId || '').replace(/^yt-/, '').replace(/^gd-/, '');
    const p = c.platform || 'youtube';
    let src = '';
    if (p === 'youtube') src = `https://www.youtube.com/embed/${encodeURIComponent(c.ytId || raw)}?rel=0&playsinline=1`;
    else if (p === 'vimeo' || p === 'vm') src = `https://player.vimeo.com/video/${encodeURIComponent(raw)}${c.vmHash ? '?h=' + encodeURIComponent(c.vmHash) : ''}`;
    else if (p === 'gdrive') src = `https://drive.google.com/file/d/${encodeURIComponent(raw)}/preview`;
    return src ? `<div class="mm-sh-vid"><iframe src="${src}" allow="autoplay;fullscreen" allowfullscreen></iframe></div>` : '<div class="mm-sh-txt">この動画は開けません</div>';
  }
  // ── 動画の一覧（試作 v53.158・オーナー「動画のリストを出して、ドラッグドロップでノードに追加」・mock-mm-shelf.html の B）──
  // 一覧はフィルターの窓の「該当動画」の列と同じ部品（.uni-col-hdr / .uni-vc-row。CSS は unified-filter.js と共有）。
  // 絞り込みは今のフィルターの窓そのもの（uniOpenForNote の fresh・閉じたときの絞り込みを一覧に出す）。リストは今のリストの窓、ループは今のループ。
  // 書くのはマップ（ノード・線・abState）だけ。動画・リスト・ループのデータは読むだけ。↶ 1回で戻る。
  // 試作なので出すのは ?mmshelf=1 を付けて開いた端末（localStorage wk_mmShelfTrial・?mmshelf=0 で戻る）とオーナーだけ。
  const _shelfSide = () => matchMedia(_WIDE + ', (orientation:landscape) and (max-height:560px)').matches; // CSS の @media と同じ（右に出すか）
  const SHELF_TRIAL = 'wk_mmShelfTrial', SHELF_PREF = 'wk_mmShelf';
  try { const q = new URLSearchParams(location.search).get('mmshelf'); if (q === '1') localStorage.setItem(SHELF_TRIAL, '1'); else if (q === '0') localStorage.removeItem(SHELF_TRIAL); } catch (e) {}
  function _shelfOn(){ try { if (localStorage.getItem(SHELF_TRIAL) === '1') return true; } catch (e) {} return !!window.wkIsOwner?.(); }
  const _sh = { open: false, src: 'lib', list: null, flt: null, q: '', sort: 'addedAt', asc: false, opt: false };
  function _shPref(){ const d = { empty: 'float', onVid: 'child' }; try { return Object.assign(d, JSON.parse(localStorage.getItem(SHELF_PREF) || '{}')); } catch (e) { return d; } }
  function _shSetPref(k, v){ const p = _shPref(); p[k] = v; try { localStorage.setItem(SHELF_PREF, JSON.stringify(p)); } catch (e) {} _shRender(); }
  function _shToggle(){ if (_sh.open) _shClose(); else _shOpen(); }
  function _shOpen(){
    const k = K(); const ov = $('overlay');
    ov.style.setProperty('--mm-top-h', ($('top').getBoundingClientRect().bottom / k) + 'px');
    ov.style.setProperty('--mm-bar-h', (_compact() ? 0 : $('bar').getBoundingClientRect().height / k) + 'px'); ov.classList.toggle('mm-dside', _dockSide());
    window.uniEnsureCss?.(); // フィルターの窓の列と同じ見た目（CSS は unified-filter.js が持つ）
    _sh.open = true; ov.classList.add('mm-shelved'); $('shelf-btn').classList.add('on');
    _shRender();
    // 中心のテーマが一覧の後ろに隠れたら、見える所に収め直す
    requestAnimationFrame(() => { const el = _els[_tree.roots[0]]; if (!el) return; const k = K(), r = el.getBoundingClientRect(), { W, top, bot } = _area();
      if (r.right / k > W || r.bottom / k > bot || r.top / k < top || r.left / k < 0) fit(); });
  }
  function _shClose(quiet){
    if (!_sh.open && quiet) return;
    _sh.open = false; $('overlay')?.classList.remove('mm-shelved'); $('shelf-btn')?.classList.remove('on');
    if (_dockId === PV) _closeDock(quiet); // 一覧から見ていた動画は一覧と一緒に閉じる
  }
  const _shThumb = v => {
    const ytId = v.ytId || ((v.pt || v.src || 'youtube') === 'youtube' ? v.id : null);
    const gdId = (v.pt === 'gdrive' || String(v.id || '').startsWith('gd-')) ? String(v.id).replace(/^gd-/, '') : null;
    const src = ytId ? `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg` : gdId ? `https://drive.google.com/thumbnail?id=${gdId}&sz=w120` : (v.thumb || '');
    return src ? `<img src="${esc(src)}" loading="lazy" draggable="false" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:3px" onerror="this.remove()">` : `<span style="font-size:12px;color:var(--text3)">▶</span>`;
  };
  function _shBase(){
    if (_sh.src === 'drill') return [];
    let vs = _sh.src === 'list' ? (_sh.list ? _sh.list.vids : []) : (window.videos || []).filter(v => !v.archived);
    if (_sh.flt) vs = vs.filter(v => _sh.flt.ids.has(v.id));
    const q = _sh.q.trim();
    if (q){ if (window._parseQuery && window._matchQuery){ const pq = window._parseQuery(q); vs = vs.filter(v => window._matchQuery(v, pq, null)); }
      else { const w = q.toLowerCase(); vs = vs.filter(v => [v.title, v.channel || v.ch, v.pl].join(' ').toLowerCase().includes(w)); } }
    const key = _sh.sort, asc = _sh.asc;
    const val = v => key === 'title' ? String(v.title || '').toLowerCase() : (+v[key] || 0);
    return [...vs].sort((a, b) => { const x = val(a), y = val(b); return x < y ? (asc ? -1 : 1) : x > y ? (asc ? 1 : -1) : 0; });
  }
  function _shDrills(){
    let L = ((window.wkDrills?.picks || window.wkDrills?.list)?.() || []).filter(d => d && d.vid && _libVid(d.vid)); // Picks と同じ（ループと ★ のブックマーク・v53.175）
    if (_sh.dflt) L = L.filter(d => _sh.dflt.ids.has(d.id)); // Loop タブと同じフィルターの窓で絞った分（v53.162）
    const q = _sh.q.trim().toLowerCase();
    return q ? L.filter(d => [d.title, _libVid(d.vid)?.title].join(' ').toLowerCase().includes(q)) : L;
  }
  function _shRender(){
    const box = $('shelf'); if (!box || !_sh.open) return;
    if (_sh.flt && _sh.src !== 'drill') _sh.fltSrc = _sh.src; // この絞り込みがどちら（ライブラリ／リスト）のものか
    const P = _shPref(), MAX = 100;
    // 入口は上のタブと同じ呼び名・見た目（□ Library ／ ★ Picks・v53.175 オーナー「表記を統一」「デザインもおなじ」）。リストはその中で選ぶ
    const srcBtn = (k, l) => `<button class="tn-i${(k === 'drill') === (_sh.src === 'drill') ? ' active' : ''}" data-shsrc="${k}">${l}</button>`;
    let head = '', rows = '', total = 0;
    if (_sh.src === 'drill'){
      const L = _shDrills(); total = L.length;
      rows = L.slice(0, MAX).map(d => { const v = _libVid(d.vid);
        const mk = d.kind === 'star' ? `<span style="color:#c8831a;margin-right:4px">${'★'.repeat(d.star || 1)}</span>` : '';
        return `<div class="uni-vc-row uni-vc-row-nm mm-shr${_pvKey === 'd:' + d.id ? ' mm-shr-on' : ''}" data-drill="${esc(d.id)}" title="押すと見る・ドラッグでマップへ"><div class="uni-vc-thumb">${_shThumb(v)}</div><div class="uni-vc-info"><div class="uni-vc-title">${mk}<span data-user-text>${esc(d.title || v.title || '')}</span></div><div class="uni-vc-meta"><span data-user-text>${esc(v.title || '')}</span> · ${_fmtT(d.a)}–${_fmtT(d.b)}</div></div><button class="uni-vc-add-btn mm-shr-add" title="選んでいるノードに付ける">＋</button></div>`; }).join('');
    } else {
      const vs = _shBase(); total = vs.length;
      rows = vs.slice(0, MAX).map(v => `<div class="uni-vc-row uni-vc-row-nm mm-shr${_pvKey === 'v:' + v.id ? ' mm-shr-on' : ''}" data-vid="${esc(v.id)}" title="押すと見る・ドラッグでマップへ"><div class="uni-vc-thumb">${_shThumb(v)}</div><div class="uni-vc-info"><div class="uni-vc-title" data-user-text>${esc(v.title || '')}</div><div class="uni-vc-meta" data-user-text>${esc(v.channel || v.ch || '')}</div></div><button class="uni-vc-add-btn mm-shr-add" title="選んでいるノードに付ける">＋</button></div>`).join('');
      head += _sh.src === 'list' && _sh.list ? `<div class="mm-sf-chip"><span>リスト：<b data-user-text>${esc(_sh.list.name)}</b></span><button data-shact="list">リストを変える</button></div>`
        : `<div class="mm-sf-chip"><span>リスト：<b>マスター</b></span><button data-shact="list">リストを変える</button></div>`;
    }
    const sortSel = _sh.src === 'drill' ? '' : `<span style="display:flex;align-items:center;gap:2px"><select data-shsort="1">` +
      [['addedAt', '追加日'], ['title', '名前'], ['duration', '長さ'], ['playCount', '再生回数'], ['lastPlayed', '最近再生']].map(([k, l]) => `<option value="${k}"${_sh.sort === k ? ' selected' : ''}>${l}</option>`).join('') +
      `</select><button data-shact="dir">${_sh.asc ? '↑' : '↓'}</button></span>`;
    const notice = total > MAX ? `<div class="uni-vc-notice">上位${MAX}件を表示中（全${total}件）。検索・絞り込みで探せます</div>`
      : `<div class="uni-vc-notice uni-vc-notice-sm"><span>${total}件</span></div>`;
    const empty = _sh.src === 'list' && !_sh.list ? 'リストを選んでください' : _sh.src === 'drill' ? 'ループ・★ のブックマークがありません' : '一致する動画がありません';
    const opt = _sh.opt ? `<div class="mm-sf-opt">
      <div><b>空いた所に落としたとき</b>${_seg('shEmpty', P.empty, [['float', '独立したノード'], ['root', '中心のテーマの子']])}</div>
      <div><b>動画が付いたノードに落としたとき</b>${_seg('shOnVid', P.onVid, [['child', '子として足す'], ['replace', '動画を差し替える']])}</div>
      <p>動画の無いノードに落とすと、そのノードに付きます。試作の設定（この端末だけ）</p></div>` : '';
    const curF = _sh.src === 'drill' ? _sh.dflt : _sh.flt;
    const flt = `<button data-shact="flt" class="${curF ? 'on' : ''}" title="プレイリスト・タグなどで絞り込む（フィルターの窓）">🔍 絞り込み${curF ? '中' : ''}</button>` + (curF ? `<button data-shact="unflt" title="絞り込みを外す">✕</button>` : '');
    const st0 = _sh.top ? 0 : (box.querySelector('.uni-col-body')?.scrollTop || 0); _sh.top = false; // 描き直しても一覧のスクロール位置は変えない（見る・設定で描き直すたびに先頭へ戻っていた）
    box.innerHTML = `<div class="mm-sf-hd">${srcBtn('lib', '□ Library')}${srcBtn('drill', '★ Picks')}<span class="mm-sp"></span><button data-shact="opt" class="${_sh.opt ? 'on' : ''}" title="落としたときの動き">⚙</button><button data-shact="x" title="閉じる">✕</button></div>${opt}
      <div class="mm-sf-row"><input class="mm-sf-q" type="search" placeholder="${_sh.src === 'drill' ? 'ループ・★・動画の名前で探す' : 'タイトル・チャンネルで探す'}" value="${esc(_sh.q)}">${flt}</div>
      ${head}
      <div class="uni-col-hdr"><span>押すと見る・ドラッグでマップへ</span>${sortSel}</div>
      <div class="uni-col-body">${notice}${rows || `<div style="padding:20px;text-align:center;color:var(--text3);font-size:11px">${empty}</div>`}</div>`;
    const bd = box.querySelector('.uni-col-body'); if (bd && st0) bd.scrollTop = st0;
  }
  // 一覧の1件 → ノードに付ける形
  function _shItem(row){
    if (row.dataset.drill){ const id = row.dataset.drill, d = window.wkDrills?.item ? window.wkDrills.item(id) : (window.wkDrills?.list?.() || []).find(x => x.id === id); const v = d && _libVid(d.vid); if (!v) return null;
      const r = _vdToContent(_vdOfLib(v)); return r && { ...r, name: d.title || v.title || '', a: d.a, b: d.b }; }
    const v = _libVid(row.dataset.vid); if (!v) return null;
    const r = _vdToContent(_vdOfLib(v)); return r && { ...r, name: v.title || '' };
  }
  function _shApply(n, it){
    window._fcVidKit?.drop(n.id);
    n.content = it.content;
    const loop = it.a != null && it.b != null;
    _abState[n.id] = { a: loop ? it.a : null, b: loop ? it.b : null, looping: loop, activeTab: 'a', bookmarks: it.bms || [], abOpen: loop };
    if (!n.name) n.name = it.name;
  }
  function _shNew(it, pid, at, col){
    const n = _newNode(it.name); _shApply(n, it);
    if (pid != null){ const p = node(pid); if (p?.collapsed) delete p.collapsed; _newEdge(pid, n.id); }
    if (col > 0) n.col = col;
    if (isFree() && at){ n.fx = Math.round(at.x); n.fy = Math.round(at.y); _fresh.add(n.id); }
    return n;
  }
  // 落とした先ごとの動き（ノード・マス・空いた所）。一度の snap で ↶ 1回で戻る
  function _shDrop(it, t){
    const P = _shPref(); let n, msg;
    snap();
    if (t.kind === 'node'){ const tn = node(t.id); if (!tn) return;
      if (!tn.content){ _shApply(tn, it); n = tn; msg = `「${tn.name || '無題'}」に動画を付けました`; }
      else if (tn.content.type === 'video' && P.onVid === 'replace'){ _shApply(tn, it); n = tn; msg = `「${tn.name || '無題'}」の動画を差し替えました`; } // 名前はそのまま
      else { n = _shNew(it, tn.id); msg = `「${tn.name || '無題'}」の子に動画のノードを作りました`; } }
    else if (t.kind === 'cell'){ n = _shNew(it, t.hit.row, null, t.hit.j); msg = `マスに入れました：${node(t.hit.row)?.name || '無題'} × ${t.hit.g.labels[t.hit.j] || ''}`; }
    else { const root = P.empty === 'root' ? _tree.roots[0] : null;
      n = _shNew(it, root, t.at); msg = root != null ? `「${node(root)?.name || '無題'}」の子に動画のノードを作りました` : '動画のノードを作りました'; }
    _sel = n.id; changed(); render(); toast(msg + '（↶ で戻せます）');
    requestAnimationFrame(() => ensureVisible(n.id));
  }
  // 指・マウスの下が何か（ノード・マトリックスのマス・空いた所・マップの外）
  function _shTarget(x, y){
    const els = document.elementsFromPoint(x, y);
    if (!els.length || els[0].closest?.('#mm-shelf,#mm-top,#mm-bar,#mm-dock,#mm-set,#mm-sheet,#mm-menu,#mm-table')) return null;
    if (!els.some(e => e.id === 'mm-wrap')) return null;
    let t = els.map(e => e.closest?.('.mm-node')).find(Boolean)?.dataset.id || null;
    const hit = _gridHit('__shelf__', x, y);
    if (t && (lyOf(t) === 'matrix' || lyOf(parentOf(t)) === 'matrix') && hit) t = null; // 格子の題・行の見出しの上はマス（ノードのドラッグと同じ）
    if (t) return { kind: 'node', id: t };
    if (hit) return { kind: 'cell', hit };
    const k = K(); return { kind: 'empty', at: { x: (x / k - _panX) / _zoom - 20, y: (y / k - _panY) / _zoom - 15 } };
  }
  function _shCue(t, ev){
    Object.values(_els).forEach(e => e.classList.remove('mm-drop'));
    if (!t){ _dropCue(null, null); return; }
    if (t.kind === 'cell'){ _dropCue(null, t.hit, ev); _shTipFit(); return; }
    _dropCue(null, null);
    let tip = $('drop-tip'); if (!tip){ tip = document.createElement('div'); tip.id = 'mm-drop-tip'; $('wrap').appendChild(tip); }
    const P = _shPref(); let txt, cls = 'node';
    if (t.kind === 'node'){ _els[t.id]?.classList.add('mm-drop'); const tn = node(t.id), nm = tn?.name || '無題';
      txt = !tn?.content ? `「${nm}」に動画を付ける` : (tn.content.type === 'video' && P.onVid === 'replace') ? `「${nm}」の動画を差し替える` : `「${nm}」の子として作る`; }
    else { cls = 'new'; txt = P.empty === 'root' ? `「${node(_tree.roots[0])?.name || '無題'}」の子として作る` : 'ここに新しいノードを作る'; }
    tip.textContent = txt; tip.className = cls; tip.style.display = 'block';
    const k = K(), r = $('wrap').getBoundingClientRect(); tip.style.left = (ev.clientX - r.left) / k + 14 + 'px'; tip.style.top = (ev.clientY - r.top) / k + 16 + 'px';
    _shTipFit();
  }
  // 一言は画面の中に収める（指の右に置くと、右端のノードでは見切れた）
  function _shTipFit(){ const tip = $('drop-tip'); if (!tip || tip.style.display === 'none') return; const k = K(), W = $('wrap').getBoundingClientRect().width / k;
    const w = tip.offsetWidth, l = parseFloat(tip.style.left) || 0; if (l + w > W - 8) tip.style.left = Math.max(8, W - 8 - w) + 'px'; }
  let _shDragging = false, _shDropAt = 0;
  // 一覧の動画を見る（ノードは作らない）。同じ行をもう一度押すと閉じる。区間のあるループはその区間をループ
  function _shPreview(row){
    const key = row.dataset.drill ? 'd:' + row.dataset.drill : 'v:' + row.dataset.vid;
    if (_dockId === PV && _pvKey === key){ _closeDock(); return; }
    const it = _shItem(row); if (!it) return;
    if (_dockId) _closeDock(true);
    const loop = it.a != null && it.b != null;
    _pv = { id: PV, name: it.name, content: it.content }; _pvKey = key;
    _abState[PV] = { a: loop ? it.a : null, b: loop ? it.b : null, looping: loop, activeTab: 'a', bookmarks: it.bms || [], abOpen: false };
    _openDock(PV);
  }
  function _shWire(){
    $('shelf-btn').onclick = _shToggle;
    const box = $('shelf');
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-shact],[data-shsrc],[data-f]');
      if (e.target.closest('.mm-shr-add')){ const row = e.target.closest('.mm-shr'); const it = row && _shItem(row); if (!it) return;
        const id = node(_sel) ? _sel : _tree.roots[0]; _shDrop(it, { kind: 'node', id }); return; }
      const pr = !b && e.target.closest('.mm-shr');
      if (pr && Date.now() - _shDropAt > 400) return _shPreview(pr); // 行を押すと、マップの上の再生の段で見る（一覧は開いたまま）
      if (!b) return;
      if (b.dataset.f === 'shEmpty') return _shSetPref('empty', b.dataset.v);
      if (b.dataset.f === 'shOnVid') return _shSetPref('onVid', b.dataset.v);
      // Library は押すたびにリストの窓（マスター・カスタムリスト）。Picks はそのまま一覧（v53.175）
      if (b.dataset.shsrc){ _sh.top = true; if (b.dataset.shsrc === 'drill'){ _sh.src = 'drill'; _shRender(); } else _shPickList(); return; }
      const a = b.dataset.shact;
      if (a === 'x') _shClose(); else if (a === 'opt'){ _sh.opt = !_sh.opt; _shRender(); }
      else if (a === 'dir'){ _sh.asc = !_sh.asc; _shRender(); }
      else if (a === 'list') _shPickList(); else if (a === 'flt') _shFilter(); else if (a === 'unflt'){ if (_sh.src === 'drill') _sh.dflt = null; else _sh.flt = null; _shRender(); }
    });
    box.addEventListener('change', e => { if (e.target.dataset.shsort){ _sh.sort = e.target.value; _shRender(); } });
    box.addEventListener('input', e => { if (!e.target.classList.contains('mm-sf-q')) return; _sh.q = e.target.value; _sh.top = true;
      const pos = e.target.selectionStart; _shRender(); const i = box.querySelector('.mm-sf-q'); if (i){ i.focus(); try { i.setSelectionRange(pos, pos); } catch (er) {} } });
    box.addEventListener('contextmenu', e => { if (e.target.closest('.mm-shr')) e.preventDefault(); });
    // ドラッグ: マウスは少し動かしたら、指は長押し（0.3秒）してから。長押しの前に動かしたら一覧のスクロール
    box.addEventListener('pointerdown', e => {
      const row = e.target.closest('.mm-shr'); if (!row || e.target.closest('.mm-shr-add') || e.button > 0) return;
      const mouse = e.pointerType === 'mouse'; const sx = e.clientX, sy = e.clientY;
      let drag = false, ghost = null, tgt = null, timer = null, last = e;
      const start = () => { const it = _shItem(row); if (!it) return end(); drag = true; _shDragging = true; row.classList.add('mm-shr-src');
        ghost = document.createElement('div'); ghost.id = 'mm-shg'; ghost.innerHTML = `<div class="uni-vc-thumb">${row.querySelector('.uni-vc-thumb').innerHTML}</div><span data-user-text>${esc(it.name)}</span>`;
        document.body.appendChild(ghost); ghost._it = it; place(last); navigator.vibrate?.(15); };
      // 手元の札は指の左上（指の下と右下の一言を隠さない）
      const place = ev => { if (!ghost) return; const k = K(); ghost.style.left = Math.max(4, ev.clientX / k - ghost.offsetWidth - 10) + 'px'; ghost.style.top = Math.max(4, ev.clientY / k - ghost.offsetHeight - 14) + 'px'; };
      const move = ev => { last = ev;
        if (!drag){ if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8){ if (mouse) start(); else end(); } return; }
        ev.preventDefault(); place(ev); tgt = _shTarget(ev.clientX, ev.clientY); _shCue(tgt, ev); };
      // 指: ドラッグ中にブラウザが指をスクロールに取って pointercancel を送ることがある。そのときも touch の動きで続け、指を離した所に落とす（v53.167）
      const tm = ev => { if (!drag) return; ev.preventDefault(); const t = ev.touches && ev.touches[0]; if (!t) return;
        last = { clientX: t.clientX, clientY: t.clientY }; place(last); tgt = _shTarget(t.clientX, t.clientY); _shCue(tgt, last); };
      const te = () => { if (drag) end({ type: 'pointerup', clientX: last.clientX, clientY: last.clientY }); };
      const end = ev => { clearTimeout(timer);
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('touchmove', tm); removeEventListener('touchend', te); removeEventListener('touchcancel', te);
        const it = ghost?._it; ghost?.remove(); row.classList.remove('mm-shr-src'); _shCue(null); _shDragging = false; if (drag) _shDropAt = Date.now();
        if (drag && ev && ev.type === 'pointerup' && it){ const t = _shTarget(ev.clientX, ev.clientY); if (t) _shDrop(it, t); }
        drag = false; };
      const up = ev => { if (ev.type === 'pointercancel' && drag && !mouse) return; end(ev); }; // 指のドラッグ中の cancel は touchend で落とす
      addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
      addEventListener('touchmove', tm, { passive: false }); addEventListener('touchend', te); addEventListener('touchcancel', te);
      if (!mouse) timer = setTimeout(start, 300);
    });
  }
  // リストは今のリストの窓で選ぶ（ライブラリと同じ窓・選ぶだけの形）
  // Library: リストの窓（ライブラリと同じ・マスターの行つき）。マスターを選ぶとそのままフィルターの窓（3000本あるので絞ってから選ぶ・v53.175）
  function _shPickList(){
    if (!window.cvOpenViewPickerFor){ toast('リストの選択画面を開けませんでした'); return; }
    window.cvOpenViewPickerFor(vid => {
      if (vid === '__master__'){ _sh.top = true; if (_sh.src !== 'lib'){ _sh.src = 'lib'; _sh.list = null; if (_sh.fltSrc !== 'lib') _sh.flt = null; } _shRender(); _shFilter(); return; }
      const view = (window._cvGetViews?.() || []).find(v => v && v.id === vid); if (!view) return;
      const vids = (window._cvViewVideos?.(view) || []).filter(v => !v.archived);
      const ds = window._cvDynSnap?.(view); // 条件で作ったリスト＝保存した絞り込み（ライブラリと同じ・v53.162）: 範囲は全部の動画、条件は絞り込みとして掛ける＝窓で変えられる
      _sh.list = { id: vid, name: view.label || view.name || '', dyn: !!ds, vids: ds ? (window.videos || []).filter(v => !v.archived) : vids };
      _sh.flt = ds ? { snap: ds.snap, q: ds.q, ids: new Set(vids.map(v => v.id)) } : null; _sh.src = 'list'; _sh.top = true; _shRender(); },
      { master: true, cur: _sh.src === 'list' && _sh.list ? _sh.list.id : null });
  }
  // 絞り込みは今のフィルターの窓。閉じたときの絞り込み（該当動画）を一覧に出す。ライブラリの絞り込みは持ち込まず、閉じたら戻す（fresh）
  function _shFilter(){
    if (_sh.src === 'drill'){ // ループは Loop タブと同じフィルターの窓（v53.162）。Loop タブの絞り込みは閉じたら元のまま
      if (!window.wkDrillFilterFor){ toast('ループのフィルターの窓を開けませんでした'); return; }
      const set = (ids, on, snap) => { _sh.dflt = on ? { snap: snap || _sh.dflt?.snap || null, ids: new Set(ids || []) } : null; _shRender(); };
      window.wkDrillFilterFor({ picks: true, preset: _sh.dflt ? _sh.dflt.snap : null, onChange: (ids, on) => set(ids, on), onClose: (ids, snap, on) => set(ids, on, snap) });
      return;
    }
    if (!window.uniOpenForNote){ toast('フィルターの窓を開けませんでした'); return; }
    window._notesFcVideoCallback = () => { window.uniClose?.(); }; // 窓の中で動画を押したら閉じて一覧へ
    const scope = _sh.src === 'list' ? (_sh.list ? _sh.list.vids : []) : null;
    // 窓で絞るたびに、一覧もその場で合わせる（v53.161・オーナー「タグの UI で絞った一番右の列のものが、右のリストに表示される」）
    const q0 = _sh.flt?.q || '';
    const onChange = (vids, on) => { _sh.flt = on ? { snap: _sh.flt?.snap || null, q: q0, ids: new Set((vids || []).map(v => v.id)) } : null; _shRender(); };
    window.uniOpenForNote('__fc__', { fresh: true, scope, preset: _sh.flt ? _sh.flt.snap : null, q: q0, onChange, onClose: (vids, snap, on) => {
      window._notesFcVideoCallback = null;
      _sh.flt = on ? { snap, q: q0, ids: new Set((vids || []).map(v => v.id)) } : null; _shRender(); } });
  }
  function _sheet(id, title, html, noRemove){
    $('sheet').dataset.id = id; $('sh-title').textContent = title; $('sh-body').innerHTML = html;
    $('sh-remove').style.display = noRemove ? 'none' : '';
    $('sheet').classList.add('open');
  }
})();
