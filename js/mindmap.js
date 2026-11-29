// mindmap.js — ノートの「マインドマップ」ブロックの全画面エディタ（v53.091・オーナー決定 mock-mindmap.html）
//
// 入口: window.mmOpenEditor(mapData, onSave)。flowchart.js の fcOpenEditor が mapData.mode==='mind' のときだけ呼ぶ。
//
// データの形は今のマップ（flowchart.js）と同じ: { name, nodes, edges, abState, mode:'mind' }
//   nodes: [{ id:'nN', x, y, name, collapsed?, content? }]  content は今のマップと同じ（{type:'video',...} / {type:'image',src}）
//   edges: [{ id:'eN', from, to, label:'' }]  親 → 子。木の形は edges から組み立てる（子の順番＝edges の並び）
//   x, y は自動で並べた位置を書いておく（前の版のアプリで開いたときも同じ形に見えるように）
// 守ること:
//   - 受け取った nodes / edges のうち、木に入らないもの（親が2つある線・見つからない端の線など）も消さずにそのまま返す。
//   - abState・知らない欄は触らずに返す。
//   - 動画は「付ける」だけ。動画のデータ（v.*）には書かない。再生は今までの動画パネル（openVPanel）で開く。
(function(){
  'use strict';
  const HG = 46, VG = 12, ROOT_GAP = 60;
  let _nodes = [], _edges = [], _abState = {}, _name = '', _onSave = null;
  let _sel = null, _editing = null, _newIds = new Set();
  let _layout = 'right';
  let _past = [], _future = [];
  let _panX = 0, _panY = 0, _zoom = 1;
  let _els = {}, _pos = {};
  let _saveTimer = null, _dirty = false, _wired = false;
  let _nc = 0, _ec = 0;
  let _tree = null; // { kids:{id:[ids]}, parent:{id:id}, roots:[ids] }
  // ノードの大きさが変わったら並べ直す（動画を ▶ でその場に開いた・閉じた・メモを開いた等）
  let _roRaf = 0;
  const _ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (_roRaf) return; _roRaf = requestAnimationFrame(() => { _roRaf = 0; if (isOpen()) doLayout(); });
  }) : null;

  const $ = id => document.getElementById('mm-' + id);
  const K = () => (window.wkZoomK ? window.wkZoomK() : 1);
  const esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const node = id => _nodes.find(n => n.id === id);
  const isOpen = () => $('overlay')?.classList.contains('open');
  function toast(t){ (window.toast || window.showToast)?.(t); }

  // ── 木 ────────────────────────────────────────────────────
  function buildTree(){
    const ids = new Set(_nodes.map(n => n.id));
    const kids = {}, parent = {};
    _nodes.forEach(n => { kids[n.id] = []; });
    _edges.forEach(e => {
      if (!ids.has(e.from) || !ids.has(e.to) || e.from === e.to) return;
      if (parent[e.to] != null) return; // 親が2つある線は木に使わない（データには残す）
      // 輪にならないか
      for (let p = e.from; p != null; p = parent[p]) if (p === e.to) return;
      parent[e.to] = e.from; kids[e.from].push(e.to);
    });
    const roots = _nodes.filter(n => parent[n.id] == null).map(n => n.id);
    _tree = { kids, parent, roots };
  }
  const kidsOf = id => _tree.kids[id] || [];
  const parentOf = id => _tree.parent[id];
  function isDesc(a, b){ for (let p = parentOf(a); p != null; p = parentOf(p)) if (p === b) return true; return false; }
  function descCount(id){ return kidsOf(id).reduce((a, c) => a + 1 + descCount(c), 0); }
  function treeEdge(from, to){ return _edges.find(e => e.from === from && e.to === to); }

  // ── 保存 ──────────────────────────────────────────────────
  function _out(){
    return {
      name: _name,
      nodes: JSON.parse(JSON.stringify(_nodes)),
      edges: JSON.parse(JSON.stringify(_edges)),
      abState: JSON.parse(JSON.stringify(_abState)),
    };
  }
  function changed(){ _dirty = true; clearTimeout(_saveTimer); _saveTimer = setTimeout(save, 2000); }
  function save(){ clearTimeout(_saveTimer); _saveTimer = null; if (!_dirty || !_onSave) return; _dirty = false; _writePositions(); _onSave(_out()); }
  // 前の版のアプリ（自由配置のマップ）で開いても同じ形に見えるよう、並べた位置を x, y に書く
  function _writePositions(){ _nodes.forEach(n => { const p = _pos[n.id]; if (p){ n.x = Math.round(p.x); n.y = Math.round(p.y); } }); }

  // ── 元に戻す ──────────────────────────────────────────────
  const snapState = () => JSON.stringify({ n: _nodes, e: _edges, s: _sel });
  function snap(){ _past.push(snapState()); if (_past.length > 200) _past.shift(); _future = []; syncUndo(); }
  function restore(s){ const o = JSON.parse(s); _nodes = o.n; _edges = o.e; _sel = o.s; }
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
    _nc = Math.max(0, ..._nodes.map(n => parseInt(String(n.id).replace(/^n/, '')) || 0));
    _ec = Math.max(0, ..._edges.map(e => parseInt(String(e.id).replace(/^e/, '')) || 0));
    _past = []; _future = []; _dirty = false; _newIds = new Set(); _editing = null;
    let fresh = false;
    if (!_nodes.length){ _nodes.push({ id: 'n' + (++_nc), x: 0, y: 0, name: '中心のテーマ' }); fresh = true; }
    buildTree();
    _sel = _tree.roots[0];
    Object.values(_els).forEach(el => { _ro?.unobserve(el); el.remove(); }); _els = {};
    $('title').textContent = _name;
    $('overlay').classList.add('open');
    syncUndo();
    render();
    requestAnimationFrame(() => { fit(); if (fresh) startEdit(_sel); });
  };
  function close(){
    endEdit();
    window._fcVidKit?.unbind();   // 再生を止め、待っているループ・ブックマークの変更をこちらへ知らせてから外す
    save();
    $('overlay').classList.remove('open');
    $('sheet').classList.remove('open');
    window._notesFcVideoCallback = null;
  }

  // ── 画面 ──────────────────────────────────────────────────
  function _ensureOverlay(){
    if (document.getElementById('mm-overlay')) return;
    const o = document.createElement('div');
    o.id = 'mm-overlay';
    o.innerHTML = `
<div id="mm-top">
  <button id="mm-back">← 戻る</button>
  <span id="mm-title" contenteditable="true" spellcheck="false" data-user-text></span>
  <span class="mm-seg"><button id="mm-ly-right" class="on" title="右へ広げる">右へ</button><button id="mm-ly-both" title="左右へ広げる">左右へ</button></span>
  <span class="mm-sp"></span>
  <button id="mm-undo" title="元に戻す（⌘/Ctrl+Z）">↶</button>
  <button id="mm-redo" title="やり直す（⌘/Ctrl+Shift+Z）">↷</button>
  <button id="mm-fit">全体を表示</button>
</div>
<div id="mm-wrap"><div id="mm-world"><svg id="mm-edges"></svg></div></div>
<div id="mm-hint"><span class="mm-pc"><b>Tab</b> 子を作る　<b>Enter</b> 兄弟を作る　<b>Shift+Enter</b> 改行　<b>Esc</b> 入力を終える　<b>矢印</b> 移動　<b>Space</b> 名前を直す　<b>Delete</b> 枝ごと消す</span><span class="mm-touch">押して選ぶ → もう一度押すと名前を直す</span>　ドラッグで別のノードの下へ付け替え</div>
<div id="mm-bar">
  <button id="mm-k-child">＋ 子</button>
  <button id="mm-k-sib">＋ 兄弟</button>
  <button id="mm-k-edit">✎ 名前</button>
  <button id="mm-k-vid">🎬 動画</button>
  <button id="mm-k-img">🖼 画像</button>
  <button id="mm-k-del">削除</button>
</div>
<div id="mm-sheet">
  <div class="mm-sh-hd"><b id="mm-sh-title" data-user-text></b><button id="mm-sh-close">閉じる</button></div>
  <div id="mm-sh-body"></div>
  <button id="mm-sh-remove">このノードから外す</button>
</div>
<input type="file" id="mm-img-file" accept="image/*" style="display:none">`;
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
    $('undo').onclick = undo; $('redo').onclick = redo; $('fit').onclick = fit;
    const bar = (id, fn) => { const b = $(id); b.addEventListener('pointerdown', e => e.preventDefault());
      b.addEventListener('click', () => { const k = _editing ? endEdit() : _sel; const t = (k && node(k)) ? k : (node(_sel) ? _sel : null); if (t) fn(t); }); };
    bar('k-child', addChild); bar('k-sib', addSibling); bar('k-edit', startEdit); bar('k-del', removeNode);
    bar('k-vid', pickVideo); bar('k-img', pickImage);
    $('sh-close').onclick = () => $('sheet').classList.remove('open');
    $('sh-remove').onclick = () => { const id = $('sheet').dataset.id; const n = node(id); if (!n) return; snap(); delete n.content; changed(); $('sheet').classList.remove('open'); render(); };
    $('img-file').addEventListener('change', e => {
      const f = e.target.files[0]; const id = $('img-file').dataset.id; e.target.value = ''; if (!f || !node(id)) return;
      const r = new FileReader(); r.onload = async ev => { const src = await _compress(ev.target.result); const n = node(id); if (!n) return; snap(); n.content = { type: 'image', src }; changed(); render(); toast('画像を付けました'); }; r.readAsDataURL(f);
    });

    const wrap = $('wrap');
    wrap.addEventListener('pointerdown', e => {
      if (e.target.closest('.mm-node')) return;
      if (_editing) endEdit();
      const k = K(); const sx = e.clientX / k - _panX, sy = e.clientY / k - _panY;
      wrap.classList.add('panning');
      const mv = ev => { _panX = ev.clientX / k - sx; _panY = ev.clientY / k - sy; applyView(); };
      const up = () => { wrap.classList.remove('panning'); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    wrap.addEventListener('wheel', e => {
      e.preventDefault(); const k = K();
      if (e.ctrlKey || e.metaKey){
        const cx = e.clientX / k, cy = e.clientY / k;
        const z = Math.max(.3, Math.min(2, _zoom * Math.exp(-e.deltaY * .01)));
        _panX = cx - (cx - _panX) * z / _zoom; _panY = cy - (cy - _panY) * z / _zoom; _zoom = z;
      } else { _panX -= e.deltaX / k; _panY -= e.deltaY / k; }
      applyView();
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
    addEventListener('pagehide', () => { if (isOpen()){ endEdit(true); save(); } });
  }

  function setLayout(l){ _layout = l; $('ly-right').classList.toggle('on', l === 'right'); $('ly-both').classList.toggle('on', l === 'both'); doLayout(); setTimeout(fit, 220); }

  // ── 描画 ──────────────────────────────────────────────────
  function visible(){
    const out = [], seen = new Set();
    const walk = id => { if (seen.has(id)) return; seen.add(id); out.push(id); const n = node(id); if (!n?.collapsed) kidsOf(id).forEach(walk); };
    _tree.roots.forEach(walk);
    return out;
  }
  function render(){
    buildTree();
    if (_sel && !node(_sel)) _sel = _tree.roots[0];
    const world = $('world');
    const vis = new Set(visible());
    const kit = window._fcVidKit;
    if (kit) kit.bind(_nodes, _abState, changed); // 動画の部品（flowchart.js）にいまの配列を渡す。ループ・ブックマークの変更はこちらの保存に乗る
    Object.keys(_els).forEach(id => { if (!vis.has(id)){ kit?.drop(id); _ro?.unobserve(_els[id]); _els[id].remove(); delete _els[id]; } });
    vis.forEach(id => {
      let el = _els[id];
      if (!el){ el = document.createElement('div'); el.className = 'mm-node mm-notrans'; el.dataset.id = id;
        el.innerHTML = '<div class="mm-main"></div><div class="mm-vid-slot"></div>';
        world.appendChild(el); _els[id] = el; _wireNode(el); _ro?.observe(el); }
      if (_editing === id) return;
      const n = node(id);
      const c = n.content;
      const isVid = c?.type === 'video' && c.videoId;
      // 動画は既存のマップと同じ部品（サムネ・タイトル・▶ でその場に開く再生・ループ・ブックマーク・📝）。
      // 同じ動画のままなら作り直さない（作り直すと再生が止まる）
      const slot = el.querySelector('.mm-vid-slot');
      const vkey = isVid && kit ? String(c.videoId) : '';
      if (slot.dataset.vkey !== vkey){
        kit?.drop(id); slot.dataset.vkey = vkey; slot.innerHTML = '';
        if (vkey){ const w = document.createElement('div'); w.className = 'fc-node vid-node'; w.id = 'fc-node-' + id; w.innerHTML = kit.html(n); slot.appendChild(w); kit.wire(w, n); }
      }
      el.classList.toggle('has-vid', !!vkey);
      let badge = '';
      if (isVid && !kit) badge = '<span class="mm-badge v" data-att="1" title="動画を開く">🎬</span>';
      else if (c?.type === 'image' && c.src) badge = '<span class="mm-badge i" data-att="1" title="画像を開く">🖼</span>';
      else if (c?.type === 'text' && c.text) badge = '<span class="mm-badge t" data-att="1" title="テキストを開く">💬</span>';
      const kc = kidsOf(id).length;
      el.querySelector('.mm-main').innerHTML = `<span class="mm-lbl" data-user-text>${esc(n.name)}</span>${badge}` +
        (kc ? `<button class="mm-fold${n.collapsed ? ' closed' : ''}" data-fold="1">${n.collapsed ? '+' + descCount(id) : '−'}</button>` : '');
      el.classList.toggle('root', _tree.roots[0] === id);
    });
    Object.keys(_els).forEach(id => _els[id].classList.toggle('sel', id === _sel));
    doLayout();
  }
  function doLayout(){
    const sz = {};
    Object.keys(_els).forEach(id => { sz[id] = { w: _els[id].offsetWidth, h: _els[id].offsetHeight }; });
    const memo = {};
    const subH = id => { if (memo[id] != null) return memo[id]; const n = node(id); let h = sz[id]?.h || 30;
      const ks = n?.collapsed ? [] : kidsOf(id).filter(k => sz[k]);
      if (ks.length){ const c = ks.reduce((a, k) => a + subH(k), 0) + VG * (ks.length - 1); h = Math.max(h, c); }
      return memo[id] = h; };
    const pos = {};
    const place = (id, ax, cy, dir) => { const s = sz[id]; const x = dir > 0 ? ax : ax - s.w; pos[id] = { x, y: cy - s.h / 2, side: dir };
      const n = node(id); if (n.collapsed) return; const ks = kidsOf(id).filter(k => sz[k]); if (ks.length) kids(ks, dir > 0 ? x + s.w + HG : x - HG, cy, dir); };
    const kids = (list, ax, cy, dir) => { const tot = list.reduce((a, k) => a + subH(k), 0) + VG * (list.length - 1); let y = cy - tot / 2;
      list.forEach(k => { const h = subH(k); place(k, ax, y + h / 2, dir); y += h + VG; }); };
    let baseY = 0;
    _tree.roots.forEach((rid, ri) => {
      if (!sz[rid]) return;
      const r = sz[rid]; const n = node(rid);
      const ks = n.collapsed ? [] : kidsOf(rid).filter(k => sz[k]);
      let R = ks, L = [];
      if (_layout === 'both' && ri === 0){
        const tot = ks.reduce((a, k) => a + subH(k), 0); let acc = 0; R = []; L = [];
        ks.forEach(k => { if (acc < tot / 2 || !R.length){ R.push(k); acc += subH(k); } else L.push(k); });
      }
      const hR = R.reduce((a, k) => a + subH(k), 0) + VG * Math.max(0, R.length - 1);
      const hL = L.reduce((a, k) => a + subH(k), 0) + VG * Math.max(0, L.length - 1);
      const half = Math.max(r.h, hR, hL) / 2;
      const cy = ri === 0 ? 0 : baseY + half;
      pos[rid] = { x: -r.w / 2, y: cy - r.h / 2, side: 0 };
      if (R.length) kids(R, r.w / 2 + HG, cy, 1);
      if (L.length) kids(L, -r.w / 2 - HG, cy, -1);
      baseY = cy + half + ROOT_GAP;
    });
    _pos = pos;
    Object.keys(_els).forEach(id => { const p = pos[id]; if (!p) return; const el = _els[id];
      if (!el.classList.contains('mm-dragging')) el.style.transform = `translate(${p.x}px,${p.y}px)`;
      const f = el.querySelector('.mm-fold'); if (f){ f.classList.toggle('l', p.side < 0); f.classList.toggle('r', p.side >= 0); }
      requestAnimationFrame(() => el.classList.remove('mm-notrans')); });
    let d = '';
    Object.keys(pos).forEach(id => { const pid = parentOf(id); if (pid == null || !pos[pid]) return;
      const p = pos[pid], c = pos[id], ps = sz[pid], cs = sz[id], right = c.side > 0;
      const x1 = right ? p.x + ps.w : p.x, y1 = p.y + ps.h / 2, x2 = right ? c.x : c.x + cs.w, y2 = c.y + cs.h / 2, mx = (x1 + x2) / 2;
      d += `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2} `; });
    $('edges').innerHTML = `<path d="${d}"/>`;
  }
  function applyView(){ $('world').style.transform = `translate(${_panX}px,${_panY}px) scale(${_zoom})`; }
  function _area(){ const k = K(); const top = $('top').getBoundingClientRect().bottom / k, bot = $('bar').getBoundingClientRect().top / k; return { W: innerWidth / k, top, bot }; }
  function fit(){
    const ids = Object.keys(_pos); if (!ids.length) return;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    ids.forEach(id => { const p = _pos[id], el = _els[id]; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + el.offsetWidth); y1 = Math.max(y1, p.y + el.offsetHeight); });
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
  function select(id){ _sel = id; Object.keys(_els).forEach(k => _els[k].classList.toggle('sel', k === id)); }
  function _newNode(name){ const n = { id: 'n' + (++_nc), x: 0, y: 0, name: name || '' }; _nodes.push(n); return n; }
  function _newEdge(from, to, atIndex){ const e = { id: 'e' + (++_ec), from, to, label: '' }; if (atIndex == null) _edges.push(e); else _edges.splice(atIndex, 0, e); }
  function addChild(pid){
    snap(); const p = node(pid); if (p.collapsed) p.collapsed = false;
    const n = _newNode(''); _newEdge(pid, n.id); _newIds.add(n.id); _sel = n.id; changed(); render(); startEdit(n.id);
  }
  function addSibling(id){
    const pid = parentOf(id); if (pid == null) return addChild(id);
    snap(); const n = _newNode(''); const e = treeEdge(pid, id);
    _newEdge(pid, n.id, e ? _edges.indexOf(e) + 1 : null); _newIds.add(n.id); _sel = n.id; changed(); render(); startEdit(n.id);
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
  function reparent(id, to){
    if (id === to || isDesc(to, id) || parentOf(id) === to || _tree.roots[0] === id) return false;
    snap();
    const old = parentOf(id); if (old != null){ const e = treeEdge(old, id); if (e) _edges.splice(_edges.indexOf(e), 1); }
    _newEdge(to, id); const t = node(to); if (t.collapsed) t.collapsed = false;
    _sel = id; changed(); render(); return true;
  }

  // ── 名前の入力 ────────────────────────────────────────────
  function startEdit(id){
    const el = _els[id]; if (!el) return;
    if (_editing && _editing !== id) endEdit();
    _editing = id; select(id);
    const lbl = el.querySelector('.mm-lbl');
    lbl.contentEditable = 'true'; lbl.focus();
    const r = document.createRange(); r.selectNodeContents(lbl); if (_newIds.has(id)) r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    lbl.oninput = () => doLayout();
    lbl.onkeydown = e => {
      if (e.isComposing || e.keyCode === 229) return; // 日本語の変換中は何もしない
      if (e.key === 'Escape'){ e.preventDefault(); endEdit(); }
      else if (e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); const k = endEdit(); if (k) addSibling(k); }
      else if (e.key === 'Tab'){ e.preventDefault(); const k = endEdit(); if (k) addChild(k); }
      e.stopPropagation();
    };
    lbl.onpaste = e => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, t); };
    lbl.onblur = () => { if (_editing === id) endEdit(); };
    ensureVisible(id);
  }
  // 入力を終える。残ったノードの id を返す（作ったばかりで空のまま抜けたノードは消して null）
  function endEdit(silent){
    const id = _editing; if (!id) return null; _editing = null;
    const el = _els[id]; const lbl = el?.querySelector('.mm-lbl');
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
    if (!silent) render();
    return id;
  }

  // ── ノードの指の動き ──────────────────────────────────────
  function _wireNode(el){
    el.addEventListener('pointerdown', e => {
      const id = el.dataset.id;
      if (_editing === id) return;
      if (e.target.closest('[data-fold],[data-att]')){ e.stopPropagation(); return; }
      if (e.target.closest('.mm-vid-slot')){ e.stopPropagation(); if (_editing) endEdit(); select(id); return; } // 動画の部分は既存の部品の操作（▶・📝・ループ・ブックマーク）
      e.stopPropagation();
      if (_editing) endEdit();
      const k = K(); const wasSel = _sel === id; const sx = e.clientX, sy = e.clientY; const p0 = _pos[id];
      let drag = false, target = null;
      const move = ev => {
        const dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k;
        if (!drag && Math.hypot(dx, dy) > 6 && _tree.roots[0] !== id && p0){ drag = true; el.classList.add('mm-dragging'); }
        if (!drag) return;
        el.style.transform = `translate(${p0.x + dx / _zoom}px,${p0.y + dy / _zoom}px)`;
        const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.mm-node');
        const t = under && under !== el ? under.dataset.id : null;
        if (target && _els[target]) _els[target].classList.remove('mm-drop');
        target = (t && t !== id && !isDesc(t, id)) ? t : null;
        if (target) _els[target].classList.add('mm-drop');
      };
      const up = ev => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        if (drag){
          el.classList.remove('mm-dragging');
          if (target){ _els[target]?.classList.remove('mm-drop'); if (reparent(id, target)) toast(`「${node(target)?.name || '無題'}」の下に移しました`); else doLayout(); }
          else doLayout();
          return;
        }
        if (ev.type === 'pointercancel') return;
        if (wasSel) startEdit(id); else select(id);
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    el.addEventListener('click', e => {
      const id = el.dataset.id;
      if (e.target.closest('[data-fold]')){ const n = node(id); snap(); n.collapsed = !n.collapsed; if (!n.collapsed) delete n.collapsed; changed(); render(); return; }
      if (e.target.closest('[data-att]')){ select(id); openAttachment(id); }
    });
    el.addEventListener('dblclick', e => { const id = el.dataset.id; if (_editing !== id && !e.target.closest('[data-fold],[data-att],.mm-vid-slot')) startEdit(id); });
    // 動画の ⋮ は、自由配置のマップのメニュー（このエディタの外）ではなく、ここのメニューを出す
    el.addEventListener('click', e => {
      const b = e.target.closest('.mm-vid-slot .node-menu-btn'); if (!b) return;
      e.stopPropagation(); e.preventDefault(); _vidMenu(el.dataset.id, b);
    }, true);
  }

  // ── キー ──────────────────────────────────────────────────
  function _onKey(e){
    if (!isOpen() || _editing) return;
    if (window.openVPanelId) return; // 動画パネルを上に開いている間は触らない
    const t = e.target; if (t && (t.closest?.('input,textarea,select,[contenteditable="true"],.mm-vid-slot,#mm-menu'))) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z'){ e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y'){ e.preventDefault(); redo(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape'){ if ($('sheet').classList.contains('open')){ $('sheet').classList.remove('open'); e.preventDefault(); } return; }
    const n = node(_sel); if (!n) return;
    const side = _pos[_sel]?.side || 1, isRoot = parentOf(_sel) == null;
    const toChild = dir => { const n2 = node(_sel);
      const ks = kidsOf(_sel).filter(k => !isRoot || ((_pos[k]?.side || 1) === dir) || n2.collapsed);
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
    if (_sel) ensureVisible(_sel);
  }

  // ── 動画・画像 ────────────────────────────────────────────
  function pickVideo(id){
    const n = node(id); if (!n) return; // すでに付いていれば置き換える（↶ で戻せる）
    if (!window.uniOpenForNote){ toast('動画の選択画面を開けませんでした'); return; }
    window._notesFcVideoCallback = function(vd){
      window.uniClose?.();
      const nn = node(id); if (!nn) return;
      const platform = vd?.platform || 'youtube';
      const storeId = platform === 'youtube' ? (vd?.ytId || vd?.videoId) : vd?.videoId;
      if (!storeId) return;
      snap();
      window._fcVidKit?.drop(id);
      nn.content = { type: 'video', videoId: storeId, platform, ytId: vd?.ytId || undefined, vmHash: vd?.vmHash || undefined, title: vd?.title || '', channel: vd?.channel || '' };
      // 既存のマップと同じく、ライブラリのブックマークを持ってくる（ループ・ブックマークの欄に出る）
      const bms = (vd?.bookmarks || []).map(b => { const o = { label: b.label || '', a: b.time ?? b.a ?? 0 }; const end = b.endTime ?? b.b; if (end != null) o.b = end; return o; });
      _abState[id] = { a: null, b: null, looping: false, activeTab: 'a', bookmarks: bms, abOpen: false };
      if (!nn.name) nn.name = vd?.title || '';
      changed(); render(); toast('動画を付けました');
    };
    window.uniOpenForNote('__fc__');
  }
  function pickImage(id){
    const n = node(id); if (!n) return;
    const f = $('img-file'); f.dataset.id = id; f.click();
  }
  function _vidMenu(id, btn){
    let m = document.getElementById('mm-menu');
    if (!m){ m = document.createElement('div'); m.id = 'mm-menu'; $('overlay').appendChild(m);
      document.addEventListener('pointerdown', ev => { if (!ev.target.closest('#mm-menu')) m.classList.remove('open'); }, true); }
    const n = node(id); const v = n?.content?.videoId ? _libVid(n.content.videoId) : null;
    m.innerHTML = (v && window.openVPanel ? '<button data-a="vp">▶ 動画パネルで開く</button>' : '') +
      '<button data-a="chg">🔄 ほかの動画に変える</button><button data-a="rm">このノードから外す</button>';
    m.onclick = ev => { const a = ev.target.closest('[data-a]')?.dataset.a; if (!a) return; m.classList.remove('open');
      if (a === 'vp'){ const nn = node(id); const vv = nn && _libVid(nn.content?.videoId); if (vv) window.openVPanel(vv.id); }
      else if (a === 'chg') pickVideo(id);
      else if (a === 'rm'){ const nn = node(id); if (!nn) return; snap(); delete nn.content; changed(); render(); } };
    const k = K(), r = btn.getBoundingClientRect();
    m.classList.add('open');
    const mw = m.offsetWidth, mh = m.offsetHeight, W = innerWidth / k, H = innerHeight / k;
    m.style.left = Math.max(8, Math.min(r.right / k - mw, W - mw - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(r.bottom / k + 4, H - mh - 8)) + 'px';
  }
  function _libVid(videoId){ return (window.videos || []).find(v => v.id === videoId || v.ytId === videoId); }
  function openAttachment(id){
    const n = node(id); const c = n?.content; if (!c) return;
    if (c.type === 'video'){
      const v = _libVid(c.videoId);
      if (v && window.openVPanel){ window.openVPanel(v.id); return; }
      // ライブラリに無い動画（URL で付けた等）は、横の窓で埋め込みを出す
      _sheet(id, '🎬 ' + (c.title || n.name || '動画'), _embedHTML(c));
      return;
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
  function _sheet(id, title, html){
    $('sheet').dataset.id = id; $('sh-title').textContent = title; $('sh-body').innerHTML = html; $('sheet').classList.add('open');
  }
  function _compress(src, maxPx = 640, q = .6){
    return new Promise(res => { const img = new Image();
      img.onload = () => { const s = Math.min(1, maxPx / Math.max(img.width || 1, img.height || 1)); const cv = document.createElement('canvas');
        cv.width = Math.round((img.width || maxPx) * s); cv.height = Math.round((img.height || maxPx) * s);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); res(cv.toDataURL('image/jpeg', q)); };
      img.onerror = () => res(src); img.src = src; });
  }
})();
