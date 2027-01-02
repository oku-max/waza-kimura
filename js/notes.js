// ═══ WAZA KIMURA — Notes tab v52.297 ═══
import { getSnapshot, putSnapshot, pendingUploads } from './snapshot-db.js';
window._getSnapshot = getSnapshot;

let _saveFsTimer = null;
function _save() {
  clearTimeout(_saveFsTimer);
  _saveFsTimer = setTimeout(() => {
    if (typeof window._firebaseSaveNotes !== 'function') {
      console.error('[notes] _firebaseSaveNotes undefined — save skipped');
      return;
    }
    window._firebaseSaveNotes({ folders: _data, root: _root });
  }, 500);
}

// ページ離脱・バックグラウンド移行時に未送信の変更を即時Firestore保存
const _flushNotes = () => {
  if (_saveFsTimer) {
    clearTimeout(_saveFsTimer);
    _saveFsTimer = null;
    window._firebaseSaveNotes?.({ folders: _data, root: _root });
  }
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') _flushNotes(); });
window.addEventListener('pagehide', _flushNotes);
window.addEventListener('beforeunload', _flushNotes);

// クラウドを読み終える前に保存しようとした（firebase.js が送らずに止めた）印（v53.092）
let _unsent = false;
window._notesMarkUnsent = () => { _unsent = true; };

// クラウドのノートが初めて届いた（payload=null は「クラウドに無い」と分かった）ときに firebase.js から呼ばれる（v53.092）。
// 届く前にこの端末で作ったノート・フォルダは消さずに、クラウドの中身に足してから送る。クラウドのノートは1つも消さない。
window._notesCloudReady = function(payload) {
  const localFolders = _data, localRoot = _root;
  let added = 0;
  if (payload) {
    const folders = payload.folders || [], root = payload.root || [];
    const ids = new Set();
    folders.forEach(f => (f.notes || []).forEach(n => ids.add(n.id)));
    root.forEach(n => ids.add(n.id));
    const fById = new Map(folders.map(f => [f.id, f]));
    localFolders.forEach(lf => {
      const fresh = (lf.notes || []).filter(n => !ids.has(n.id));
      const rf = fById.get(lf.id);
      if (rf) { if (!rf.notes) rf.notes = []; fresh.forEach(n => rf.notes.push(n)); added += fresh.length; }
      else { folders.push({ ...lf, notes: fresh }); added += fresh.length + 1; }
    });
    localRoot.forEach(n => { if (!ids.has(n.id)) { root.push(n); added++; } });
    _data = folders;
    _root = root;
  }
  const mustSend = payload ? added > 0 : (_unsent || _data.length > 0 || _root.length > 0);
  _unsent = false;
  if (_activeId && !_findNote(_activeId)) _activeId = null;
  if (_activeId) _renderNote(_activeId);
  window.renderNotes?.();
  if (mustSend) _save();
};

// ログイン後にauth側から呼ばれる
window._notesInitForUser = function() {
  clearTimeout(_saveFsTimer);
  _saveFsTimer = null;
  _unsent = false;
  _data = [];
  _root = [];
  _activeId = null;
  window.renderNotes?.();
};

// ログアウト時に呼ばれる
window._notesClear = function() {
  clearTimeout(_saveFsTimer); // 残留タイマーを必ずキャンセル
  _saveFsTimer = null;
  _data = [];
  _root = [];
  _activeId = null;
  window.renderNotes?.();
};

window._notesGetData = () => _data;
// フォルダに入っていないノート。バックアップで取りこぼさないように公開する
window._notesGetRoot = () => _root;
window._notesHasPendingSave = () => !!_saveFsTimer;
// 今すぐ保存して、クラウドに書けたか（true/false）を返す（v53.312・テーマで解説ノートの取り込みが「取込済_」を付ける前に使う）
window._notesSaveNow = async function() {
  clearTimeout(_saveFsTimer); _saveFsTimer = null;
  if (typeof window._firebaseSaveNotes !== 'function') return false;
  try { return (await window._firebaseSaveNotes({ folders: _data, root: _root })) === true; } catch (e) { return false; }
};

// ── テンプレートからノートを作る（js/note-templates.js から呼ばれる）──
// 既存のノートには一切触らない。新しいノートを1つ足すだけ。
// spec: { name, status, tags, blocks }
window._notesCreateNote = function(spec) {
  if (!spec || !spec.name) return null;
  const note = {
    id: _uid(),
    name: String(spec.name).slice(0, 200),
    status: spec.status || 'new',
    tags: Array.isArray(spec.tags) ? spec.tags.slice() : [],
    updatedAt: Date.now(),
    blocks: Array.isArray(spec.blocks) ? JSON.parse(JSON.stringify(spec.blocks)) : []
  };
  _root.push(note);          // フォルダなしノートとして足す（既存の並びは変えない）
  _save();
  _renderSb();
  _renderRecent();
  return note.id;
};

// ノートの中身をコピーで返す（テンプレート化などの読み取り用）。
// 参照ではなくコピーなので、呼び出し側がいじってもノート本体は変わらない。
window._notesGetNote = function(id) {
  const r = _findNote(id);
  if (!r) return null;
  try { return JSON.parse(JSON.stringify(r.note)); } catch (e) { return null; }
};

// いま開いているノートのID
window._notesActiveId = () => _activeId;

// ノートを開く window._notesOpenNote は下の1つだけ（前はここにも同じ名前の関数があり、下に上書きされて効いていなかった・v53.360）

window._notesLoadFromRemote = function(payload) {
  // ローカルに未保存の変更がある間はリモートの上書きをスキップ（競合防止）
  if (_saveFsTimer) return;
  // 旧フォーマット（配列）と新フォーマット（{ folders, root }）に両対応
  const folders = Array.isArray(payload) ? payload : (payload?.folders || []);
  const root    = Array.isArray(payload) ? []      : (payload?.root    || []);
  if (!folders.length && !root.length) return;
  try {
    _data = folders;
    _root = root;
    if (_activeId) _renderNote(_activeId);
    window.renderNotes?.();
    // ヘッダー同期ボタンのステータスを更新
    const icon = document.getElementById('nSyncIcon');
    const lbl  = document.getElementById('nSyncLbl');
    if (icon) icon.textContent = '✓';
    if (lbl)  lbl.textContent  = '完了';
    setTimeout(() => {
      if (icon) icon.textContent = '↕';
      if (lbl)  lbl.textContent  = '同期';
    }, 2000);
    window.toast?.('📓 ノートを同期しました');
  } catch(e) {
    window.toast?.('⚠️ 同期エラー: ' + e.message);
    console.error('[notes] sync error:', e);
  }
};

let _data = [];   // フォルダ配列
let _root = [];   // フォルダなしノート配列
let _activeId = null;
let _recentIds = [];
let _dragSrcNoteId = null;
let _dragSrcIdx = null;
let _dragSrcEndIdx = null;
let _dragSrcSlot = null; // {colIdx, slot, bIdx} — colスロット内から drag中のとき
let _statusFilter = null; // null=全て, 'new'/'wip'/'done'/'review'
let _sbDragNoteId = null; // サイドバーノート並び替え用
let _sbDragCatId  = null;

// ── inline video player state (AB repeat / bookmarks / memo) ──
const _nBviYtP = {};   // key → YT.Player
const _nBviVmP = {};   // key → Vimeo.Player
const _nBviVmT = {};   // key → current vimeo time
const _nBviGdV = {};   // key → <video> element
const _nBviGdSeekTmr = {};  // key → debounce timer (GDrive seek)
const _nBviGdIntTime = {};  // key → intended seek time (GDrive)
const _nBviGdStallTmr = {}; // key → waiting stall recovery timer
const _nBviTmr = {};   // key → setInterval id
const _nBviAb  = {};   // key → {a,b,looping,activeTab,abOpen,bmOpen,editBm}

function _nBviKey(noteId, idx) { return noteId + '-' + idx; }
const _nBviBlockMap = {};  // full-key → block (for column video blocks)

function _nBviGetAb(k) {
  if (!_nBviAb[k]) _nBviAb[k] = { a: null, b: null, looping: false, activeTab: 'a', abOpen: false, bmOpen: true, editBm: null };
  return _nBviAb[k];
}

function _nBviFmt(t) {
  if (t == null) return '--:--';
  t = Math.max(0, t);
  return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
}

function _nBviCurTime(k) {
  if (_nBviVmP[k]) return _nBviVmT[k] || 0;
  if (_nBviGdV[k]) return _nBviGdV[k].currentTime || 0;
  return _nBviYtP[k]?.getCurrentTime?.() || 0;
}

function _nBviSeekTo(k, sec) {
  const yt = _nBviYtP[k];
  if (yt?.seekTo) { yt.seekTo(sec, true); yt.playVideo?.(); return; }
  const vm = _nBviVmP[k];
  if (vm) { vm.setCurrentTime(sec).then(() => vm.play().catch(() => {})).catch(() => {}); return; }
  const gd = _nBviGdV[k];
  if (gd) {
    clearTimeout(_nBviGdSeekTmr[k]);
    _nBviGdIntTime[k] = sec;
    _nBviGdSeekTmr[k] = setTimeout(() => {
      const t = _nBviGdIntTime[k];
      if (!_nBviGdV[k] || t == null) return;
      const gd = _nBviGdV[k];
      const wasPlaying = !gd.paused;
      if (wasPlaying) gd.pause(); // 既存downloadをabortしてから
      gd.currentTime = t;
      delete _nBviGdIntTime[k];
      if (wasPlaying) gd.play().catch(() => {});
    }, 120);
  }
}

function _nBviGetLibV(noteId, idx) {
  const r = _findNote(noteId);
  // blocks[idx] works for regular blocks; _nBviBlockMap fallback for column blocks
  const b = r?.note?.blocks?.[idx] ?? _nBviBlockMap[noteId + '-' + String(idx)];
  if (!b?.videoId) return null;
  return (window.videos || []).find(v => v.id === b.videoId || v.ytId === b.videoId) || null;
}

function _nBviSyncBmsToLib(k, noteId, idx) {
  const v = _nBviGetLibV(noteId, idx);
  if (!v) return;
  const bms = _nBviGetAb(k).bookmarks || [];
  // 4項目だけで書き直すと、星（star）や自動チャプターの印（auto）が消えるので、同じブックマークのものを引き継ぐ（v52.981）
  const fresh = bms.map(b => {
    const o = { time: b.a ?? 0, label: b.label || '', note: b.note || '' };
    if (b.b != null) o.endTime = b.b;
    return o;
  });
  v.bookmarks = window.wkBmKeepExtra ? window.wkBmKeepExtra(v.bookmarks, fresh) : fresh;
  window.debounceSave?.();
}

function _nBviRefreshBm(k, noteId, idx) {
  const st = _nBviGetAb(k);
  const bms = st.bookmarks || [];
  // 新HTML構造（.n-iv-bm-list / .n-iv-bm-label）に描画
  const newList = document.querySelector(`#n-iv-bm-${noteId}-${idx} .n-iv-bm-list`);
  if (newList) {
    newList.innerHTML = bms.length
      ? bms.map((bm, i) => _nBviBmItemHTML(k, noteId, idx, bm, i)).join('')
      : '<div class="n-iv-bm-empty">ブックマークなし</div>';
  }
  const newLbl = document.querySelector(`#n-iv-bm-${noteId}-${idx} .n-iv-bm-label`);
  if (newLbl) newLbl.textContent = `📌 ブックマーク${bms.length ? ' (' + bms.length + ')' : ''}`;
}

function _nBviBmItemHTML(k, noteId, idx, bm, i) {
  const eb = _nBviAb[k]?.editBm;
  if (eb?.idx === i) return _nBviBmEditHTML(k, noteId, idx, bm, i);
  const range = bm.b != null ? `${_nBviFmt(bm.a)} → ${_nBviFmt(bm.b)}` : _nBviFmt(bm.a);
  return `<div class="n-iv-bm-item">
    <span class="n-iv-bm-chip" onclick="event.stopPropagation();window._nbviSeekBm('${k}',${i})">${range}</span>
    <span class="n-iv-bm-item-label">${_esc(bm.label || '（ラベルなし）')}</span>
    <button class="n-iv-bm-edit-btn" onclick="event.stopPropagation();window._nbviBmEdit('${k}','${noteId}',${idx},${i})">編集</button>
    <button class="n-iv-bm-del-btn" onclick="event.stopPropagation();window._nbviDelBm('${k}','${noteId}',${idx},${i})">×</button>
  </div>`;
}

function _nBviBmEditHTML(k, noteId, idx, bm, i) {
  const eb = _nBviAb[k].editBm;
  const field = eb?.field || 'start';
  const curVal = field === 'start' ? (bm.a || 0) : (bm.b ?? bm.a ?? 0);
  const hasEnd = bm.b != null;
  const timeDisp = field === 'start' ? _nBviFmt(bm.a) : (hasEnd ? _nBviFmt(bm.b) : '——');
  const sp = e => `event.stopPropagation();${e}`;
  const adjBtn = s => `<button onclick="${sp(`window._nbviBmMicro('${k}','${noteId}',${idx},${i},${s})`)}" style="font-size:9px;padding:2px 5px;border-radius:5px;border:1px solid var(--border);background:var(--surface2);color:var(--text2);cursor:pointer">${s > 0 ? '+' : ''}${s}s</button>`;
  const tabS = field === 'start' ? 'background:var(--accent,#2563eb);color:var(--on-accent,#fff);font-weight:600' : 'background:var(--surface2);color:var(--text2)';
  const tabE = field === 'end'   ? 'background:var(--accent,#2563eb);color:var(--on-accent,#fff);font-weight:600' : 'background:var(--surface2);color:var(--text2)';
  return `<div class="bm-item" style="display:block;padding:8px;background:var(--gold-soft);border-left:3px solid var(--accent,#2563eb);border-radius:4px;margin:2px 0">
    <input id="n-bvi-bm-lbl-in-${k}-${i}" type="text" value="${_esc(bm.label || '')}" placeholder="ブックマーク名"
      style="width:100%;font-size:11px;padding:4px 8px;border:1.5px solid var(--accent,#2563eb);border-radius:6px;background:var(--surface);color:var(--text);margin-bottom:5px;box-sizing:border-box"
      onclick="${sp('')}" onmousedown="${sp('')}">
    <input id="n-bvi-bm-note-${k}-${i}" type="text" value="${_esc(bm.note || '')}" placeholder="コメント（任意）"
      style="width:100%;font-size:11px;padding:4px 8px;border:1.5px solid var(--border);border-radius:6px;background:var(--surface);color:var(--text);margin-bottom:8px;box-sizing:border-box"
      onclick="${sp('')}" onmousedown="${sp('')}">
    <div style="border:0.5px solid var(--border);border-radius:8px;overflow:hidden;margin-bottom:6px">
      <div style="display:flex;border-bottom:0.5px solid var(--border)">
        <div onclick="${sp(`window._nbviBmTab('${k}','${noteId}',${idx},${i},'start')`)}" style="flex:1;text-align:center;font-size:11px;padding:6px 4px;cursor:pointer;${tabS}">▶ 開始</div>
        <div onclick="${sp(`window._nbviBmTab('${k}','${noteId}',${idx},${i},'end')`)}" style="flex:1;text-align:center;font-size:11px;padding:6px 4px;cursor:pointer;${tabE}">■ 終了</div>
      </div>
      <div style="padding:8px 10px">
        <div id="n-bvi-bm-tdisp-${k}-${i}" style="font-size:20px;font-weight:500;text-align:center;margin:2px 0 6px;font-family:monospace">${timeDisp}</div>
        <input type="range" id="n-bvi-bm-sl-${k}-${i}" min="0" max="600" value="${curVal}" step="1"
          style="width:100%;margin-bottom:6px;accent-color:var(--accent,#2563eb)"
          oninput="${sp(`window._nbviBmSlider('${k}','${noteId}',${idx},${i},this.value)`)}"
          onclick="${sp('')}" onmousedown="${sp('')}">
        <div style="display:flex;gap:3px;flex-wrap:wrap">
          ${[-10,-5,-3,-1,1,3,5,10].map(s => adjBtn(s)).join('')}
          <button onclick="${sp(`window._nbviBmCur('${k}','${noteId}',${idx},${i})`)}" style="font-size:9px;padding:2px 5px;border-radius:5px;border:1px solid var(--border);background:var(--accent,#2563eb);color:var(--on-accent,#fff);cursor:pointer">現在地</button>
        </div>
      </div>
    </div>
    <div style="display:flex;justify-content:space-between">
      <div style="display:flex;gap:5px">
        <button onclick="${sp(`window._nbviBmEditReset('${k}','${noteId}',${idx},${i})`)}" style="font-size:10px;padding:3px 8px;border-radius:5px;border:1px solid var(--border);background:var(--surface2);color:var(--text2);cursor:pointer">↺ リセット</button>
        <button onclick="${sp(`window._nbviDelBm('${k}','${noteId}',${idx},${i})`)}" style="font-size:10px;padding:3px 8px;border-radius:5px;border:1px solid var(--border);background:var(--surface2);color:var(--danger,#c0392b);cursor:pointer">🗑 削除</button>
      </div>
      <div style="display:flex;gap:5px">
        <button onclick="${sp(`window._nbviBmEditClose('${k}')`)}" style="font-size:10px;padding:3px 8px;border-radius:5px;border:1px solid var(--border);background:var(--surface2);color:var(--text2);cursor:pointer">閉じる</button>
        <button onclick="${sp(`window._nbviBmEditSave('${k}','${noteId}',${idx},${i})`)}" style="font-size:10px;padding:3px 8px;border-radius:5px;border:1px solid var(--text);background:var(--text);color:var(--bg);cursor:pointer;font-weight:600">✔ 保存</button>
      </div>
    </div>
  </div>`;
}

function _nBviAbBodyHTML(k, st) {
  return `<div class="ab-body">
    <div class="ab-times-row">
      <span class="ab-pt-lbl">開始:</span><span class="ab-t" id="n-bvi-ab-a-${k}">${_nBviFmt(st.a)}</span>
      <span class="ab-arrow">↔</span>
      <span class="ab-pt-lbl">終了:</span><span class="ab-t" id="n-bvi-ab-b-${k}">${_nBviFmt(st.b)}</span>
      <button class="ab-clear-btn" onclick="window._nbviClearAb('${k}')">× クリア</button>
    </div>
    <div class="ab-pt-tabs">
      <button class="ab-pt-tab${st.activeTab === 'a' ? ' on' : ''}" id="n-bvi-tab-a-${k}" onclick="window._nbviSetAbTab('${k}','a')">▶ 開始</button>
      <button class="ab-pt-tab${st.activeTab === 'b' ? ' on' : ''}" id="n-bvi-tab-b-${k}" onclick="window._nbviSetAbTab('${k}','b')">■ 終了</button>
    </div>
    <div class="ab-time-display" id="n-bvi-ab-disp-${k}">${_nBviFmt(st.activeTab === 'a' ? st.a : st.b)}</div>
    <div class="ab-slider-outer">
      <span style="font-size:9px;color:#888;font-family:monospace;min-width:26px">0:00</span>
      <input type="range" class="ab-slider" id="n-bvi-ab-sl-${k}" min="0" max="300" value="${st.activeTab === 'a' ? (st.a || 0) : (st.b || 0)}" oninput="window._nbviSlider('${k}',this.value)">
      <span id="n-bvi-ab-dur-${k}" style="font-size:9px;color:#888;font-family:monospace;min-width:30px;text-align:right">--:--</span>
    </div>
    <div class="ab-micro-row">
      <span class="ab-micro-lbl">微調整</span>
      ${[-10,-5,-3,-1,1,3,5,10].map(s => `<button class="ab-micro-btn" onclick="window._nbviMicro('${k}',${s})">${s > 0 ? '+' : ''}${s}s</button>`).join('')}
      <button class="ab-micro-btn cur" onclick="window._nbviMicro('${k}',null)">現在地</button>
    </div>
    <div class="ab-save-row"><button class="ab-save-btn" onclick="window._nbviSaveAb('${k}')">✓ ブックマークに保存</button></div>
  </div>`;
}

function _nBviLoadVimeoApi(cb) {
  if (window.Vimeo?.Player) return cb();
  if (document.getElementById('vm-iframe-api-script')) {
    const t = setInterval(() => { if (window.Vimeo?.Player) { clearInterval(t); cb(); } }, 50);
    return;
  }
  const s = document.createElement('script');
  s.id = 'vm-iframe-api-script';
  s.src = 'https://player.vimeo.com/api/player.js';
  s.onload = () => cb();
  document.head.appendChild(s);
}

// ── lookup ──
function _findNote(id) {
  const rootNote = _root.find(n => n.id === id);
  if (rootNote) return { note: rootNote, cat: null };
  for (const cat of _data) {
    const n = cat.notes.find(n => n.id === id);
    if (n) return { note: n, cat };
  }
  return null;
}

// ── 挿入ヘルパー: _notesInsertAfterIdx が設定されていれば指定位置に挿入、なければ末尾に追加 ──
function _blocksInsertOrPush(blocks, block) {
  if (window._notesInsertAfterIdx != null) {
    blocks.splice(window._notesInsertAfterIdx + 1, 0, block);
    window._notesInsertAfterIdx = null;
  } else {
    blocks.push(block);
  }
}

function _uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function _esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── status helpers ──
const STATUS_LABEL = { wip:'学習中', done:'習得', new:'新規', review:'要復習' };
const STATUS_CLS   = { wip:'n-s-wip', done:'n-s-done', new:'n-s-new', review:'n-s-review' };
const STATUS_DOT   = { wip:'n-dot-wip', done:'n-dot-done', new:'n-dot-new', review:'n-dot-review' };

// ── context menu ──
let _ctxNoteId = null;

function _closeCtx() {
  document.getElementById('n-ctx-menu')?.remove();
  _ctxNoteId = null;
}

window._notesCtxMenu = function(noteId, e) {
  e.stopPropagation();
  _closeCtx();
  _ctxNoteId = noteId;

  const menu = document.createElement('div');
  menu.id = 'n-ctx-menu';
  menu.className = 'n-ctx-menu';
  menu.innerHTML = `
    <div class="n-ctx-item" onclick="window._notesRename('${noteId}')">✎ 名前変更</div>
    <div class="n-ctx-item" onclick="window._notesMoveNote('${noteId}')">📂 移動</div>
    <div class="n-ctx-item" onclick="window._noteTplSaveFrom?.('${noteId}')">⊞ テンプレートにする</div>
    <div class="n-ctx-item n-ctx-danger" onclick="window._notesDelete('${noteId}')">🗑 削除</div>
  `;

  // position: fixed relative to viewport so sidebar overflow:hidden doesn't clip
  const cx = e.clientX || e.touches?.[0]?.clientX || window.innerWidth / 2;
  const cy = e.clientY || e.touches?.[0]?.clientY || 100;
  menu.style.position = 'fixed';
  menu.style.top  = Math.min(cy + 4, window.innerHeight - 120) + 'px';
  menu.style.left = Math.min(Math.max(4, cx - 100), window.innerWidth - 144) + 'px';

  document.body.appendChild(menu);
  setTimeout(() => document.addEventListener('click', _closeCtx, { once: true }), 0);
};

// ── move between folders ──
window._notesMoveNote = function(noteId) {
  _closeCtx();
  const r = _findNote(noteId);
  if (!r) return;
  _removeSheet();
  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.dataset.mode = 'move';
  overlay.dataset.noteId = noteId;
  const options = `<option value="">（フォルダなし）</option>` +
    _data.map(c => {
      const isCurrent = r.cat && r.cat.id === c.id;
      return `<option value="${c.id}"${isCurrent ? ' selected' : ''}>${_esc(c.icon + ' ' + c.name)}</option>`;
    }).join('');
  overlay.innerHTML = `
    <div class="n-sheet" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr"><span class="n-sheet-title">📂 ノートを移動</span></div>
      <div class="n-sheet-body">
        <label class="n-sheet-lbl">移動先フォルダ</label>
        <select id="n-move-dest" class="n-sheet-select">${options}</select>
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
        <button class="n-btn n-btn-primary" onclick="window._notesMoveConfirm()">移動する</button>
      </div>
    </div>
  `;
  overlay.addEventListener('click', window._notesSheetClose);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));
  document.addEventListener('keydown', _sheetEscHandler);
};

window._notesMoveConfirm = function() {
  const overlay = document.getElementById('n-sheet-overlay');
  if (!overlay || overlay.dataset.mode !== 'move') return;
  const noteId   = overlay.dataset.noteId;
  const destCatId = document.getElementById('n-move-dest')?.value;
  const r = _findNote(noteId);
  if (!r) return;
  // 移動元から削除
  if (r.cat) { r.cat.notes = r.cat.notes.filter(n => n.id !== noteId); }
  else        { _root = _root.filter(n => n.id !== noteId); }
  // 移動先へ追加
  if (destCatId) {
    const dest = _data.find(c => c.id === destCatId);
    if (dest) dest.notes.push(r.note); else _root.push(r.note);
  } else {
    _root.push(r.note);
  }
  r.note.updatedAt = Date.now();
  _save();
  window._notesSheetClose();
  _renderSb();
  window.toast?.(`📂「${r.note.name}」を移動しました`);
};

// ── ノートの画面でタイトルを直接直す（v53.092・オーナー「ノート画面でタイトルを直接編集できるように」）──
// 書くのは「名前変更」と同じ note.name / updatedAt だけ。空にしたら元の名前に戻す。Enter で確定・Esc でやめる。
window._notesTitleKey = function(e, el) {
  if (e.isComposing || e.keyCode === 229) return;   // 日本語の変換中は何もしない
  if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
  else if (e.key === 'Escape') { e.preventDefault(); const r = _findNote(el.dataset.noteId); if (r) el.textContent = r.note.name; el.blur(); }
};
window._notesTitlePaste = function(e) {
  e.preventDefault();
  const t = (e.clipboardData || window.clipboardData).getData('text/plain').replace(/\s*\n\s*/g, ' ');
  document.execCommand('insertText', false, t);
};
window._notesTitleCommit = function(el) {
  const r = _findNote(el.dataset.noteId);
  if (!r) return;
  const name = el.textContent.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!name) { el.textContent = r.note.name; return; }
  if (name === r.note.name) { el.textContent = name; return; }
  r.note.name = name;
  r.note.updatedAt = Date.now();
  el.textContent = name;
  _save();
  _renderSb();
  _renderRecent();
};

// ── rename ──
window._notesRename = function(noteId) {
  _closeCtx();
  const r = _findNote(noteId);
  if (!r) return;
  _showCreateSheet({ mode: 'rename', noteId, currentName: r.note.name });
};

// ── block add ──
function _extractYtId(url) {
  const m = url.match(/(?:youtu\.be\/|[?&]v=|embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}
function _extractPlaylistId(url) {
  const m = url.match(/[?&]list=([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

// ── VPanelスナップ参照ブロック用キャッシュ ──
const _snapBlobCache = new Map(); // snapId → object URL

async function _loadRefSnap(snapId, el) {
  if (_snapBlobCache.has(snapId)) {
    el.innerHTML = `<img src="${_snapBlobCache.get(snapId)}" class="n-b-img">`;
    return;
  }
  try {
    const snap = await getSnapshot(snapId);
    if (snap?.blob) {
      const url = URL.createObjectURL(snap.blob);
      _snapBlobCache.set(snapId, url);
      el.innerHTML = `<img src="${url}" class="n-b-img">`;
    } else {
      el.innerHTML = `<span style="color:var(--text3);font-size:11px">画像を取得できませんでした</span>`;
    }
  } catch {
    el.innerHTML = `<span style="color:var(--text3);font-size:11px">読み込みエラー</span>`;
  }
}

function _hydrateRefSnaps() {
  document.querySelectorAll('.n-ref-snap-load[data-ref-snap-id]').forEach(el => {
    _loadRefSnap(el.dataset.refSnapId, el);
  });
}

// platformフィールドがない旧ブロック: 数字のみ→vimeo、それ以外→youtube
function _blockPlatform(block) {
  if (block.platform) return block.platform;
  return /^\d+$/.test(block.videoId || '') ? 'vimeo' : 'youtube';
}

function _blockThumbUrl(block) {
  const platform = _blockPlatform(block);
  if (platform === 'vimeo') {
    return block.thumb || `https://vumbnail.com/${block.videoId}.jpg`;
  }
  if (platform === 'gdrive') {
    const gdId = (block.videoId || '').startsWith('gd-') ? block.videoId.slice(3) : block.videoId;
    return block.thumb || `https://drive.google.com/thumbnail?id=${gdId}&sz=w320`;
  }
  if (platform === 'x') return block.thumb || null;
  // youtube playlist
  if (block.isPlaylist) return block.thumb || null;
  // youtube (default)
  const ytId = block.ytId || block.videoId || '';
  return block.thumb || (ytId ? `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg` : null);
}

window._notesImgFileChange = function(input) {
  const file = input.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    window._notesImgDataUrl = e.target.result;
    const preview = document.getElementById('n-block-img-preview');
    if (preview) { preview.src = e.target.result; preview.style.display = 'block'; }
    const lbl = document.getElementById('n-img-drop-label');
    if (lbl) lbl.textContent = '✓ ' + file.name;
  };
  reader.readAsDataURL(file);
};

// ── category create ──
function _showCatCreateSheet() {
  _removeSheet();
  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.dataset.mode = 'cat-create';
  overlay.innerHTML = `
    <div class="n-sheet" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr">
        <span class="n-sheet-title">📂 新しいカテゴリを作成</span>
      </div>
      <div class="n-sheet-body">
        <div style="display:flex;gap:10px;align-items:flex-end">
          <div style="flex-shrink:0">
            <label class="n-sheet-lbl">アイコン</label>
            <input id="n-cat-icon" class="n-sheet-input"
                   type="text" value="📂" maxlength="2"
                   style="width:56px;text-align:center;font-size:20px;padding:6px 4px">
          </div>
          <div style="flex:1">
            <label class="n-sheet-lbl">カテゴリ名</label>
            <input id="n-cat-name" class="n-sheet-input" type="text"
                   placeholder="例：スタンディング"
                   onkeydown="if(event.key==='Enter') window._notesCatConfirm()">
          </div>
        </div>
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
        <button class="n-btn n-btn-primary" onclick="window._notesCatConfirm()">作成する</button>
      </div>
    </div>
  `;
  overlay.addEventListener('click', window._notesSheetClose);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));
  setTimeout(() => document.getElementById('n-cat-name')?.focus(), 80);
}

window.notesCatNew = function() { _showCatCreateSheet(); };

window._notesCatConfirm = function() {
  const name = document.getElementById('n-cat-name')?.value.trim();
  if (!name) { document.getElementById('n-cat-name')?.focus(); return; }
  const icon = document.getElementById('n-cat-icon')?.value.trim() || '📂';
  _data.push({ id: _uid(), icon, name, notes: [] });
  _save();
  window._notesSheetClose();
  _renderSb();
  window.toast?.(`📂「${name}」を作成しました`);
};

// ── category context menu ──
window._notesCatCtx = function(catId, e) {
  document.getElementById('n-ctx-menu')?.remove();
  const cat = _data.find(c => c.id === catId);
  if (!cat) return;
  const idx = _data.indexOf(cat);
  const isFirst = idx === 0;
  const isLast  = idx === _data.length - 1;

  const menu = document.createElement('div');
  menu.id = 'n-ctx-menu';
  menu.className = 'n-ctx-menu';
  menu.innerHTML = `
    <div class="n-ctx-item" onclick="window._notesCatRename('${catId}')">✎ 名前変更</div>
    <div class="n-ctx-item${isFirst ? ' n-ctx-disabled' : ''}" onclick="${isFirst ? '' : `window._notesCatMove('${catId}',-1)`}">↑ 上に移動</div>
    <div class="n-ctx-item${isLast  ? ' n-ctx-disabled' : ''}" onclick="${isLast  ? '' : `window._notesCatMove('${catId}',1)`}">↓ 下に移動</div>
    <div class="n-ctx-item n-ctx-danger" onclick="window._notesCatDelete('${catId}')">🗑 削除</div>
  `;

  const cx = e.clientX || e.touches?.[0]?.clientX || window.innerWidth / 2;
  const cy = e.clientY || e.touches?.[0]?.clientY || 100;
  menu.style.position = 'fixed';
  menu.style.top  = Math.min(cy + 4, window.innerHeight - 160) + 'px';
  menu.style.left = Math.min(Math.max(4, cx - 100), window.innerWidth - 144) + 'px';
  document.body.appendChild(menu);
  setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }), 0);
};

window._notesCatRename = function(catId) {
  document.getElementById('n-ctx-menu')?.remove();
  const cat = _data.find(c => c.id === catId);
  if (!cat) return;
  _removeSheet();
  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.dataset.mode = 'cat-rename';
  overlay.dataset.catId = catId;
  overlay.innerHTML = `
    <div class="n-sheet" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr"><span class="n-sheet-title">✎ フォルダを編集</span></div>
      <div class="n-sheet-body">
        <div style="display:flex;gap:10px;align-items:flex-end">
          <div style="flex-shrink:0">
            <label class="n-sheet-lbl">アイコン</label>
            <input id="n-cat-icon" class="n-sheet-input"
                   type="text" value="${_esc(cat.icon)}" maxlength="2"
                   style="width:56px;text-align:center;font-size:20px;padding:6px 4px">
          </div>
          <div style="flex:1">
            <label class="n-sheet-lbl">フォルダ名</label>
            <input id="n-cat-name" class="n-sheet-input" type="text"
                   value="${_esc(cat.name)}"
                   onkeydown="if(event.key==='Enter') window._notesCatRenameConfirm()">
          </div>
        </div>
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
        <button class="n-btn n-btn-primary" onclick="window._notesCatRenameConfirm()">変更する</button>
      </div>
    </div>
  `;
  overlay.addEventListener('click', window._notesSheetClose);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));
  setTimeout(() => document.getElementById('n-cat-name')?.focus(), 80);
  document.addEventListener('keydown', _sheetEscHandler);
};

window._notesCatRenameConfirm = function() {
  const overlay = document.getElementById('n-sheet-overlay');
  if (!overlay || overlay.dataset.mode !== 'cat-rename') return;
  const catId = overlay.dataset.catId;
  const cat = _data.find(c => c.id === catId);
  if (!cat) return;
  const name = document.getElementById('n-cat-name')?.value.trim();
  if (!name) { document.getElementById('n-cat-name')?.focus(); return; }
  cat.name = name;
  cat.icon = document.getElementById('n-cat-icon')?.value.trim() || cat.icon;
  _save();
  window._notesSheetClose();
  _renderSb();
  window.toast?.(`📂「${name}」に変更しました`);
};

window._notesCatMove = function(catId, dir) {
  document.getElementById('n-ctx-menu')?.remove();
  const idx = _data.findIndex(c => c.id === catId);
  if (idx < 0) return;
  const newIdx = idx + dir;
  if (newIdx < 0 || newIdx >= _data.length) return;
  [_data[idx], _data[newIdx]] = [_data[newIdx], _data[idx]];
  _save();
  _renderSb();
};

window._notesCatDelete = function(catId) {
  document.getElementById('n-ctx-menu')?.remove();
  const cat = _data.find(c => c.id === catId);
  if (!cat) return;
  const noteCount = cat.notes.length;
  const msg = noteCount > 0
    ? `「${cat.name}」とその中のノート ${noteCount} 件を削除しますか？`
    : `「${cat.name}」を削除しますか？`;
  _showDeleteConfirmCat(catId, msg);
};

function _showDeleteConfirmCat(catId, msg) {
  _removeSheet();
  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.dataset.mode = 'cat-delete';
  overlay.innerHTML = `
    <div class="n-sheet" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr"><span class="n-sheet-title">🗑 フォルダを削除</span></div>
      <div class="n-sheet-body">
        <p style="font-size:13px;color:var(--text2);margin:0">${_esc(msg)}</p>
        <p style="font-size:11px;color:var(--red);margin:8px 0 0">この操作は取り消せません</p>
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
        <button class="n-btn n-btn-danger" onclick="window._notesCatDeleteConfirm('${catId}')">削除する</button>
      </div>
    </div>
  `;
  overlay.addEventListener('click', window._notesSheetClose);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));
}

window._notesCatDeleteConfirm = function(catId) {
  const cat = _data.find(c => c.id === catId);
  if (!cat) return;
  const name = cat.name;
  // clean up active / recent refs
  if (cat.notes.some(n => n.id === _activeId)) {
    _activeId = null;
    for (const c of _data) {
      if (c.id === catId) continue;
      if (c.notes.length) { _activeId = c.notes[0].id; break; }
    }
  }
  _recentIds = _recentIds.filter(id => !cat.notes.some(n => n.id === id));
  _data = _data.filter(c => c.id !== catId);
  _save();
  window._notesSheetClose();
  _renderSb();
  if (_activeId) _renderNote(_activeId);
  else document.getElementById('notesContent').innerHTML = '';
  _renderRecent();
  window.toast?.(`🗑「${name}」を削除しました`);
};

// ── delete ──
window._notesDelete = function(noteId) {
  _closeCtx();
  const r = _findNote(noteId);
  if (!r) return;
  _showDeleteConfirm(noteId, r.note.name);
};

function _showDeleteConfirm(noteId, name) {
  _removeSheet();
  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.innerHTML = `
    <div class="n-sheet n-sheet-sm" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr">
        <span class="n-sheet-title">🗑 ノートを削除</span>
      </div>
      <div class="n-sheet-body">
        <p class="n-sheet-msg">「<b>${_esc(name)}</b>」を削除しますか？<br>この操作は元に戻せません。</p>
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
        <button class="n-btn n-btn-danger" onclick="window._notesDeleteConfirm('${noteId}')">削除する</button>
      </div>
    </div>
  `;
  overlay.addEventListener('click', window._notesSheetClose);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));
}

window._notesDeleteConfirm = function(noteId) {
  const r = _findNote(noteId);
  if (!r) return;
  const name = r.note.name;
  if (r.cat) {
    r.cat.notes = r.cat.notes.filter(n => n.id !== noteId);
  } else {
    _root = _root.filter(n => n.id !== noteId);
  }
  _save();

  // update active selection
  if (_activeId === noteId) {
    _activeId = null;
    if (_root.length) { _activeId = _root[0].id; }
    else {
      for (const cat of _data) {
        if (cat.notes.length) { _activeId = cat.notes[0].id; break; }
      }
    }
  }
  _recentIds = _recentIds.filter(id => id !== noteId);

  window._notesSheetClose();
  _renderSb();
  if (_activeId) _renderNote(_activeId); else document.getElementById('notesContent').innerHTML = '';
  _renderRecent();
  window.toast?.(`🗑「${name}」を削除しました`);
};

// ── create / rename sheet ──
function _showCreateSheet({ mode = 'create', catId = null, noteId = null, currentName = '' } = {}) {
  _removeSheet();
  const isRename = mode === 'rename';
  const title = isRename ? '✎ ノートを名前変更' : '📓 新しいノートを作成';

  const catOptions = `<option value=""${!catId ? ' selected' : ''}>（フォルダなし）</option>` +
    _data.map(c =>
      `<option value="${c.id}"${c.id === catId ? ' selected' : ''}>${_esc(c.icon + ' ' + c.name)}</option>`
    ).join('');

  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.innerHTML = `
    <div class="n-sheet" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr">
        <span class="n-sheet-title">${title}</span>
      </div>
      <div class="n-sheet-body">
        <label class="n-sheet-lbl">ノート名</label>
        <input id="n-sheet-name" class="n-sheet-input" type="text"
               placeholder="例：バックチョーク" value="${_esc(currentName)}"
               onkeydown="if(event.key==='Enter') window._notesSheetConfirm()">
        ${!isRename ? `
        <label class="n-sheet-lbl" style="margin-top:12px">カテゴリ</label>
        <select id="n-sheet-cat" class="n-sheet-select">${catOptions}</select>
        <label class="n-sheet-lbl" style="margin-top:12px">習得度</label>
        <select id="n-sheet-status" class="n-sheet-select">
          <option value="new">新規</option>
          <option value="wip">学習中</option>
          <option value="done">習得</option>
          <option value="review">要復習</option>
        </select>
        ` : `<input type="hidden" id="n-sheet-note-id" value="${noteId || ''}">`}
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
        <button class="n-btn n-btn-primary" onclick="window._notesSheetConfirm()">
          ${isRename ? '変更する' : '作成する'}
        </button>
      </div>
    </div>
  `;
  overlay.dataset.mode = mode;
  overlay.dataset.noteId = noteId || '';
  overlay.dataset.catId = catId || '';
  overlay.addEventListener('click', window._notesSheetClose);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));
  setTimeout(() => document.getElementById('n-sheet-name')?.focus(), 80);
  document.addEventListener('keydown', _sheetEscHandler);
}

function _removeSheet() {
  document.getElementById('n-sheet-overlay')?.remove();
  document.removeEventListener('keydown', _sheetEscHandler);
}

function _sheetEscHandler(e) {
  if (e.key === 'Escape') window._notesSheetClose();
}

window._notesSheetClose = function() {
  const overlay = document.getElementById('n-sheet-overlay');
  if (!overlay) return;
  overlay.classList.remove('vis');
  window._notesInsertAfterIdx = null;
  setTimeout(_removeSheet, 200);
};

window._notesSheetConfirm = function() {
  const overlay = document.getElementById('n-sheet-overlay');
  if (!overlay) return;
  const mode = overlay.dataset.mode;
  const name = document.getElementById('n-sheet-name')?.value.trim();
  if (!name) { document.getElementById('n-sheet-name')?.focus(); return; }

  if (mode === 'rename') {
    const noteId = overlay.dataset.noteId;
    const r = _findNote(noteId);
    if (r) {
      r.note.name = name;
      r.note.updatedAt = Date.now();
      _save();
      window._notesSheetClose();
      _renderSb();
      if (_activeId === noteId) _renderNote(noteId);
      _renderRecent();
      window.toast?.(`✎ 「${name}」に名前を変更しました`);
    }
  } else {
    const catId = document.getElementById('n-sheet-cat')?.value;
    const initStatus = document.getElementById('n-sheet-status')?.value || 'new';
    const newNote = {
      id: _uid(), name, status: initStatus, tags: [],
      updatedAt: Date.now(),
      blocks: []
    };
    if (catId) {
      const cat = _data.find(c => c.id === catId);
      if (cat) cat.notes.push(newNote); else _root.push(newNote);
    } else {
      _root.push(newNote);
    }
    _save();
    window._notesSheetClose();
    _activeId = newNote.id;
    _recentIds = [newNote.id, ..._recentIds].slice(0, 3);
    _renderSb();
    _renderNote(newNote.id);
    _renderRecent();
    _closeSb();
    window.toast?.(`📓「${name}」を作成しました`);
  }
};

// ── sidebar ──
// ── サイドバーノート並び替え DnD ──
window._notesSbDragStart = function(e, noteId, catId) {
  _sbDragNoteId = noteId;
  _sbDragCatId  = catId;
  e.dataTransfer.effectAllowed = 'move';
  e.stopPropagation();
  e.currentTarget.classList.add('n-sb-dragging');
};
window._notesSbDragOver = function(e, noteId) {
  if (!_sbDragNoteId || _sbDragNoteId === noteId) return;
  e.preventDefault();
  e.stopPropagation();
  document.querySelectorAll('.n-note-item.n-sb-drag-over').forEach(el => el.classList.remove('n-sb-drag-over'));
  e.currentTarget.classList.add('n-sb-drag-over');
};
window._notesSbDragLeave = function(e) {
  e.currentTarget.classList.remove('n-sb-drag-over');
};
window._notesSbDrop = function(e, targetNoteId, targetCatId) {
  e.preventDefault();
  e.stopPropagation();
  document.querySelectorAll('.n-note-item').forEach(el => el.classList.remove('n-sb-drag-over', 'n-sb-dragging'));
  const srcNoteId = _sbDragNoteId;
  const srcCatId  = _sbDragCatId;
  _sbDragNoteId = null; _sbDragCatId = null;
  if (!srcNoteId || srcNoteId === targetNoteId || srcCatId !== targetCatId) return;
  const cat = _data.find(c => c.id === srcCatId);
  if (!cat) return;
  const fromIdx = cat.notes.findIndex(n => n.id === srcNoteId);
  const toIdx   = cat.notes.findIndex(n => n.id === targetNoteId);
  if (fromIdx < 0 || toIdx < 0) return;
  const [note] = cat.notes.splice(fromIdx, 1);
  cat.notes.splice(toIdx, 0, note);
  _save();
  _renderSb();
};
window._notesSbDragEnd = function() {
  document.querySelectorAll('.n-note-item').forEach(el => el.classList.remove('n-sb-drag-over', 'n-sb-dragging'));
  _sbDragNoteId = null; _sbDragCatId = null;
};

function _renderSb() {
  const tree = document.getElementById('notesSbTree');
  if (!tree) return;

  // status filter tabs
  const tabs = [
    { k: null,     label: '全て' },
    { k: 'new',    label: '新規' },
    { k: 'wip',    label: '学習中' },
    { k: 'done',   label: '習得' },
    { k: 'review', label: '要復習' }
  ];
  let h = `<div class="n-status-tabs">` +
    tabs.map(t => `<button class="n-status-tab${_statusFilter === t.k ? ' active' : ''}"
      onclick="window._notesSetFilter(${t.k === null ? 'null' : `'${t.k}'`})">${t.label}</button>`).join('') +
    `</div>`;

  // フォルダなしノートをリスト上部に表示
  const visRoot = _statusFilter ? _root.filter(n => n.status === _statusFilter) : _root;
  if (visRoot.length > 0) {
    h += `<div class="n-root-notes">` +
      visRoot.map(n => `
        <div class="n-note-item${n.id === _activeId ? ' active' : ''}"
             onclick="window._notesOpenNote('${n.id}',event)">
          <span class="n-note-dot ${STATUS_DOT[n.status] || ''}"></span>
          <span class="n-note-name">${_esc(n.name)}</span>
          <button class="n-note-more" title="オプション"
                  onclick="window._notesCtxMenu('${n.id}',event)">⋯</button>
        </div>`).join('') +
      `</div>`;
  }

  for (const cat of _data) {
    const visNotes = _statusFilter ? cat.notes.filter(n => n.status === _statusFilter) : cat.notes;
    if (_statusFilter && visNotes.length === 0) continue;
    const isOpen = visNotes.some(n => n.id === _activeId) || cat.notes.length === 0 || !_statusFilter;
    h += `<div class="n-cat${isOpen ? ' open' : ''}" id="n-cat-${cat.id}">
      <div class="n-cat-hdr" onclick="window._notesTogCat('${cat.id}',event)">
        <span class="n-cat-arrow">▶</span>
        <span class="n-cat-icon">${cat.icon}</span>
        <span class="n-cat-name">${_esc(cat.name)}</span>
        <span class="n-cat-cnt">${visNotes.length}</span>
        <button class="n-cat-add" title="このカテゴリにノートを追加"
                onclick="event.stopPropagation();window.notesNew('${cat.id}')">＋</button>
        <button class="n-cat-more" title="フォルダオプション"
                onclick="event.stopPropagation();window._notesCatCtx('${cat.id}',event)">⋯</button>
      </div>
      <div class="n-cat-notes">
        ${visNotes.map(n => `
          <div class="n-note-item${n.id === _activeId ? ' active' : ''}"
               draggable="true"
               ondragstart="window._notesSbDragStart(event,'${n.id}','${cat.id}')"
               ondragover="window._notesSbDragOver(event,'${n.id}')"
               ondragleave="window._notesSbDragLeave(event)"
               ondrop="window._notesSbDrop(event,'${n.id}','${cat.id}')"
               ondragend="window._notesSbDragEnd()"
               onclick="window._notesOpenNote('${n.id}',event)">
            <span class="n-note-dot ${STATUS_DOT[n.status] || ''}"></span>
            <span class="n-note-name">${_esc(n.name)}</span>
            <button class="n-note-more" title="オプション"
                    onclick="window._notesCtxMenu('${n.id}',event)">⋯</button>
          </div>`).join('')}
      </div>
    </div>`;
  }
  h += `<div class="n-add-cat" onclick="window.notesCatNew()">＋ カテゴリを追加</div>`;
  tree.innerHTML = h;
}

window._notesSetFilter = function(s) {
  _statusFilter = s;
  _renderSb();
};

const STATUS_CYCLE = ['new', 'wip', 'done', 'review'];
window._notesTogStatus = function(id) {
  const r = _findNote(id);
  if (!r) return;
  const cur = r.note.status || 'new';
  const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(cur) + 1) % STATUS_CYCLE.length];
  r.note.status = next;
  r.note.updatedAt = Date.now();
  _save();
  _renderSb();
  _renderNote(id);
  window.toast?.(`習得度: ${STATUS_LABEL[next]}`);
};

// ── recent chips (mobile) ──
function _renderRecent() {
  const el = document.getElementById('notesRecent');
  if (!el || !_recentIds.length) { if (el) el.style.display = 'none'; return; }
  el.style.display = 'flex';
  el.innerHTML = '<span class="n-recent-lbl">最近:</span>' +
    _recentIds.map(id => {
      const r = _findNote(id);
      if (!r) return '';
      return `<span class="n-recent-chip${id === _activeId ? ' active' : ''}"
                    onclick="window._notesOpenNote('${id}',event)">${_esc(r.note.name)}</span>`;
    }).join('');
}

// ── 再生時間フォーマット（秒→ m:ss / h:mm:ss）──
function _fmtDur(secs) {
  if (!secs || secs <= 0) return '';
  const s = +secs; if (!s) return '';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`
    : `${m}:${String(sec).padStart(2,'0')}`;
}

// ── block rendering ──
function _blockHTML(block, idx, noteId, total) {
  const upBtn = idx > 0
    ? `<button class="n-block-move n-block-up" title="上へ" onclick="event.stopPropagation();window._notesBlockMove('${noteId}',${idx},-1)">↑</button>`
    : `<button class="n-block-move n-block-up n-ctrl-dis" tabindex="-1">↑</button>`;
  const dnBtn = idx < total - 1
    ? `<button class="n-block-move n-block-dn" title="下へ" onclick="event.stopPropagation();window._notesBlockMove('${noteId}',${idx},1)">↓</button>`
    : `<button class="n-block-move n-block-dn n-ctrl-dis" tabindex="-1">↓</button>`;
  const drag = `<div class="n-drag-handle" draggable="true" title="クリック: 移動モード / ドラッグ: 並び替え"
    ondragstart="window._notesDragStart(event,'${noteId}',${idx})"
    onclick="event.stopPropagation();window._notesMoveStart('${noteId}',${idx})">⠿</div>`;
  const del = `<button class="n-block-del" title="削除"
    onclick="event.stopPropagation();window._notesBlockDel('${noteId}',${idx})">✕</button>`;
  const ctrlBar = `<div class="n-ctrl-bar">${drag}<span class="n-ctrl-sep"></span>${upBtn}${dnBtn}<span class="n-ctrl-sep"></span>${del}</div>`;
  const wrapAttrs = `data-note-id="${noteId}" data-idx="${idx}"`;
  const editable = (cls) =>
    `<div class="${cls} n-editable" contenteditable="true"
          data-idx="${idx}" data-note-id="${noteId}"
          onblur="window._notesBlockSave(this)"
          onkeydown="window._notesBlockKeydown(this,event)"
     >${block.richText ? block.content : _esc(block.content).replace(/\n/g, '<br>')}</div>`;

  switch (block.type) {
    case 'h2':    return `<div class="n-block-wrap" ${wrapAttrs}>${ctrlBar}${editable('n-b-h2')}</div>`;
    case 'text':  return `<div class="n-block-wrap" ${wrapAttrs}>${ctrlBar}${editable('n-b-text')}</div>`;
    case 'quote': return `<div class="n-block-wrap" ${wrapAttrs}>${ctrlBar}${editable('n-b-quote')}</div>`;
    case 'video': {
      const platform = block.platform || 'youtube';
      const rawId = block.videoId || '';
      const widthPct = block.vidWidth || 100;
      const isYT = platform === 'youtube';
      const isGD = platform === 'gdrive';
      const ytId = block.ytId || (isYT ? rawId : '');
      const gdId = isGD ? rawId.replace(/^gd-/, '') : '';
      const displayUrl = isGD ? `drive.google.com/file/d/${gdId}/view`
        : (platform === 'vimeo' || platform === 'vm') ? `vimeo.com/${rawId.replace(/^yt-/,'')}`
        : `youtube.com/watch?v=${rawId}`;
      const title = block.title || block.videoId || '(無題)';
      const libV = (window.videos || []).find(v => v.id === rawId || v.ytId === rawId);
      const chapters = libV?.ytChapters || [];
      const hasChapters = chapters.length > 0;
      const isVM = platform === 'vimeo' || platform === 'vm';
      const vmThumb = isVM
        ? (libV?.thumb && !libV.thumb.includes('vumbnail.com') ? libV.thumb
          : block.thumb && !block.thumb.includes('vumbnail.com') ? block.thumb : '')
        : '';
      const thumbUrl = ytId ? `https://img.youtube.com/vi/${ytId}/mqdefault.jpg`
                     : isGD && gdId ? `https://drive.google.com/thumbnail?id=${gdId}&sz=w120`
                     : isVM ? vmThumb
                     : '';
      const channel = libV?.ch || libV?.channel || block.channel || '';
      const duration = _fmtDur(libV?.duration || block.duration);
      return `<div class="n-block-wrap n-block-wrap-card" id="n-vid-wrap-${noteId}-${idx}" ${wrapAttrs}>${ctrlBar}
        <div class="n-iv-node" id="n-iv-${noteId}-${idx}" data-note-id="${noteId}" data-idx="${idx}" data-platform="${platform}" style="max-width:${widthPct}%">
          <div class="n-vl-row-hdr">
            <div class="n-vl-thumb">${thumbUrl ? `<img src="${thumbUrl}" loading="lazy" onerror="this.style.display='none'">` : ''}</div>
            <div class="n-vl-info">
              <div class="n-vl-ttl" title="${_esc(title)}">${_esc(title)}</div>
              ${channel ? `<div class="n-vl-meta"><span class="n-vl-ch">${_esc(channel)}</span></div>` : ''}
            </div>
            ${duration ? `<div class="n-vl-dur">${_esc(duration)}</div>` : ''}
            <button class="n-vl-play-btn n-iv-expand-btn" title="インラインで再生"
              onclick="event.stopPropagation();window._notesIvToggle('${noteId}',${idx})">▶</button>
            <button class="n-iv-hdr-btn" title="メニュー"
              onclick="event.stopPropagation();window._notesVidMenu('${noteId}',${idx},this)">⋮</button>
          </div>
          <div class="n-iv-content" style="display:none">
            <div class="n-iv-vid-wrap" id="n-iv-vid-${noteId}-${idx}" data-platform="${platform}"></div>
            ${hasChapters ? `<div class="n-iv-chap-section" id="n-iv-chap-${noteId}-${idx}">
              <div class="n-iv-chap-hdr"
                onclick="event.stopPropagation();window._notesIvTogChap('${noteId}',${idx})">
                <span class="n-iv-chap-label">📑 チャプター (${chapters.length})</span>
                <span class="n-iv-toggle">∨</span>
              </div>
              <div class="n-iv-chap-list" style="display:none"></div>
            </div>` : ''}
            <div class="n-iv-ab-section" id="n-iv-ab-${noteId}-${idx}">
              <div class="n-iv-ab-hdr"
                onclick="event.stopPropagation();window._nbviTogAb('${noteId}-${idx}')">
                <span class="n-iv-ab-label">🔁 ループ再生</span>
                <span class="n-iv-status-badge">未設定</span>
                <span class="n-iv-toggle">∨</span>
              </div>
            </div>
            <div class="n-iv-bm-section" id="n-iv-bm-${noteId}-${idx}">
              <div class="n-iv-bm-hdr"
                onclick="event.stopPropagation();window._notesIvTogBm('${noteId}',${idx})">
                <span class="n-iv-bm-label">📌 ブックマーク</span>
                <button class="n-iv-bm-add-btn"
                  onclick="event.stopPropagation();window._notesIvBmAddNow('${noteId}',${idx})">＋ 現在位置</button>
                <span class="n-iv-toggle">∨</span>
              </div>
              <div class="n-iv-bm-list" style="display:none"></div>
            </div>
            <div class="n-iv-memo-section" id="n-iv-memo-${noteId}-${idx}" style="display:none">
              <div class="n-iv-memo-hdr">📝 動画メモ（Vパネルと共有）</div>
              <textarea class="n-iv-memo-area" id="n-iv-memo-ta-${noteId}-${idx}"
                placeholder="この動画についてのメモ..."
                onblur="window._notesIvSaveMemo('${noteId}',${idx},this.value)"></textarea>
            </div>
          </div>
          <div class="n-iv-resize" title="ドラッグで幅変更"
            onmousedown="window._notesIvResizeStart(event,'${noteId}',${idx})"
            ontouchstart="window._notesIvResizeStart(event,'${noteId}',${idx})"></div>
        </div>${ctrlBar}</div>`;
    }
    case 'image': {
      if (block.refSnapId) {
        const srcVid = (window.videos || []).find(v => v.id === block.refVideoId);
        const caption = `📎 ${_esc(srcVid?.title || block.refVideoId || 'VPanelより')}`;
        return `<div class="n-block-wrap n-block-wrap-card" ${wrapAttrs}>
          <div class="n-b-image">
            <div class="n-ref-snap-load" data-ref-snap-id="${_esc(block.refSnapId)}">
              <span style="color:var(--text3);font-size:11px">📷 読み込み中…</span>
            </div>
            <div class="n-b-img-caption">${caption}</div>
          </div>${ctrlBar}</div>`;
      }
      if (block.snapId) {
        return `<div class="n-block-wrap n-block-wrap-snap n-block-wrap-card" data-snap-id="${_esc(block.snapId)}" data-note-id="${noteId}" data-idx="${idx}" ${wrapAttrs}>
          <div id="n-snap-${_esc(block.snapId)}" class="n-snap-section"></div>${ctrlBar}</div>`;
      }
      // legacy: data URL stored directly
      return `<div class="n-block-wrap n-block-wrap-card" ${wrapAttrs}>
        <div class="n-b-image">
          <img src="${_esc(block.src)}" alt="${_esc(block.caption || '')}" class="n-b-img">
          ${block.caption ? `<div class="n-b-img-caption">${_esc(block.caption)}</div>` : ''}
        </div>${ctrlBar}</div>`;
    }
    case 'map': {
      const nodeCount = (block.nodes||[]).length;
      const edgeCount = (block.edges||[]).length;
      return `<div class="n-block-wrap n-block-wrap-card" ${wrapAttrs}>
        <div class="n-b-map">
          <div class="n-b-map-icon">${block.mode === 'mind' ? '🧠' : '🗺'}</div>
          <div class="n-b-map-info">
            <div class="n-b-map-name">${_esc(block.name||'マップ')}</div>
            <div class="n-b-map-meta">${block.mode === 'mind' ? `${nodeCount}ノード` : `${nodeCount}ノード · ${edgeCount}接続`}</div>
          </div>
          <div class="n-b-map-open" onclick="event.stopPropagation();window._notesOpenMap('${noteId}',${idx})">編集 →</div>
        </div>${ctrlBar}</div>`;
    }
    case 'vidlist': {
      return `<div class="n-block-wrap n-block-wrap-card" ${wrapAttrs}>${_renderVidlistCard(block, String(idx), noteId)}${ctrlBar}</div>`;
    }
    case 'customview': {
      const _cvViews = window._cvGetViews?.() || [];
      const _cvView = _cvViews.find(v => v.id === block.viewId);
      const _cvLabel = _cvView ? _esc(_cvView.label || '無名ビュー') : '（削除済みビュー）';
      const _cvIcon  = _cvView ? (_cvView.saveMode === 'dynamic' ? '🔄' : '📌') : '📊';
      const _cvCount = _cvView ? (_cvView.videoIds || []).length : 0;
      const _cvMode  = _cvView ? (_cvView.saveMode === 'dynamic' ? '条件で自動選択' : '手動選択') : '';
      return `<div class="n-block-wrap n-block-wrap-card" ${wrapAttrs}>
        <div class="n-b-cvlink" onclick="window._notesOpenCv('${noteId}','${_esc(block.viewId||'')}','${_cvLabel}')">
          <span class="n-b-cvlink-icon">${_cvIcon}</span>
          <div class="n-b-cvlink-info">
            <div class="n-b-cvlink-name">${_cvLabel}</div>
            <div class="n-b-cvlink-meta">${_cvMode}${_cvMode ? ' · ' : ''}${_cvCount}動画 · 開く →</div>
          </div>
        </div>${ctrlBar}</div>`;
    }
    case 'link': {
      const href = block.url || '';
      const label = block.label || href;
      const desc = block.desc || '';
      return `<div class="n-block-wrap n-block-wrap-card" ${wrapAttrs}>${ctrlBar}
        <div class="n-b-link" onclick="event.stopPropagation();window.open('${_esc(href)}','_blank',\'noopener\')">
          <span class="n-b-link-icon">🔗</span>
          <div class="n-b-link-body">
            <div class="n-b-link-label">${_esc(label)}</div>
            ${desc ? `<div class="n-b-link-desc">${_esc(desc)}</div>` : `<div class="n-b-link-desc">${_esc(href)}</div>`}
          </div>
          <span class="n-b-link-arrow">↗</span>
        </div>
        <button class="n-b-link-edit" onclick="event.stopPropagation();window._notesEditLinkBlock('${noteId}',${idx})" title="編集">✎</button>
      ${ctrlBar}</div>`;
    }
    // テーマで解説ノート（v53.312）: 読むだけのブロック。中身は js/vpanel.js の _opusThemeHtml が描く（AI が作った文・編集はしない）
    case 'opus': return `<div class="n-block-wrap" ${wrapAttrs}>${ctrlBar}${window._opusThemeHtml ? window._opusThemeHtml(block) : ''}</div>`;
    default: return '';
  }
}

// ── inline block editing ──
const _RICH_TAGS = /^(b|strong|i|em|u|s|strike|span|br|font)$/i;
function _sanitizeRichHtml(html) {
  // Strip any tags that aren't safe inline formatting
  return html.replace(/<\/?([a-z][a-z0-9]*)[^>]*>/gi, (match, tag) =>
    _RICH_TAGS.test(tag) ? match : ''
  ).replace(/<br\s*\/?>/gi, '\n');
}

window._notesBlockSave = function(el) {
  // カラム内ブロックの保存
  if (el.dataset.colIdx !== undefined && el.dataset.colIdx !== '') {
    const noteId = el.dataset.noteId;
    const colIdx = parseInt(el.dataset.colIdx);
    const slot = parseInt(el.dataset.colSlot);
    const bIdx = parseInt(el.dataset.colBidx);
    const r = _findNote(noteId);
    if (!r) return;
    const colBlock = r.note.blocks[colIdx];
    if (!colBlock || colBlock.type !== 'col') return;
    const block = colBlock.cols[slot]?.[bIdx];
    if (!block) return;
    const html = el.innerHTML;
    const hasRich = /<(b|strong|i|em|u|s|strike|span|font)[^>]*>/i.test(html);
    if (hasRich) { block.content = _sanitizeRichHtml(html); block.richText = true; }
    else { block.content = el.innerText.replace(/\n{3,}/g, '\n\n').trim(); delete block.richText; }
    r.note.updatedAt = Date.now();
    _save();
    return;
  }
  const noteId = el.dataset.noteId;
  const idx = parseInt(el.dataset.idx);
  const r = _findNote(noteId);
  if (!r) return;
  const block = r.note.blocks[idx];
  if (!block) return;

  const html = el.innerHTML;
  const hasRich = /<(b|strong|i|em|u|s|strike|span|font)[^>]*>/i.test(html);

  if (hasRich) {
    const clean = _sanitizeRichHtml(html);
    if (clean === block.content && block.richText) return;
    block.content = clean;
    block.richText = true;
  } else {
    const text = el.innerText.replace(/\n{3,}/g, '\n\n').trim();
    if (text === block.content && !block.richText) return;
    block.content = text;
    delete block.richText;
  }
  r.note.updatedAt = Date.now();
  _save();
};

const _isTouchDevice = () => 'ontouchstart' in window;

window._notesBlockKeydown = function(el, e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    document.execCommand('insertLineBreak');
    setTimeout(() => window._notesBlockSave(el), 0);
  }
};

function _notesDelConfirm(onOk) {
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:500;background:rgba(0,0,0,.5);display:flex;align-items:flex-end;justify-content:center;padding:0 16px 16px';
  ov.innerHTML = `<div style="background:var(--surface);border-radius:12px;padding:20px 16px;width:100%;max-width:400px;font-family:inherit">
    <div style="font-size:14px;color:var(--text);margin-bottom:16px">このブロックを削除しますか？<br><span style="font-size:12px;color:var(--text3)">この操作は取り消せません。</span></div>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button id="n-dc-cancel" style="padding:7px 16px;border-radius:8px;border:1px solid var(--border);background:var(--surface2);color:var(--text2);font-size:13px;cursor:pointer;font-family:inherit">キャンセル</button>
      <button id="n-dc-ok" style="padding:7px 16px;border-radius:8px;border:none;background:#ef4444;color:#fff;font-size:13px;font-weight:600;cursor:pointer;font-family:inherit">削除する</button>
    </div>
  </div>`;
  document.body.appendChild(ov);
  ov.querySelector('#n-dc-cancel').onclick = () => ov.remove();
  ov.querySelector('#n-dc-ok').onclick = () => { ov.remove(); onOk(); };
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
}

window._notesBlockDel = function(noteId, idx) {
  const r = _findNote(noteId);
  if (!r || r.note.blocks.length <= 1) return;
  _notesDelConfirm(() => {
    const r2 = _findNote(noteId);
    if (!r2) return;
    r2.note.blocks.splice(idx, 1);
    r2.note.updatedAt = Date.now();
    _save();
    _renderNote(noteId);
  });
};

window._notesBlockMove = function(noteId, idx, dir) {
  const r = _findNote(noteId);
  if (!r) return;
  const blocks = r.note.blocks;
  const newIdx = idx + dir;
  if (newIdx < 0 || newIdx >= blocks.length) return;
  [blocks[idx], blocks[newIdx]] = [blocks[newIdx], blocks[idx]];
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

window._notesInsertTextAt = function(noteId, afterIdx) {
  const r = _findNote(noteId);
  if (!r) return;
  r.note.blocks.splice(afterIdx + 1, 0, { type: 'text', content: '' });
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
  setTimeout(() => {
    document.querySelector(`[data-note-id="${noteId}"][data-idx="${afterIdx + 1}"]`)?.focus();
  }, 40);
};

window._notesInsertVideoAt = function(noteId, afterIdx) {
  window._notesInsertAfterIdx = afterIdx;
  window._notesShowVidPicker?.(noteId);
};

window._notesInsertImageAt = function(noteId, afterIdx) {
  window._notesInsertAfterIdx = afterIdx;
  window._notesAddImageBlock?.(noteId);
};

window._notesInsertMapAt = function(noteId, afterIdx, mode) {
  window._notesInsertAfterIdx = afterIdx;
  window._notesAddMapBlock(noteId, mode);
};

window._notesInsertVlAt = function(noteId, afterIdx) {
  window._notesInsertAfterIdx = afterIdx;
  window._notesAddVlBlock(noteId);
};

window._notesDragStart = function(e, noteId, idx, endIdx) {
  _dragSrcNoteId = noteId;
  _dragSrcIdx = idx;
  _dragSrcEndIdx = endIdx ?? idx;
  _dragSrcSlot = null;
  e.dataTransfer.effectAllowed = 'move';
  e.target.closest?.('.n-block-wrap')?.classList.add('n-dragging');
};

window._notesColDragStart = function(e, noteId, colIdx, slot, bIdx) {
  _dragSrcNoteId = noteId;
  _dragSrcIdx = null;
  _dragSrcEndIdx = null;
  _dragSrcSlot = { colIdx, slot, bIdx };
  e.dataTransfer.effectAllowed = 'move';
  e.stopPropagation();
  e.target.closest?.('.n-col-block-wrap')?.classList.add('n-col-dragging');
};

// contenteditable がdragover/dropを横取りするためドキュメントレベルで処理
(function _initNotesDnd() {
  let _dndOverWrap = null;
  let _dndOverSlot = null;

  function _clearHighlights() {
    _dndOverWrap?.classList.remove('n-drag-over');
    _dndOverWrap = null;
    _dndOverSlot?.classList.remove('n-col-slot-over');
    _dndOverSlot = null;
  }

  document.addEventListener('dragover', function(e) {
    if (_dragSrcNoteId == null) return;
    e.preventDefault();
    // colスロット内 → スロットをハイライト（ただしコラム→コラム外はwrapを優先）
    const slotEl = _dragSrcSlot == null
      ? e.target.closest?.('.n-col-slot[data-note-id]')  // top→col
      : null; // col→top では slot ではなく wrap を見る
    const wrapEl = e.target.closest?.('.n-block-wrap[data-note-id]');

    if (slotEl && slotEl !== _dndOverSlot) {
      _clearHighlights();
      _dndOverSlot = slotEl;
      slotEl.classList.add('n-col-slot-over');
    } else if (!slotEl && wrapEl && wrapEl !== _dndOverWrap) {
      _clearHighlights();
      _dndOverWrap = wrapEl;
      wrapEl.classList.add('n-drag-over');
    } else if (!slotEl && !wrapEl) {
      _clearHighlights();
    }
  });

  document.addEventListener('drop', function(e) {
    if (_dragSrcNoteId == null) return;
    e.preventDefault();
    document.querySelectorAll('.n-block-wrap').forEach(el => el.classList.remove('n-drag-over', 'n-dragging'));
    document.querySelectorAll('.n-col-slot').forEach(el => el.classList.remove('n-col-slot-over'));
    document.querySelectorAll('.n-col-block-wrap').forEach(el => el.classList.remove('n-col-dragging'));
    _dndOverWrap = null; _dndOverSlot = null;

    const srcNoteId = _dragSrcNoteId;
    const srcSlot   = _dragSrcSlot;
    const srcIdx    = _dragSrcIdx;
    const srcEndIdx = _dragSrcEndIdx;
    _dragSrcNoteId = null; _dragSrcIdx = null; _dragSrcEndIdx = null; _dragSrcSlot = null;

    const r = _findNote(srcNoteId);
    if (!r) return;

    const slotEl = e.target.closest?.('.n-col-slot[data-note-id]');
    const wrapEl = e.target.closest?.('.n-block-wrap[data-note-id]');

    if (slotEl && slotEl.dataset.noteId === srcNoteId && srcSlot == null) {
      // ── top → col ──
      const dstColIdx = parseInt(slotEl.dataset.colIdx);
      const dstSlot   = parseInt(slotEl.dataset.slot);
      const count     = (srcEndIdx ?? srcIdx) - srcIdx + 1;
      const toMove    = r.note.blocks.slice(srcIdx, srcIdx + count);
      if (toMove.some(mb => mb.type === 'col')) return; // col内にcolは不可
      r.note.blocks.splice(srcIdx, count);
      const adjustedColIdx = dstColIdx > srcIdx ? dstColIdx - count : dstColIdx;
      const dstColBlock = r.note.blocks[adjustedColIdx];
      if (!dstColBlock || dstColBlock.type !== 'col') return;
      if (!dstColBlock.cols[dstSlot]) dstColBlock.cols[dstSlot] = [];
      dstColBlock.cols[dstSlot].push(...toMove);

    } else if (wrapEl && wrapEl.dataset.noteId === srcNoteId && srcSlot != null) {
      // ── col → top ──
      const dst        = parseInt(wrapEl.dataset.idx);
      const srcColBlock = r.note.blocks[srcSlot.colIdx];
      if (!srcColBlock || srcColBlock.type !== 'col') return;
      const [moved] = srcColBlock.cols[srcSlot.slot].splice(srcSlot.bIdx, 1);
      // colIdx 以降の top-level index は変わらない（colブロック自体は残る）
      const insertAt = dst > srcSlot.colIdx ? dst : dst;
      r.note.blocks.splice(insertAt, 0, moved);

    } else if (wrapEl && wrapEl.dataset.noteId === srcNoteId && srcSlot == null) {
      // ── top → top（既存）──
      const dst   = parseInt(wrapEl.dataset.idx);
      const count = (srcEndIdx ?? srcIdx) - srcIdx + 1;
      if (isNaN(dst) || srcIdx === dst) return;
      const moved = r.note.blocks.splice(srcIdx, count);
      const insertAt = dst > srcIdx ? dst - count : dst;
      r.note.blocks.splice(insertAt, 0, ...moved);

    } else {
      return;
    }

    r.note.updatedAt = Date.now();
    _save();
    _renderNote(srcNoteId);
  });

  document.addEventListener('dragend', function() {
    document.querySelectorAll('.n-block-wrap').forEach(el => el.classList.remove('n-drag-over', 'n-dragging'));
    document.querySelectorAll('.n-col-slot').forEach(el => el.classList.remove('n-col-slot-over'));
    document.querySelectorAll('.n-col-block-wrap').forEach(el => el.classList.remove('n-col-dragging'));
    _dndOverWrap = null; _dndOverSlot = null;
    _dragSrcNoteId = null; _dragSrcIdx = null; _dragSrcEndIdx = null; _dragSrcSlot = null;
  });
})();

// モバイル: ブロックタップで ctrl-bar 表示トグル
// _ctrlJustActivated: このタッチで初めてアクティブになったラップを記録（名前変更など即発火を防ぐ）
let _ctrlJustActivated = null;
document.addEventListener('touchstart', function(e) {
  _ctrlJustActivated = null;
  if (e.target.closest('.n-move-gap')) return; // 移動モードのギャップは無視
  // カラム内ブロック (.n-col-block-wrap) を優先処理
  const colWrap = e.target.closest('.n-col-block-wrap');
  if (colWrap) {
    if (e.target.closest('.n-ctrl-bar')) return;
    const allCol = document.querySelectorAll('.n-col-block-wrap.n-ctrl-active');
    const wasActive = colWrap.classList.contains('n-ctrl-active');
    allCol.forEach(el => el.classList.remove('n-ctrl-active'));
    if (!wasActive) { colWrap.classList.add('n-ctrl-active'); _ctrlJustActivated = colWrap; }
    return;
  }
  const wrap = e.target.closest('.n-block-wrap[data-note-id]');
  const allWraps = document.querySelectorAll('.n-block-wrap.n-ctrl-active');
  if (!wrap) {
    allWraps.forEach(el => el.classList.remove('n-ctrl-active'));
    return;
  }
  if (e.target.closest('.n-ctrl-bar')) return;
  const wasActive = wrap.classList.contains('n-ctrl-active');
  allWraps.forEach(el => el.classList.remove('n-ctrl-active'));
  if (!wasActive) { wrap.classList.add('n-ctrl-active'); _ctrlJustActivated = wrap; }
}, { passive: true });

// Touch drag-and-drop for mobile
(function _initNotesTouchDnd() {
  let _src = null;
  let _srcHandle = null;
  let _overWrap = null;
  let _didDrag = false;
  let _startX = 0, _startY = 0;

  // passive:true にして touchstart で preventDefault しない
  // → クリック合成が生き残り、タップで onclick (移動モード起動) が発火する
  document.addEventListener('touchstart', function(e) {
    const handle = e.target.closest('.n-drag-handle');
    if (!handle) return;
    const wrap = handle.closest('.n-block-wrap[data-note-id]');
    if (!wrap) return;
    _src = {
      noteId: wrap.dataset.noteId,
      idx: parseInt(wrap.dataset.idx),
      endIdx: parseInt(wrap.dataset.idxEnd ?? wrap.dataset.idx)
    };
    _srcHandle = handle;
    _didDrag = false;
    _startX = e.touches[0].clientX;
    _startY = e.touches[0].clientY;
  }, { passive: true });

  document.addEventListener('touchmove', function(e) {
    if (!_src) return;
    const dx = Math.abs(e.touches[0].clientX - _startX);
    const dy = Math.abs(e.touches[0].clientY - _startY);
    if (!_didDrag) {
      if (dx < 8 && dy < 8) return; // 閾値未満はまだドラッグ扱いしない
      _didDrag = true;
      _srcHandle?.closest('.n-block-wrap[data-note-id]')?.classList.add('n-dragging');
    }
    e.preventDefault();
    const t = e.touches[0];
    const dragging = document.querySelector('.n-block-wrap.n-dragging');
    if (dragging) dragging.style.visibility = 'hidden';
    const el = document.elementFromPoint(t.clientX, t.clientY);
    if (dragging) dragging.style.visibility = '';
    const wrap = el?.closest('.n-block-wrap[data-note-id]');
    if (wrap === _overWrap) return;
    _overWrap?.classList.remove('n-drag-over');
    _overWrap = wrap || null;
    wrap?.classList.add('n-drag-over');
  }, { passive: false });

  document.addEventListener('touchend', function(e) {
    if (!_src) return;
    document.querySelectorAll('.n-block-wrap').forEach(el => el.classList.remove('n-drag-over', 'n-dragging'));

    if (!_didDrag) {
      // タップ: touchend で preventDefault して click 合成を止め、ここで直接起動
      // （click に任せると指の微動で合成されないことがある）
      e.preventDefault();
      const handle = _srcHandle;
      const { noteId, idx } = _src;
      _src = null; _srcHandle = null; _overWrap = null;
      const colWrap = handle?.closest('.n-col-block-wrap');
      if (colWrap) {
        const slotEl = colWrap.closest('.n-col-slot');
        const colIdx = parseInt(slotEl?.dataset.colIdx);
        const slot   = parseInt(slotEl?.dataset.slot);
        const bIdx   = [...(slotEl?.querySelectorAll(':scope > .n-col-block-wrap') || [])].indexOf(colWrap);
        if (!isNaN(colIdx) && !isNaN(slot) && bIdx >= 0)
          window._notesColMoveStart(noteId, colIdx, slot, bIdx);
      } else {
        window._notesMoveStart(noteId, idx);
      }
      return;
    }

    // ドラッグ判定: 既存 DnD 実行
    const wrap = _overWrap;
    _overWrap = null;
    const { noteId: srcNoteId, idx: src, endIdx: srcEnd } = _src;
    _src = null; _srcHandle = null; _didDrag = false;
    if (!wrap) return;
    const targetNoteId = wrap.dataset.noteId;
    const dst = parseInt(wrap.dataset.idx);
    if (targetNoteId !== srcNoteId || isNaN(dst) || src === dst) return;
    const r = _findNote(targetNoteId);
    if (!r) return;
    const blocks = r.note.blocks;
    const count = srcEnd - src + 1;
    const moved = blocks.splice(src, count);
    const insertAt = dst > src ? dst - count : dst;
    blocks.splice(insertAt, 0, ...moved);
    r.note.updatedAt = Date.now();
    _save();
    _renderNote(targetNoteId);
  });
})();

window._notesSave = function(noteId) {
  const btn = document.getElementById('n-save-btn-' + noteId);
  if (btn) { btn.textContent = '✅ 保存済み'; btn.disabled = true; setTimeout(() => { if (btn) { btn.textContent = '💾 保存'; btn.disabled = false; } }, 2000); }
  window._firebaseSaveNotes?.({ folders: _data, root: _root });
};

window._notesHeaderSave = function() {
  const lbl = document.getElementById('nHeaderSaveLbl');
  const btn = document.getElementById('nHeaderSaveBtn');
  if (btn) btn.disabled = true;
  if (lbl) lbl.textContent = '保存中…';
  window._firebaseSaveNotes?.({ folders: _data, root: _root });
  setTimeout(() => {
    if (lbl) lbl.textContent = '完了';
    setTimeout(() => { if (lbl) lbl.textContent = '保存'; if (btn) btn.disabled = false; }, 1500);
  }, 600);
};

window._notesAddTextBlock = function(noteId) {
  const r = _findNote(noteId);
  if (!r) return;
  _blocksInsertOrPush(r.note.blocks, { type: 'text', content: '' });
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
  setTimeout(() => {
    const all = document.querySelectorAll(`[data-note-id="${noteId}"][contenteditable]`);
    all[all.length - 1]?.focus();
  }, 40);
};

// ── carousel & inline helpers ──

function _renderCarouselGroup(group, noteId) {
  const firstIdx = group[0].idx;
  const lastIdx  = group[group.length - 1].idx;
  const cards = group.map(({ block: b, idx }, gi) => {
    const thumbSrc = _blockThumbUrl(b);
    const thumbEl = thumbSrc
      ? `<img src="${thumbSrc}" loading="lazy" style="width:100%;height:100%;object-fit:cover" onerror="this.replaceWith(Object.assign(document.createElement('span'),{style:'font-size:22px',textContent:'🎥'}))">`
      : `<span style="font-size:22px">🎥</span>`;
    const v = (window.videos || []).find(x => x.id === b.videoId);
    const prevTitle = gi === 0 ? 'カルーセルから外して上へ' : '左へ';
    const nextTitle = gi === group.length - 1 ? 'カルーセルから外して下へ' : '右へ';
    const prevBtn = `<button class="n-vc-prev" title="${prevTitle}" onclick="event.stopPropagation();window._notesBlockMove('${noteId}',${idx},-1)">←</button>`;
    const nextBtn = `<button class="n-vc-next" title="${nextTitle}" onclick="event.stopPropagation();window._notesBlockMove('${noteId}',${idx},1)">→</button>`;
    const cardDrag = `<div class="n-vc-drag" draggable="true" title="ドラッグして移動"
      ondragstart="event.stopPropagation();window._notesDragStart(event,'${noteId}',${idx},${idx})">⠿</div>`;
    return `<div class="n-vc-card" onclick="window._notesOpenVPanel?.('${_esc(noteId)}','${_esc(b.videoId)}')">
      <div class="n-vc-thumb">${thumbEl}</div>
      <div class="n-vc-info">
        <div class="n-vc-ttl">${_esc(b.title || b.videoId || '')}</div>
        <div class="n-vc-ch">${_esc(b.channel || v?.channel || v?.ch || '')}</div>
      </div>
      ${prevBtn}${nextBtn}${cardDrag}
      <button class="n-vc-del" title="削除"
        onclick="event.stopPropagation();window._notesBlockDel('${noteId}',${idx})">✕</button>
      <button class="n-vc-mode" title="インラインに切替"
        onclick="event.stopPropagation();window._notesVidToggleMode('${noteId}',${idx})">📺</button>
    </div>`;
  }).join('');
  const groupDrag = `<div class="n-drag-handle" draggable="true" title="ドラッグして並び替え"
    ondragstart="window._notesDragStart(event,'${noteId}',${firstIdx},${lastIdx})">⠿</div>`;
  return `<div class="n-block-wrap n-block-wrap-carousel" data-note-id="${noteId}" data-idx="${firstIdx}" data-idx-end="${lastIdx}">
    <div class="n-vc-scroll">${cards}</div>${groupDrag}
  </div>`;
}

function _insertStrip(noteId, afterIdx) {
  return `<div class="n-ins-strip">
    <div class="n-ins-line"></div>
    <button class="n-ins-btn" onclick="window._notesInsertTextAt('${noteId}',${afterIdx})">テキスト</button>
    <button class="n-ins-btn" onclick="window._notesInsertVideoAt('${noteId}',${afterIdx})">動画</button>
    <button class="n-ins-btn" onclick="window._notesInsertImageAt('${noteId}',${afterIdx})">画像</button>
    <button class="n-ins-btn" onclick="window._notesInsertColAt('${noteId}',${afterIdx})">カラム</button>
    <button class="n-ins-btn" onclick="window._notesInsertMapAt('${noteId}',${afterIdx},'mind')">マインドマップ</button>
    <button class="n-ins-btn" onclick="window._notesInsertMapAt('${noteId}',${afterIdx})">Map</button>
    <button class="n-ins-btn" onclick="window._notesInsertVlAt('${noteId}',${afterIdx})">リスト</button>
    <button class="n-ins-btn" onclick="window._notesInsertCvAt('${noteId}',${afterIdx})">カスタムビュー</button>
    <button class="n-ins-btn" onclick="window._notesInsertLinkAt('${noteId}',${afterIdx})">🔗 リンク</button>
    <div class="n-ins-line"></div>
  </div>`;
}

function _renderBlocks(blocks, noteId) {
  const parts = [];
  const total = blocks.length;
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i];
    if (b.type === 'col') {
      parts.push(_renderColBlock(b, i, noteId));
      if (i < blocks.length - 1) parts.push(_insertStrip(noteId, i));
      i++;
    } else {
      parts.push(_blockHTML(b, i, noteId, total));
      if (i < blocks.length - 1) parts.push(_insertStrip(noteId, i));
      i++;
    }
  }
  return parts.join('');
}

function _renderColBlock(b, idx, noteId) {
  const ratio = b.ratio || [50, 50];
  const cols = b.cols || [[], []];
  const gridCols = ratio.map(r => `${r}fr`).join(' ');
  const ratioKey = ratio.join('-');
  const presets = [[[50,50],'1:1'],[[33,67],'1:2'],[[67,33],'2:1'],[[25,75],'1:3'],[[75,25],'3:1']];
  const ratioHTML = presets.map(([r, label]) => {
    const [l, rv] = r;
    return `<button class="n-col-ratio-btn${r.join('-') === ratioKey ? ' active' : ''}"
      onclick="window._notesColRatio('${noteId}',${idx},'${r.join('-')}')">
      <span class="n-col-ratio-bar"><span style="flex:${l}"></span><span style="flex:${rv}"></span></span>${label}</button>`;
  }).join('');
  const slotsHTML = [0, 1].map(slot => {
    const slotBlocks = cols[slot] || [];
    const blocksHTML = slotBlocks.map((sb, bIdx) => _colBlockHTML(sb, bIdx, noteId, idx, slot, slotBlocks.length)).join('');
    return `<div class="n-col-slot" data-note-id="${noteId}" data-col-idx="${idx}" data-slot="${slot}">
      ${blocksHTML}
      <div class="n-col-slot-add">
        <button onclick="window._notesColAddText('${noteId}',${idx},${slot})">＋ テキスト</button>
        <button onclick="window._notesColAddVid('${noteId}',${idx},${slot})">＋ 動画</button>
        <button onclick="window._notesColAddImg('${noteId}',${idx},${slot})">＋ 画像</button>
        <button onclick="window._notesColAddMap('${noteId}',${idx},${slot},'mind')">＋ マインドマップ</button>
        <button onclick="window._notesColAddMap('${noteId}',${idx},${slot})">＋ Map</button>
        <button onclick="window._notesColAddVl('${noteId}',${idx},${slot})">＋ リスト</button>
        <button onclick="window._notesColAddCv('${noteId}',${idx},${slot})">＋ カスタムビュー</button>
      </div>
    </div>`;
  }).join('');
  return `<div class="n-block-wrap n-block-col" data-note-id="${noteId}" data-idx="${idx}">
    <div class="n-col-toolbar">
      <div class="n-col-ratios">${ratioHTML}</div>
      <button class="n-col-del" onclick="window._notesBlockDel('${noteId}',${idx})" title="カラムを削除">✕</button>
    </div>
    <div class="n-col-grid" style="grid-template-columns:${gridCols}">${slotsHTML}</div>
  </div>`;
}

function _colBlockHTML(b, bIdx, noteId, colIdx, slot, total) {
  const drag = `<div class="n-drag-handle" draggable="true" title="クリック: 移動モード / ドラッグ: 並び替え"
    ondragstart="window._notesColDragStart(event,'${noteId}',${colIdx},${slot},${bIdx})"
    onclick="event.stopPropagation();window._notesColMoveStart('${noteId}',${colIdx},${slot},${bIdx})">⠿</div>`;
  const upBtn = bIdx > 0
    ? `<button class="n-block-move n-block-up" title="上へ" onclick="event.stopPropagation();window._notesColBlockMove('${noteId}',${colIdx},${slot},${bIdx},-1)">↑</button>`
    : `<button class="n-block-move n-block-up n-ctrl-dis" tabindex="-1">↑</button>`;
  const dnBtn = bIdx < total - 1
    ? `<button class="n-block-move n-block-dn" title="下へ" onclick="event.stopPropagation();window._notesColBlockMove('${noteId}',${colIdx},${slot},${bIdx},1)">↓</button>`
    : `<button class="n-block-move n-block-dn n-ctrl-dis" tabindex="-1">↓</button>`;
  const del = `<button class="n-block-del" title="削除" onclick="event.stopPropagation();window._notesColDelBlock('${noteId}',${colIdx},${slot},${bIdx})">✕</button>`;
  const ctrlBar = `<div class="n-ctrl-bar">${drag}<span class="n-ctrl-sep"></span>${upBtn}${dnBtn}<span class="n-ctrl-sep"></span>${del}</div>`;
  const type = b.type || 'text';

  if (type === 'video') {
    const colKey = `col-${colIdx}-${slot}-${bIdx}`;
    const platform = b.platform || 'youtube';
    const rawId = b.videoId || '';
    const isYT = platform === 'youtube';
    const isGD = platform === 'gdrive';
    const ytId = b.ytId || (isYT ? rawId : '');
    const gdId = isGD ? rawId.replace(/^gd-/, '') : '';
    const isVM = platform === 'vimeo' || platform === 'vm';
    const libV = (window.videos || []).find(v => v.id === rawId || v.ytId === rawId);
    const chapters = libV?.ytChapters || [];
    const hasChapters = chapters.length > 0;
    const vmThumb = isVM
      ? (libV?.thumb && !libV.thumb.includes('vumbnail.com') ? libV.thumb
        : b.thumb && !b.thumb.includes('vumbnail.com') ? b.thumb : '')
      : '';
    const thumbUrl = ytId ? `https://img.youtube.com/vi/${ytId}/mqdefault.jpg`
                   : isGD && gdId ? `https://drive.google.com/thumbnail?id=${gdId}&sz=w120`
                   : isVM ? vmThumb : '';
    const title = b.title || rawId || '(無題)';
    const channel = libV?.ch || libV?.channel || b.channel || '';
    const duration = _fmtDur(libV?.duration || b.duration);
    return `<div class="n-col-block-wrap">
      ${ctrlBar}
      <div class="n-iv-node" id="n-iv-${noteId}-${colKey}" data-note-id="${noteId}" data-col-key="${colKey}" data-platform="${platform}" style="max-width:${b.vidWidth||100}%">
        <div class="n-vl-row-hdr">
          <div class="n-vl-thumb">${thumbUrl ? `<img src="${thumbUrl}" loading="lazy" onerror="this.style.display='none'">` : ''}</div>
          <div class="n-vl-info">
            <div class="n-vl-ttl" title="${_esc(title)}">${_esc(title)}</div>
            ${channel ? `<div class="n-vl-meta"><span class="n-vl-ch">${_esc(channel)}</span></div>` : ''}
          </div>
          ${duration ? `<div class="n-vl-dur">${_esc(duration)}</div>` : ''}
          <button class="n-vl-play-btn n-iv-expand-btn" title="インラインで再生"
            onclick="event.stopPropagation();window._notesColIvToggle('${noteId}',${colIdx},${slot},${bIdx})">▶</button>
          <button class="n-iv-hdr-btn" title="メニュー"
            onclick="event.stopPropagation();window._notesColVidMenu('${noteId}',${colIdx},${slot},${bIdx},this)">⋮</button>
        </div>
        <div class="n-iv-content" style="display:none">
          <div class="n-iv-vid-wrap" id="n-iv-vid-${noteId}-${colKey}" data-platform="${platform}"></div>
          ${hasChapters ? `<div class="n-iv-chap-section" id="n-iv-chap-${noteId}-${colKey}">
            <div class="n-iv-chap-hdr"
              onclick="event.stopPropagation();window._notesIvTogChap('${noteId}','${colKey}')">
              <span class="n-iv-chap-label">📑 チャプター (${chapters.length})</span>
              <span class="n-iv-toggle">∨</span>
            </div>
            <div class="n-iv-chap-list" style="display:none"></div>
          </div>` : ''}
          <div class="n-iv-ab-section" id="n-iv-ab-${noteId}-${colKey}">
            <div class="n-iv-ab-hdr"
              onclick="event.stopPropagation();window._nbviTogAb('${noteId}-${colKey}')">
              <span class="n-iv-ab-label">🔁 ループ再生</span>
              <span class="n-iv-status-badge">未設定</span>
              <span class="n-iv-toggle">∨</span>
            </div>
          </div>
          <div class="n-iv-bm-section" id="n-iv-bm-${noteId}-${colKey}">
            <div class="n-iv-bm-hdr"
              onclick="event.stopPropagation();window._notesIvTogBm('${noteId}','${colKey}')">
              <span class="n-iv-bm-label">📌 ブックマーク</span>
              <button class="n-iv-bm-add-btn"
                onclick="event.stopPropagation();window._notesIvBmAddNow('${noteId}','${colKey}')">＋ 現在位置</button>
              <span class="n-iv-toggle">∨</span>
            </div>
            <div class="n-iv-bm-list" style="display:none"></div>
          </div>
          <div class="n-iv-memo-section" id="n-iv-memo-${noteId}-${colKey}" style="display:none">
            <div class="n-iv-memo-hdr">📝 動画メモ（Vパネルと共有）</div>
            <textarea class="n-iv-memo-area" id="n-iv-memo-ta-${noteId}-${colKey}"
              placeholder="この動画についてのメモ..."
              onblur="window._notesIvSaveMemo('${noteId}','${colKey}',this.value)"></textarea>
          </div>
        </div>
      </div>
    </div>`;
  }

  if (type === 'image' && b.snapId) {
    return `<div class="n-col-block-wrap">
      ${ctrlBar}
      <div id="n-snap-${_esc(b.snapId)}" class="n-snap-section"></div>
    </div>`;
  }

  if (type === 'map') {
    const nodeCount = (b.nodes || []).length;
    const edgeCount = (b.edges || []).length;
    return `<div class="n-col-block-wrap">
      ${ctrlBar}
      <div class="n-b-map">
        <div class="n-b-map-icon">${b.mode === 'mind' ? '🧠' : '🗺'}</div>
        <div class="n-b-map-info">
          <div class="n-b-map-name">${_esc(b.name || 'マップ')}</div>
          <div class="n-b-map-meta">${b.mode === 'mind' ? `${nodeCount}ノード` : `${nodeCount}ノード · ${edgeCount}接続`}</div>
        </div>
        <div class="n-b-map-open" onclick="event.stopPropagation();window._notesColOpenMap('${noteId}',${colIdx},${slot},${bIdx})">編集 →</div>
      </div>
    </div>`;
  }

  if (type === 'vidlist') {
    const path = `${colIdx}.${slot}.${bIdx}`;
    return `<div class="n-col-block-wrap">${ctrlBar}${_renderVidlistCard(b, path, noteId)}</div>`;
  }

  if (type === 'customview') {
    const _cvv = (window._cvGetViews?.() || []).find(v => v.id === b.viewId);
    const _cvlbl = _cvv ? _esc(_cvv.label || '無名ビュー') : '（削除済み）';
    const _cvico = _cvv ? (_cvv.saveMode === 'dynamic' ? '🔄' : '📌') : '📊';
    const _cvcnt = _cvv ? (_cvv.videoIds||[]).length : 0;
    return `<div class="n-col-block-wrap">${ctrlBar}
      <div class="n-b-cvlink" onclick="window._notesOpenCv('${noteId}','${_esc(b.viewId||'')}','${_cvlbl}')">
        <span class="n-b-cvlink-icon">${_cvico}</span>
        <div class="n-b-cvlink-info">
          <div class="n-b-cvlink-name">${_cvlbl}</div>
          <div class="n-b-cvlink-meta">${_cvcnt}動画 · 開く →</div>
        </div>
      </div></div>`;
  }

  const tag = type === 'h2' ? 'h2' : type === 'quote' ? 'blockquote' : 'div';
  const cls = `n-b-${type} n-editable`;
  const placeholder = type === 'h2' ? '見出し' : type === 'quote' ? '引用' : 'テキストを入力…';
  const content = b.richText ? (b.content || '') : _esc(b.content || '').replace(/\n/g, '<br>');
  return `<div class="n-col-block-wrap">
    ${ctrlBar}
    <${tag} class="${cls}" contenteditable="true" placeholder="${placeholder}"
      data-note-id="${noteId}" data-col-idx="${colIdx}" data-col-slot="${slot}" data-col-bidx="${bIdx}"
      onblur="window._notesBlockSave(this)">${content}</${tag}>
  </div>`;
}

window._notesOpenVPanel = function(noteId, videoId) {
  const r = _findNote(noteId);
  if (!r) { window.openVPanel?.(videoId); return; }
  const vids = (window.videos || []);
  const noteVids = r.note.blocks
    .filter(b => b.type === 'video' && b.videoId)
    .map(b => vids.find(v => v.id === b.videoId))
    .filter(Boolean);
  window._noteVidList = noteVids.length ? noteVids : null;
  window.openVPanel?.(videoId);
};

window._notesAddColBlock = function(noteId) {
  const r = _findNote(noteId);
  if (!r) return;
  _blocksInsertOrPush(r.note.blocks, {
    type: 'col', ratio: [50, 50],
    cols: [[{ type: 'text', content: '' }], [{ type: 'text', content: '' }]],
  });
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

window._notesColRatio = function(noteId, idx, ratioStr) {
  const r = _findNote(noteId);
  if (!r) return;
  const b = r.note.blocks[idx];
  if (!b || b.type !== 'col') return;
  b.ratio = ratioStr.split('-').map(Number);
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

window._notesColAddText = function(noteId, idx, slot) {
  const r = _findNote(noteId);
  if (!r) return;
  const b = r.note.blocks[idx];
  if (!b || b.type !== 'col') return;
  if (!b.cols[slot]) b.cols[slot] = [];
  b.cols[slot].push({ type: 'text', content: '' });
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
  setTimeout(() => {
    const all = document.querySelectorAll(`[data-col-idx="${idx}"][data-col-slot="${slot}"][contenteditable]`);
    all[all.length - 1]?.focus();
  }, 40);
};

window._notesColDelBlock = function(noteId, idx, slot, bIdx) {
  const r = _findNote(noteId);
  if (!r) return;
  const b = r.note.blocks[idx];
  if (!b || b.type !== 'col') return;
  _notesDelConfirm(() => {
    const r2 = _findNote(noteId);
    if (!r2) return;
    const b2 = r2.note.blocks[idx];
    if (!b2 || b2.type !== 'col') return;
    b2.cols[slot].splice(bIdx, 1);
    r2.note.updatedAt = Date.now();
    _save();
    _renderNote(noteId);
  });
};

window._notesInsertColAt = function(noteId, afterIdx) {
  window._notesInsertAfterIdx = afterIdx;
  window._notesAddColBlock(noteId);
};

window._notesColAddVid = function(noteId, idx, slot) {
  window._notesColContext = { noteId, colIdx: idx, slot };
  window._notesShowVidPicker?.(noteId);
};

window._notesColAddImg = function(noteId, idx, slot) {
  const r = _findNote(noteId);
  if (!r) return;
  const colBlock = r.note.blocks[idx];
  if (!colBlock || colBlock.type !== 'col') return;
  const snapId = 'note_' + noteId + '_' + Date.now().toString(36);
  if (!colBlock.cols[slot]) colBlock.cols[slot] = [];
  colBlock.cols[slot].push({ type: 'image', snapId, refs: [] });
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
  setTimeout(() => _initNoteSnapForCol(noteId, snapId, idx, slot), 50);
};

window._notesColAddMap = function(noteId, idx, slot, mode) {
  const r = _findNote(noteId);
  if (!r) return;
  const colBlock = r.note.blocks[idx];
  if (!colBlock || colBlock.type !== 'col') return;
  if (!colBlock.cols[slot]) colBlock.cols[slot] = [];
  colBlock.cols[slot].push(_newMapBlock(mode));
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

window._notesColAddVl = function(noteId, idx, slot) {
  const r = _findNote(noteId);
  if (!r) return;
  const colBlock = r.note.blocks[idx];
  if (!colBlock || colBlock.type !== 'col') return;
  if (!colBlock.cols[slot]) colBlock.cols[slot] = [];
  colBlock.cols[slot].push({ type: 'vidlist', name: '関連動画', mode: 'manual', ids: [], max: 50, sort: { key: 'addedAt', asc: false } });
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

window._notesColAddCv = function(noteId, colIdx, slot) {
  const views = window._cvGetViews?.() || [];
  if (!views.length) { window.toast?.('カスタムビューがありません', 2000); return; }
  let overlay = document.getElementById('n-cv-picker-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'n-cv-picker-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    document.body.appendChild(overlay);
  }
  overlay.innerHTML = `<div style="background:var(--surface);border-radius:14px;padding:18px 16px;min-width:260px;max-width:88vw;max-height:70vh;overflow-y:auto;box-shadow:0 20px 60px rgba(0,0,0,.5)">
    <div style="font-size:13px;font-weight:700;color:var(--text);margin-bottom:10px">📊 カスタムビューを選択</div>
    ${views.map(v => {
      const icon = v.saveMode === 'dynamic' ? '🔄' : '📌';
      const cnt  = (v.videoIds||[]).length;
      return `<div onclick="window._notesColPickCv('${noteId}',${colIdx},${slot},'${v.id}');document.getElementById('n-cv-picker-overlay')?.remove()"
        style="padding:9px 12px;border-radius:8px;cursor:pointer;transition:background .12s;display:flex;align-items:center;gap:8px"
        onmouseover="this.style.background='var(--surface2)'" onmouseout="this.style.background='transparent'">
        <span style="font-size:15px">${icon}</span>
        <div style="min-width:0">
          <div style="font-size:12px;font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${_esc(v.label||'無名ビュー')}</div>
          <div style="font-size:10px;color:var(--text3)">${cnt}動画</div>
        </div>
      </div>`;
    }).join('')}
    <button onclick="document.getElementById('n-cv-picker-overlay')?.remove()"
      style="margin-top:10px;width:100%;padding:7px;border-radius:8px;border:1.5px solid var(--border);background:none;color:var(--text2);font-size:12px;cursor:pointer;font-family:inherit">キャンセル</button>
  </div>`;
};

window._notesColPickCv = function(noteId, colIdx, slot, viewId) {
  const r = _findNote(noteId);
  if (!r) return;
  const colBlock = r.note.blocks[colIdx];
  if (!colBlock || colBlock.type !== 'col') return;
  if (!colBlock.cols[slot]) colBlock.cols[slot] = [];
  colBlock.cols[slot].push({ type: 'customview', viewId });
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

window._notesColVidToggle = function(noteId, colIdx, slot, bIdx) {
  const playerId = `n-col-player-${noteId}-${colIdx}-${slot}-${bIdx}`;
  const player = document.getElementById(playerId);
  if (!player) return;
  const isOpen = player.classList.contains('open');
  document.querySelectorAll('.n-bvi-player.open').forEach(p => { p.classList.remove('open'); p.innerHTML = ''; });
  if (isOpen) return;
  const r = _findNote(noteId);
  if (!r) return;
  const colBlock = r.note.blocks[colIdx];
  if (!colBlock || colBlock.type !== 'col') return;
  const b = (colBlock.cols[slot] || [])[bIdx];
  if (!b?.videoId) return;
  const platform = b.platform || 'youtube';
  const iframe = document.createElement('iframe');
  if (platform === 'gdrive') {
    const fileId = b.videoId.startsWith('gd-') ? b.videoId.slice(3) : b.videoId;
    iframe.src = `https://drive.google.com/file/d/${fileId}/preview`;
  } else if (platform === 'vimeo') {
    const hash = b.vmHash ? `h=${b.vmHash}&` : '';
    iframe.src = `https://player.vimeo.com/video/${b.videoId}?${hash}autoplay=1`;
  } else {
    iframe.src = `https://www.youtube.com/embed/${b.ytId || b.videoId}?autoplay=1&rel=0`;
  }
  iframe.allow = 'autoplay; encrypted-media; fullscreen';
  iframe.allowFullscreen = true;
  player.innerHTML = '';
  player.appendChild(iframe);
  player.classList.add('open');
};

window._notesVidToggleMode = function(noteId, idx) {
  const r = _findNote(noteId);
  if (!r) return;
  const b = r.note.blocks[idx];
  if (!b || b.type !== 'video') return;
  b.viewMode = (b.viewMode === 'inline') ? 'carousel' : 'inline';
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

function _nBviClose(k) {
  if (_nBviTmr[k]) { clearInterval(_nBviTmr[k]); delete _nBviTmr[k]; }
  if (_nBviYtP[k]) { try { _nBviYtP[k].destroy(); } catch(e) {} delete _nBviYtP[k]; }
  if (_nBviVmP[k]) { try { _nBviVmP[k].destroy(); } catch(e) {} delete _nBviVmP[k]; delete _nBviVmT[k]; }
  if (_nBviGdV[k]) { try { _nBviGdV[k].pause(); } catch(e) {} delete _nBviGdV[k]; }
  clearTimeout(_nBviGdSeekTmr[k]); delete _nBviGdSeekTmr[k]; delete _nBviGdIntTime[k];
  clearTimeout(_nBviGdStallTmr[k]); delete _nBviGdStallTmr[k];
}

function _nBviStartTimer(k) {
  if (_nBviTmr[k]) return;
  _nBviTmr[k] = setInterval(() => {
    const st = _nBviGetAb(k);
    // AB body 非表示 & ループ無効なら iframe へ postMessage を送らない
    // （YouTubeのコントロール自動非表示タイマーが postMessage 受信でリセットされるのを回避）
    if (!st.abOpen && !st.looping) return;
    const t = _nBviCurTime(k);
    const sl = document.getElementById('n-bvi-ab-sl-' + k);
    if (sl) sl.value = t;
    const disp = document.getElementById('n-bvi-ab-disp-' + k);
    if (disp) disp.textContent = _nBviFmt(st.activeTab === 'a' ? (st.a ?? t) : (st.b ?? t));
    if (st.looping && st.a != null && st.b != null && t >= st.b) _nBviSeekTo(k, st.a);
  }, 200);
}

window._notesVidTogglePlayer = function(noteId, idx) {
  const k = _nBviKey(noteId, idx);
  const playerId = 'n-bvi-player-' + noteId + '-' + idx;
  const playerEl = document.getElementById(playerId);
  if (!playerEl) return;
  const isOpen = playerEl.classList.contains('open');
  // close all open players
  document.querySelectorAll('.n-bvi-player.open').forEach(p => {
    const m = p.id.match(/^n-bvi-player-(.+)-(\d+)$/);
    if (m) _nBviClose(_nBviKey(m[1], +m[2]));
    p.classList.remove('open');
    p.innerHTML = '';
  });
  if (isOpen) return;

  const r = _findNote(noteId);
  if (!r) return;
  const b = r.note.blocks[idx];
  if (!b?.videoId) return;
  const platform = b.platform || 'youtube';
  const widthPct = b.vidWidth || 100;

  // init bookmarks from library video
  const libV = _nBviGetLibV(noteId, idx);
  const st = _nBviGetAb(k);
  if (libV?.bookmarks?.length && !(st.bookmarks || []).length) {
    st.bookmarks = (libV.bookmarks || []).map(bm => {
      const o = { a: bm.time ?? bm.a ?? 0, label: bm.label || '', note: bm.note || '' };
      const end = bm.endTime ?? bm.b;
      if (end != null) o.b = end;
      return o;
    });
  }
  if (!st.bookmarks) st.bookmarks = [];

  // build container
  playerEl.innerHTML = '';
  const vidWrap = document.createElement('div');
  vidWrap.id = 'n-bvi-vid-' + k;
  vidWrap.style.cssText = 'width:100%;aspect-ratio:16/9;background:#000;position:relative';
  playerEl.appendChild(vidWrap);

  // ctrl row
  const ctrlRow = document.createElement('div');
  ctrlRow.className = 'n-bvi-ctrl';
  ctrlRow.innerHTML = `<span>📺 再生中</span>
    <label style="display:flex;align-items:center;gap:4px;font-size:10px;color:var(--text2)">
      幅 <input type="range" min="30" max="100" step="5" value="${widthPct}"
        style="width:80px" oninput="window._notesVidResize('${noteId}',${idx},+this.value)">
      <span id="n-bvi-w-${noteId}-${idx}">${widthPct}%</span>
    </label>
    <button onclick="window._notesVidTogglePlayer('${noteId}',${idx})">▲ 閉じる</button>`;
  playerEl.appendChild(ctrlRow);

  const isApiPlatform = (platform === 'youtube' && !b.isPlaylist) || platform === 'vimeo';

  // AB section (YT/Vimeo only)
  if (isApiPlatform) {
    const abSec = document.createElement('div');
    abSec.className = 'ab-section';
    const statusBadge = st.a != null && st.b != null
      ? `<span class="ab-status-badge active">${_nBviFmt(st.a)}〜${_nBviFmt(st.b)}</span>`
      : `<span class="ab-status-badge">未設定</span>`;
    abSec.innerHTML = `<div class="ab-hdr" onclick="window._nbviTogAb('${k}')">
      <span class="ab-hdr-label">🔁 ループ再生</span>${statusBadge}
      <span class="ab-toggle">${st.abOpen ? '∧' : '∨'}</span>
    </div>${st.abOpen ? _nBviAbBodyHTML(k, st) : ''}`;
    playerEl.appendChild(abSec);
  }

  // bookmark section
  const bmSec = document.createElement('div');
  bmSec.className = 'bm-section';
  const bms = st.bookmarks;
  const bmOpen = st.bmOpen !== false;
  const bmList = bms.length
    ? bms.map((bm, i) => _nBviBmItemHTML(k, noteId, idx, bm, i)).join('')
    : '<div style="color:var(--text3);font-size:11px;padding:4px 0">ブックマークなし</div>';
  bmSec.innerHTML = `<div class="bm-hdr" onclick="window._nbviTogBm('${k}')">
    <span class="bm-hdr-label" id="n-bvi-bm-lbl-${k}">📌 ブックマーク${bms.length ? ' (' + bms.length + ')' : ''}</span>
    <button class="bm-add-btn" onclick="event.stopPropagation();window._nbviAddBmNow('${k}','${noteId}',${idx})">＋ 現在位置</button>
    <span class="bm-toggle">${bmOpen ? '∧' : '∨'}</span>
  </div>
  ${bmOpen ? `<div class="bm-list" id="n-bvi-bm-list-${k}">${bmList}</div>` : ''}`;
  playerEl.appendChild(bmSec);

  // memo section
  const memo = libV?.memo || '';
  const memoSec = document.createElement('div');
  memoSec.style.cssText = 'padding:6px 8px;border-top:1px solid var(--border)';
  memoSec.innerHTML = `<div style="font-size:10px;color:var(--text3);margin-bottom:3px">📝 メモ（VPanel共有）</div>
    <textarea id="n-bvi-memo-${k}" rows="3"
      style="width:100%;font-size:11px;padding:4px 6px;border:1px solid var(--border);border-radius:4px;background:var(--surface);color:var(--text);resize:vertical;box-sizing:border-box;font-family:inherit"
      onchange="window._nbviSaveMemo('${k}','${noteId}',${idx})"
    >${_esc(memo)}</textarea>`;
  playerEl.appendChild(memoSec);

  // apply width
  const wrap = document.getElementById('n-vid-wrap-' + noteId + '-' + idx);
  if (wrap) wrap.style.maxWidth = widthPct + '%';
  playerEl.classList.add('open');

  // init player
  if (platform === 'youtube') {
    if (b.isPlaylist) {
      // プレイリスト: iframe embed（videoseries）
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube.com/embed/videoseries?list=${b.videoId}&autoplay=1&rel=0`;
      iframe.allow = 'autoplay; encrypted-media; fullscreen';
      iframe.allowFullscreen = true;
      iframe.style.cssText = 'border:none;display:block;width:100%;height:100%';
      vidWrap.appendChild(iframe);
    } else {
    const ytId = b.ytId || b.videoId;
    const doInit = () => {
      if (!document.getElementById('n-bvi-vid-' + k)) return;
      _nBviYtP[k] = new YT.Player('n-bvi-vid-' + k, {
        videoId: ytId,
        playerVars: { rel: 0, modestbranding: 1, autoplay: 1, playsinline: 1 },
        events: {
          onReady: e => {
            const dur = e.target.getDuration();
            const sl = document.getElementById('n-bvi-ab-dur-' + k);
            if (sl) document.getElementById('n-bvi-ab-dur-' + k).textContent = _nBviFmt(dur);
            const abSl = document.getElementById('n-bvi-ab-sl-' + k);
            if (abSl && dur > 0) abSl.max = Math.ceil(dur);
            _nBviStartTimer(k);
          }
        }
      });
    };
    if (window.YT && window.YT.Player) { doInit(); }
    else {
      if (!document.getElementById('yt-iframe-api-script')) {
        const tag = document.createElement('script');
        tag.id = 'yt-iframe-api-script';
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
      }
      const prev = window._pendingYTInit;
      window._pendingYTInit = function() { if (prev) prev(); doInit(); };
    }
    } // end !isPlaylist
  } else if (platform === 'vimeo') {
    const hash = b.vmHash ? `?h=${b.vmHash}` : '';
    const iframe = document.createElement('iframe');
    iframe.src = `https://player.vimeo.com/video/${b.videoId}${hash}`;
    iframe.allow = 'autoplay; encrypted-media; fullscreen';
    iframe.allowFullscreen = true;
    iframe.style.cssText = 'border:none;display:block;width:100%;height:100%';
    vidWrap.appendChild(iframe);
    _nBviLoadVimeoApi(() => {
      try {
        const vm = new Vimeo.Player(iframe);
        _nBviVmP[k] = vm;
        _nBviVmT[k] = 0;
        vm.on('timeupdate', d => { _nBviVmT[k] = d.seconds || 0; });
        vm.getDuration().then(dur => {
          const sl = document.getElementById('n-bvi-ab-sl-' + k);
          if (sl && dur > 0) sl.max = Math.ceil(dur);
          const lbl = document.getElementById('n-bvi-ab-dur-' + k);
          if (lbl) lbl.textContent = _nBviFmt(dur);
        }).catch(() => {});
        vm.play().catch(() => {});
        _nBviStartTimer(k);
      } catch(e) { console.warn('Vimeo notes player:', e); }
    });
  } else if (platform === 'gdrive') {
    const fileId = b.videoId.startsWith('gd-') ? b.videoId.slice(3) : b.videoId;
    const token = window.getDriveTokenIfAvailable?.();
    if (token) {
      const video = document.createElement('video');
      video.src = `/api/drive?fileId=${encodeURIComponent(fileId)}&token=${encodeURIComponent(token)}`;
      video.controls = true; video.playsinline = true; video.autoplay = true;
      video.style.cssText = 'width:100%;height:100%;background:#000';
      _nBviGdV[k] = video;
      vidWrap.appendChild(video);
      _nBviStartTimer(k);
    } else {
      const iframe = document.createElement('iframe');
      iframe.src = `https://drive.google.com/file/d/${fileId}/preview`;
      iframe.allow = 'autoplay; encrypted-media; fullscreen';
      iframe.allowFullscreen = true;
      iframe.style.cssText = 'border:none;display:block;width:100%;height:100%';
      vidWrap.appendChild(iframe);
    }
  } else {
    // x / unknown — fallback iframe
    const iframe = document.createElement('iframe');
    iframe.src = b.url || '';
    iframe.allow = 'autoplay; encrypted-media; fullscreen';
    iframe.allowFullscreen = true;
    iframe.style.cssText = 'border:none;display:block;width:100%;height:100%';
    vidWrap.appendChild(iframe);
  }
};

// ── inline video AB/BM/Memo callbacks ──
window._nbviTogAb = function(k) {
  const st = _nBviGetAb(k);
  st.abOpen = !st.abOpen;
  const sep = k.lastIndexOf('-'); const noteId = k.slice(0, sep); const idx = +k.slice(sep + 1);
  // 新HTML構造: .n-iv-ab-section
  const abSec = document.getElementById(`n-iv-ab-${noteId}-${idx}`);
  if (!abSec) return;
  const toggle = abSec.querySelector('.n-iv-toggle');
  if (toggle) toggle.textContent = st.abOpen ? '∧' : '∨';
  const body = abSec.querySelector('.ab-body');
  if (st.abOpen) {
    if (!body) abSec.insertAdjacentHTML('beforeend', _nBviAbBodyHTML(k, st));
    // duration があればスライダー最大値を更新
    setTimeout(() => {
      const sl = document.getElementById('n-bvi-ab-sl-' + k);
      if (!sl) return;
      let dur = 0;
      if (_nBviYtP[k]?.getDuration) { try { dur = _nBviYtP[k].getDuration(); } catch(e){} }
      else if (_nBviGdV[k]) dur = _nBviGdV[k].duration || 0;
      else if (_nBviVmP[k]) _nBviVmP[k].getDuration().then(d => { if (d > 0) sl.max = Math.ceil(d); }).catch(()=>{});
      if (dur > 0) sl.max = Math.ceil(dur);
      const durLbl = document.getElementById('n-bvi-ab-dur-' + k);
      if (durLbl && dur > 0) durLbl.textContent = _nBviFmt(dur);
    }, 30);
  } else { body?.remove(); }
};
window._nbviSetAbTab = function(k, tab) {
  const st = _nBviGetAb(k); st.activeTab = tab;
  ['a','b'].forEach(t => document.getElementById('n-bvi-tab-' + t + '-' + k)?.classList.toggle('on', t === tab));
  const sl = document.getElementById('n-bvi-ab-sl-' + k);
  if (sl) sl.value = tab === 'a' ? (st.a || 0) : (st.b || 0);
  const disp = document.getElementById('n-bvi-ab-disp-' + k);
  if (disp) disp.textContent = _nBviFmt(tab === 'a' ? st.a : st.b);
};
window._nbviSlider = function(k, val) {
  const t = parseFloat(val); const st = _nBviGetAb(k);
  if (st.activeTab === 'a') st.a = t; else st.b = t;
  const disp = document.getElementById('n-bvi-ab-disp-' + k);
  if (disp) disp.textContent = _nBviFmt(t);
  const ea = document.getElementById('n-bvi-ab-a-' + k); if (ea) ea.textContent = _nBviFmt(st.a);
  const eb = document.getElementById('n-bvi-ab-b-' + k); if (eb) eb.textContent = _nBviFmt(st.b);
  _nBviSeekTo(k, t);
  _nBviRefreshAbBadge(k);
};
window._nbviMicro = function(k, secs) {
  const st = _nBviGetAb(k);
  const base = secs === null ? _nBviCurTime(k) : Math.max(0, (st.activeTab === 'a' ? (st.a ?? 0) : (st.b ?? 0)) + secs);
  if (st.activeTab === 'a') st.a = base; else st.b = base;
  const sl = document.getElementById('n-bvi-ab-sl-' + k); if (sl) sl.value = base;
  _nBviSeekTo(k, base);
  const disp = document.getElementById('n-bvi-ab-disp-' + k); if (disp) disp.textContent = _nBviFmt(base);
  const ea = document.getElementById('n-bvi-ab-a-' + k); if (ea) ea.textContent = _nBviFmt(st.a);
  const eb = document.getElementById('n-bvi-ab-b-' + k); if (eb) eb.textContent = _nBviFmt(st.b);
  _nBviRefreshAbBadge(k);
};

// ── AB ヘッダーバッジを現在の状態で更新 ──
function _nBviRefreshAbBadge(k) {
  const st = _nBviGetAb(k);
  const sep = k.lastIndexOf('-'); const noteId = k.slice(0, sep); const idx = +k.slice(sep + 1);
  const badge = document.querySelector(`#n-iv-ab-${noteId}-${idx} .n-iv-status-badge`);
  if (!badge) return;
  if (st.a != null && st.b != null) {
    badge.classList.add('active');
    badge.textContent = `${_nBviFmt(st.a)}〜${_nBviFmt(st.b)}`;
  } else {
    badge.classList.remove('active');
    badge.textContent = '未設定';
  }
}
window._nbviClearAb = function(k) {
  const st = _nBviGetAb(k); st.a = null; st.b = null; st.looping = false;
  const ea = document.getElementById('n-bvi-ab-a-' + k); if (ea) ea.textContent = '--:--';
  const eb = document.getElementById('n-bvi-ab-b-' + k); if (eb) eb.textContent = '--:--';
  const sep = k.lastIndexOf('-'); const noteId = k.slice(0, sep); const idx = +k.slice(sep + 1);
  const badge = document.querySelector(`#n-iv-ab-${noteId}-${idx} .n-iv-status-badge`);
  if (badge) { badge.className = 'n-iv-status-badge'; badge.textContent = '未設定'; }
};
window._nbviSaveAb = function(k) {
  const st = _nBviGetAb(k);
  if (st.a == null || st.b == null) { window.toast?.('開始と終了を設定してください'); return; }
  if (!st.bookmarks) st.bookmarks = [];
  st.bookmarks.push({ a: st.a, b: st.b, label: '', note: '' });
  // parse noteId/idx from k
  const sep = k.lastIndexOf('-'); const noteId = k.slice(0, sep); const idx = +k.slice(sep + 1);
  _nBviSyncBmsToLib(k, noteId, idx);
  _nBviRefreshBm(k, noteId, idx);
  window.toast?.('📌 ブックマークに保存しました');
};
window._nbviTogBm = function(k) {
  const st = _nBviGetAb(k); st.bmOpen = !(st.bmOpen !== false);
  const toggle = document.querySelector(`#n-bvi-bm-lbl-${k}`)?.closest('.bm-section')?.querySelector('.bm-toggle');
  if (toggle) toggle.textContent = st.bmOpen ? '∧' : '∨';
  const sep = k.lastIndexOf('-'); const noteId = k.slice(0, sep); const idx = +k.slice(sep + 1);
  let list = document.getElementById('n-bvi-bm-list-' + k);
  if (st.bmOpen) {
    if (!list) {
      list = document.createElement('div'); list.className = 'bm-list'; list.id = 'n-bvi-bm-list-' + k;
      document.getElementById('n-bvi-bm-lbl-' + k)?.closest('.bm-section')?.appendChild(list);
    }
    _nBviRefreshBm(k, noteId, idx);
  } else { list?.remove(); }
};
window._nbviAddBmNow = function(k, noteId, idx) {
  const st = _nBviGetAb(k); if (!st.bookmarks) st.bookmarks = [];
  st.bookmarks.push({ a: _nBviCurTime(k), label: '', note: '' });
  _nBviSyncBmsToLib(k, noteId, idx);
  _nBviRefreshBm(k, noteId, idx);
};
window._nbviSeekBm = function(k, i) {
  const st = _nBviGetAb(k); const bm = (st.bookmarks || [])[i]; if (!bm) return;
  _nBviSeekTo(k, bm.a);
  if (bm.b != null) { st.a = bm.a; st.b = bm.b; st.looping = true; _nBviRefreshAbBadge(k); }
};
window._nbviDelBm = function(k, noteId, idx, i) {
  const st = _nBviGetAb(k); if (!st.bookmarks) return;
  st.bookmarks.splice(i, 1); st.editBm = null;
  _nBviSyncBmsToLib(k, noteId, idx);
  _nBviRefreshBm(k, noteId, idx);
};
window._nbviBmEdit = function(k, noteId, idx, i) {
  const st = _nBviGetAb(k); const bm = (st.bookmarks || [])[i]; if (!bm) return;
  st.editBm = { idx: i, field: 'start', origA: bm.a, origB: bm.b };
  _nBviRefreshBm(k, noteId, idx);
  setTimeout(() => {
    const sl = document.getElementById('n-bvi-bm-sl-' + k + '-' + i); if (!sl) return;
    if (_nBviYtP[k]?.getDuration) { const d = _nBviYtP[k].getDuration(); if (d > 0) sl.max = Math.ceil(d); }
    else if (_nBviGdV[k]) { const d = _nBviGdV[k].duration; if (d > 0) sl.max = Math.ceil(d); }
    else if (_nBviVmP[k]) _nBviVmP[k].getDuration().then(d => { if (sl && d > 0) sl.max = Math.ceil(d); }).catch(() => {});
    document.getElementById('n-bvi-bm-lbl-in-' + k + '-' + i)?.focus();
  }, 50);
};
window._nbviBmEditClose = function(k) {
  const st = _nBviGetAb(k); st.editBm = null;
  const sep = k.lastIndexOf('-'); const noteId = k.slice(0, sep); const idx = +k.slice(sep + 1);
  _nBviRefreshBm(k, noteId, idx);
};
window._nbviBmEditSave = function(k, noteId, idx, i) {
  const st = _nBviGetAb(k); const bm = (st.bookmarks || [])[i]; if (!bm) return;
  const lbl = document.getElementById('n-bvi-bm-lbl-in-' + k + '-' + i);
  const note = document.getElementById('n-bvi-bm-note-' + k + '-' + i);
  if (lbl) bm.label = lbl.value.trim();
  if (note) bm.note = note.value.trim();
  st.editBm = null;
  _nBviSyncBmsToLib(k, noteId, idx);
  _nBviRefreshBm(k, noteId, idx);
};
window._nbviBmTab = function(k, noteId, idx, i, field) {
  const st = _nBviGetAb(k); const bm = (st.bookmarks || [])[i]; if (!bm) return;
  if (field === 'end' && bm.b == null) bm.b = bm.a;
  st.editBm.field = field;
  _nBviRefreshBm(k, noteId, idx);
  setTimeout(() => {
    const sl = document.getElementById('n-bvi-bm-sl-' + k + '-' + i);
    if (sl) sl.value = field === 'start' ? (bm.a || 0) : (bm.b ?? 0);
  }, 30);
};
window._nbviBmSlider = function(k, noteId, idx, i, val) {
  const t = parseFloat(val); const st = _nBviGetAb(k); const bm = (st.bookmarks || [])[i]; if (!bm) return;
  const field = st.editBm?.field || 'start';
  if (field === 'start') bm.a = t; else bm.b = t;
  const disp = document.getElementById('n-bvi-bm-tdisp-' + k + '-' + i); if (disp) disp.textContent = _nBviFmt(t);
  _nBviSeekTo(k, t);
};
window._nbviBmMicro = function(k, noteId, idx, i, secs) {
  const st = _nBviGetAb(k); const bm = (st.bookmarks || [])[i]; if (!bm) return;
  const field = st.editBm?.field || 'start';
  const cur = field === 'start' ? (bm.a || 0) : (bm.b ?? bm.a ?? 0);
  const t = Math.max(0, cur + secs);
  if (field === 'start') bm.a = t; else bm.b = t;
  _nBviSeekTo(k, t);
  _nBviRefreshBm(k, noteId, idx);
};
window._nbviBmCur = function(k, noteId, idx, i) {
  const t = _nBviCurTime(k); const st = _nBviGetAb(k); const bm = (st.bookmarks || [])[i]; if (!bm) return;
  const field = st.editBm?.field || 'start';
  if (field === 'start') bm.a = t; else bm.b = t;
  _nBviSeekTo(k, t); _nBviRefreshBm(k, noteId, idx);
};
window._nbviBmEditReset = function(k, noteId, idx, i) {
  const st = _nBviGetAb(k); const bm = (st.bookmarks || [])[i]; if (!bm || !st.editBm) return;
  bm.a = st.editBm.origA; bm.b = st.editBm.origB;
  _nBviRefreshBm(k, noteId, idx);
};
window._nbviSaveMemo = function(k, noteId, idx) {
  const ta = document.getElementById('n-bvi-memo-' + k); if (!ta) return;
  const v = _nBviGetLibV(noteId, idx); if (!v) return;
  v.memo = ta.value;
  window.debounceSave?.();
};

window._notesVidResize = function(noteId, idx, pct) {
  const wrap = document.getElementById(`n-vid-wrap-${noteId}-${idx}`);
  if (wrap) wrap.style.maxWidth = pct + '%';
  const label = document.getElementById(`n-bvi-w-${noteId}-${idx}`);
  if (label) label.textContent = pct + '%';
  const r = _findNote(noteId);
  if (!r) return;
  const b = r.note.blocks[idx];
  if (b) { b.vidWidth = pct; r.note.updatedAt = Date.now(); _save(); }
};

// ── note content ──
function _renderNote(id) {
  const r = _findNote(id);
  if (!r) return;
  const { note, cat } = r;

  const bc = document.getElementById('notesBreadcrumb');
  if (bc) bc.innerHTML = cat ? `Notes › ${_esc(cat.name)} › <b>${_esc(note.name)}</b>` : `Notes › <b>${_esc(note.name)}</b>`;

  const content = document.getElementById('notesContent');
  if (!content) return;

  const tagsHTML = (note.tags || []).map(t => `<span class="n-chip">${_esc(t)}</span>`).join('');
  const statusHTML = `<span class="n-s-badge ${STATUS_CLS[note.status] || ''}" style="cursor:pointer" title="クリックで習得度を変更" onclick="window._notesTogStatus('${note.id}')">${STATUS_LABEL[note.status] || ''}</span>`;

  content.innerHTML = `
    <div class="n-page-title" contenteditable="true" spellcheck="false" data-note-id="${_esc(id)}" title="クリックしてタイトルを編集"
         onkeydown="window._notesTitleKey(event,this)" onblur="window._notesTitleCommit(this)" onpaste="window._notesTitlePaste(event)">${_esc(note.name)}</div>
    <div class="n-tag-row">${tagsHTML}${statusHTML}</div>
    <div id="n-blocks-${id}">${_renderBlocks(note.blocks, id)}</div>
    <div class="n-note-actions">
      <button class="n-add-inline" onclick="window._notesAddTextBlock('${id}')">テキスト</button>
      <button class="n-add-inline" onclick="window._notesShowVidPicker?.('${id}')">動画を追加</button>
      <button class="n-add-inline" onclick="window._notesAddImageBlock?.('${id}')">📸 画像</button>
      <button class="n-add-inline" onclick="window._notesAddColBlock('${id}')">⊞ カラム</button>
      <button class="n-add-inline" onclick="window._notesAddMapBlock('${id}','mind')">🧠 マインドマップ</button>
      <button class="n-add-inline" onclick="window._notesAddMapBlock('${id}')">🗺 Map</button>
      <button class="n-add-inline" onclick="window._notesAddVlBlock('${id}')">📋 リスト</button>
      <button class="n-add-inline" onclick="window._notesAddCvBlock('${id}')">📊 カスタムビュー</button>
      <button class="n-add-inline" onclick="window._notesAddLinkBlock('${id}')">🔗 リンク</button>
    </div>
  `;

  // 上の帯の「動画の見せ方」は、テーマの解説ノート（札を押すと再生の段が開く）を開いているときだけ出す（v53.317）
  { const on = (note.blocks || []).some(b => b && b.type === 'opus'); ['nVideoViewBtn', 'nVideoViewSep', 'nTocBtn', 'nTocSep'].forEach(x => { const el = document.getElementById(x); if (el) el.style.display = on ? '' : 'none'; }); document.getElementById('note-toc-pop')?.remove(); }
  // スナップショットブロックを初期化（DOM描画後）
  note.blocks.forEach((b, idx) => {
    if (b.type === 'image' && b.snapId) {
      _initNoteSnap(id, b.snapId, b, idx);
    }
    // video blocks are lazy-init: player created on first accordion open (_notesIvToggle)
    if (b.type === 'col' && b.cols) {
      b.cols.forEach((slotBlocks, slot) => {
        slotBlocks?.forEach(ib => {
          if (ib.type === 'image' && ib.snapId) {
            _initNoteSnapForCol(id, ib.snapId, idx, slot);
          }
        });
      });
    }
  });
  // VPanel参照スナップを非同期ロード
  _hydrateRefSnaps();
}

// ── インライン動画パネル: 描画後にプレイヤー初期化 ──
function _initInlineVideo(noteId, idx, block) {
  const platform = block.platform || 'youtube';
  const rawId = block.videoId;
  if (!rawId) return;
  const k = _nBviKey(noteId, idx);
  const wrap = document.getElementById(`n-iv-vid-${noteId}-${idx}`);
  if (!wrap) return;
  // 既存プレイヤー・iframeのクリーンアップ
  _nBviClose(k);
  wrap.innerHTML = '';

  if (platform === 'youtube') {
    if (block.isPlaylist) {
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube.com/embed/videoseries?list=${rawId}&rel=0`;
      iframe.allow = 'autoplay; encrypted-media; fullscreen';
      iframe.allowFullscreen = true;
      wrap.appendChild(iframe);
    } else {
      const ytId = block.ytId || rawId;
      const playerDivId = `n-iv-yt-${noteId}-${idx}`;
      const playerDiv = document.createElement('div');
      playerDiv.id = playerDivId;
      wrap.appendChild(playerDiv);
      const doInit = () => {
        if (!document.getElementById(playerDivId)) return;
        try {
          _nBviYtP[k] = new YT.Player(playerDivId, {
            videoId: ytId,
            playerVars: { rel: 0, modestbranding: 1, autoplay: 0, playsinline: 1 },
            events: {
              onReady: e => {
                const dur = e.target.getDuration();
                const sl = document.getElementById('n-bvi-ab-sl-' + k);
                if (sl && dur > 0) sl.max = Math.ceil(dur);
                const durLbl = document.getElementById('n-bvi-ab-dur-' + k);
                if (durLbl && dur > 0) durLbl.textContent = _nBviFmt(dur);
                _nBviStartTimer(k);
              }
            }
          });
        } catch(e) { console.warn('[notes inline yt]', e); }
      };
      if (window.YT && window.YT.Player) { doInit(); }
      else {
        if (!document.getElementById('yt-iframe-api-script')) {
          const tag = document.createElement('script');
          tag.id = 'yt-iframe-api-script';
          tag.src = 'https://www.youtube.com/iframe_api';
          document.head.appendChild(tag);
        }
        const prev = window._pendingYTInit;
        window._pendingYTInit = function() { if (prev) prev(); doInit(); };
      }
    }
  } else if (platform === 'vimeo' || platform === 'vm') {
    const vmId = rawId.replace(/^yt-/,'');
    const hash = block.vmHash ? `?h=${block.vmHash}` : '';
    const iframe = document.createElement('iframe');
    iframe.src = `https://player.vimeo.com/video/${vmId}${hash}`;
    iframe.allow = 'autoplay; encrypted-media; fullscreen';
    iframe.allowFullscreen = true;
    wrap.appendChild(iframe);
    _nBviLoadVimeoApi?.(() => {
      try {
        const vm = new Vimeo.Player(iframe);
        _nBviVmP[k] = vm;
        _nBviVmT[k] = 0;
        vm.on('timeupdate', d => { _nBviVmT[k] = d.seconds || 0; });
        vm.getDuration().then(dur => {
          const sl = document.getElementById('n-bvi-ab-sl-' + k);
          if (sl && dur > 0) sl.max = Math.ceil(dur);
          const durLbl = document.getElementById('n-bvi-ab-dur-' + k);
          if (durLbl && dur > 0) durLbl.textContent = _nBviFmt(dur);
        }).catch(()=>{});
        _nBviStartTimer(k);
      } catch(e) { console.warn('[notes inline vm]', e); }
    });
  } else if (platform === 'gdrive') {
    const fileId = rawId.startsWith('gd-') ? rawId.slice(3) : rawId;
    const token = window.getDriveTokenIfAvailable?.();
    if (token) {
      const video = document.createElement('video');
      video.src = `/api/drive?fileId=${encodeURIComponent(fileId)}&token=${encodeURIComponent(token)}`;
      video.controls = true;
      video.autoplay = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      _nBviGdV[k] = video;
      video.addEventListener('loadedmetadata', () => {
        const dur = video.duration || 0;
        const sl = document.getElementById('n-bvi-ab-sl-' + k);
        if (sl && dur > 0) sl.max = Math.ceil(dur);
        const durLbl = document.getElementById('n-bvi-ab-dur-' + k);
        if (durLbl && dur > 0) durLbl.textContent = _nBviFmt(dur);
        _nBviStartTimer(k);
      });
      video.addEventListener('playing', () => { clearTimeout(_nBviGdStallTmr[k]); delete _nBviGdStallTmr[k]; });
      video.addEventListener('seeked',  () => { clearTimeout(_nBviGdStallTmr[k]); delete _nBviGdStallTmr[k]; });
      video.addEventListener('waiting', () => {
        clearTimeout(_nBviGdStallTmr[k]);
        _nBviGdStallTmr[k] = setTimeout(() => {
          const v = _nBviGdV[k];
          if (!v || v.paused) return;
          v.currentTime = v.currentTime; // Range再要求でスタック解除
        }, 3000);
      });
      video.addEventListener('error', () => {
        console.error('GDrive inline video error:', video.error?.code, video.error?.message);
      });
      wrap.appendChild(video);
      video.play().catch(() => {});
    } else {
      // トークンなし → vpanel.js の _showGDriveAuthUI をそのまま使う
      window._showGDriveAuthUI?.(wrap, fileId, (token) => {
        wrap.innerHTML = '';
        const video = document.createElement('video');
        video.src = `/api/drive?fileId=${encodeURIComponent(fileId)}&token=${encodeURIComponent(token)}`;
        video.controls = true;
        video.autoplay = true;
        video.setAttribute('playsinline', '');
        video.setAttribute('webkit-playsinline', '');
        _nBviGdV[k] = video;
        video.addEventListener('loadedmetadata', () => {
          const dur = video.duration || 0;
          const sl = document.getElementById('n-bvi-ab-sl-' + k);
          if (sl && dur > 0) sl.max = Math.ceil(dur);
          _nBviStartTimer(k);
        });
        video.addEventListener('playing', () => { clearTimeout(_nBviGdStallTmr[k]); delete _nBviGdStallTmr[k]; });
        video.addEventListener('seeked',  () => { clearTimeout(_nBviGdStallTmr[k]); delete _nBviGdStallTmr[k]; });
        video.addEventListener('waiting', () => {
          clearTimeout(_nBviGdStallTmr[k]);
          _nBviGdStallTmr[k] = setTimeout(() => {
            const v = _nBviGdV[k]; if (!v || v.paused) return;
            v.currentTime = v.currentTime;
          }, 3000);
        });
        wrap.appendChild(video);
        video.play().catch(() => {});
      });
    }
  } else {
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube.com/embed/${rawId}?rel=0`;
    iframe.allow = 'autoplay; encrypted-media; fullscreen';
    iframe.allowFullscreen = true;
    wrap.appendChild(iframe);
  }

  // ブックマーク状態をライブラリから初期化（per-block stateへロード）
  const libV = _nBviGetLibV(noteId, idx);
  const st = _nBviGetAb(k);
  if (libV?.bookmarks?.length && !(st.bookmarks || []).length) {
    st.bookmarks = (libV.bookmarks || []).map(bm => {
      const o = { a: bm.time ?? bm.a ?? 0, label: bm.label || '', note: bm.note || '' };
      const end = bm.endTime ?? bm.b;
      if (end != null) o.b = end;
      return o;
    });
  }
  if (!st.bookmarks) st.bookmarks = [];
  st.editBm = null; // 描画ごとに編集状態リセット
  // ブックマーク・チャプター・メモ・ABバッジを初期描画
  _nBviRefreshBm(k, noteId, idx);
  _ivRefreshChapList(noteId, idx);
  _ivPopulateMemo(noteId, idx);
  _nBviRefreshAbBadge(k);
}

// ── 内部ヘルパー: チャプター一覧の再描画 ──
function _ivRefreshChapList(noteId, idx) {
  const libV = _nBviGetLibV(noteId, idx);
  const chapters = libV?.ytChapters || [];
  const listEl = document.querySelector(`#n-iv-chap-${noteId}-${idx} .n-iv-chap-list`);
  if (!listEl) return;
  listEl.innerHTML = chapters.map(ch => {
    const t = ch.t, h = Math.floor(t/3600), m = Math.floor((t%3600)/60), s = t%60;
    const time = h > 0 ? `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}` : `${m}:${String(s).padStart(2,'0')}`;
    return `<div class="n-iv-chap-item" onclick="event.stopPropagation();window._notesIvChapSeek('${noteId}',${idx},${t})">
      <span class="n-iv-chap-time">${time}</span>
      <span class="n-iv-chap-text">${_esc(ch.label)}</span>
    </div>`;
  }).join('');
}

// ── 内部ヘルパー: メモを v.memo から流し込み ──
function _ivPopulateMemo(noteId, idx) {
  const libV = _nBviGetLibV(noteId, idx);
  const ta = document.getElementById(`n-iv-memo-ta-${noteId}-${idx}`);
  if (ta) ta.value = libV?.memo || '';
}

// ── インライン動画アコーディオン: 展開／折りたたみ ──
window._notesIvToggle = function(noteId, idx) {
  const node = document.getElementById(`n-iv-${noteId}-${idx}`);
  if (!node) return;
  const content = node.querySelector('.n-iv-content');
  const btn = node.querySelector('.n-iv-expand-btn');
  if (!content) return;
  const isOpen = node.classList.contains('acc-open');
  if (isOpen) {
    node.classList.remove('acc-open');
    content.style.display = 'none';
    if (btn) btn.textContent = '▶';
    _nBviClose(`${noteId}-${idx}`);
  } else {
    node.classList.add('acc-open');
    content.style.display = 'block';
    if (btn) btn.textContent = '⏹';
    // lazy-init player on first open
    const r = _findNote(noteId);
    const block = r?.note?.blocks?.[idx];
    if (block?.videoId) _initInlineVideo(noteId, idx, block);
  }
};

// ── インライン動画ヘッダー: Vパネルへジャンプ ──
window._notesVidJumpVp = function(noteId, idx) {
  const r = _findNote(noteId);
  if (!r) return;
  const b = r.note.blocks[idx];
  if (!b?.videoId) return;
  const libV = (window.videos || []).find(v => v.id === b.videoId);
  if (libV && window.openVPanel) {
    const vids = (window.videos || []);
    const noteVids = r.note.blocks
      .filter(bl => bl.type === 'video' && bl.videoId)
      .map(bl => vids.find(v => v.id === bl.videoId))
      .filter(Boolean);
    window._noteVidList = noteVids.length > 1 ? noteVids : null;
    window.openVPanel(b.videoId);
    return;
  }
  window.toast?.('ライブラリにこの動画が見つかりません', 2500);
};

// ── インライン動画ヘッダー: メモトグル（Vパネルメモと同期） ──
window._notesVidTogMemo = function(noteId, idx) {
  const sec = document.getElementById(`n-iv-memo-${noteId}-${idx}`);
  const btn = document.querySelector(`#n-iv-${noteId}-${idx} .n-iv-cmt-btn`);
  if (!sec) return;
  const willOpen = sec.style.display === 'none';
  sec.style.display = willOpen ? 'block' : 'none';
  if (btn) btn.classList.toggle('open', willOpen);
  if (willOpen) {
    _ivPopulateMemo(noteId, idx);
    // 開いた瞬間の自動フォーカスはしない（iOSでキーボードが立ち上がるため）
  }
};

// ── メモ保存（v.memo に直接書き込み、debounceSave で同期） ──
window._notesIvSaveMemo = function(noteId, idx, value) {
  const libV = _nBviGetLibV(noteId, idx);
  if (!libV) return;
  if (libV.memo === value) return;
  libV.memo = value;
  window.debounceSave?.();
  // 既にVパネルが開いていたらメモ欄も同期
  const vpMemo = document.getElementById('vp-memo-' + libV.id);
  if (vpMemo && vpMemo.value !== value) vpMemo.value = value;
};

// ── チャプター/AB/BM セクションのアコーディオン展開 ──
window._notesIvTogChap = function(noteId, idx) {
  const list = document.querySelector(`#n-iv-chap-${noteId}-${idx} .n-iv-chap-list`);
  const tgl = document.querySelector(`#n-iv-chap-${noteId}-${idx} .n-iv-toggle`);
  if (!list) return;
  const willOpen = list.style.display === 'none';
  list.style.display = willOpen ? 'block' : 'none';
  if (tgl) tgl.textContent = willOpen ? '∧' : '∨';
};

window._notesIvTogBm = function(noteId, idx) {
  const list = document.querySelector(`#n-iv-bm-${noteId}-${idx} .n-iv-bm-list`);
  const tgl = document.querySelector(`#n-iv-bm-${noteId}-${idx} .n-iv-bm-hdr .n-iv-toggle`);
  if (!list) return;
  const willOpen = list.style.display === 'none';
  list.style.display = willOpen ? 'block' : 'none';
  if (tgl) tgl.textContent = willOpen ? '∧' : '∨';
};

// ── チャプタークリック → シーク ──
window._notesIvChapSeek = function(noteId, idx, sec) {
  _nBviSeekTo(_nBviKey(noteId, idx), sec);
};

// （ブックマーク追加/削除/シークは _nbvi* 既存ハンドラを使用）

// ── 動画リスト: カード本体のレンダラ（ルート・カラム両方から呼ぶ） ──
function _renderVidlistCard(block, path, noteId) {
  const isManual = block.mode === 'manual';
  const all = _resolveVidList(block);
  const display = all; // 全件表示・max-heightでスクロール
  const summary = isManual ? `📌 手動で選択 ${all.length}件` : _vlSummary(block.filter || {});
  const cardId = `n-vl-${noteId}-${String(path).replace(/\./g,'-')}`;
  const rowsHtml = display.length
    ? display.map(v => {
        const ytId = v.ytId || (v.pt === 'youtube' ? v.id : '');
        const _gdId = (!ytId && (v.pt === 'gdrive' || (v.id||'').startsWith('gd-'))) ? (v.id||'').replace(/^gd-/,'') : '';
        const thumb = v.thumb || (ytId ? `https://img.youtube.com/vi/${ytId}/mqdefault.jpg` : _gdId ? `https://drive.google.com/thumbnail?id=${_gdId}&sz=w320` : '');
        const dur = _fmtDur(v.duration);
        const rowId = `n-vl-r-${noteId}-${v.id}`.replace(/[^a-zA-Z0-9\-_]/g, '_');
        const removeBtn = isManual
          ? `<button class="n-vl-rm" title="リストから削除" onclick="event.stopPropagation();window._notesVlRemoveId('${noteId}','${path}','${_esc(v.id)}')">×</button>`
          : '';
        const moveBtn = isManual
          ? `<button class="n-vl-mv" title="インライン動画として移動" onclick="event.stopPropagation();window._notesVlItemMoveStart('${noteId}','${path}','${_esc(v.id)}')">⠿</button>`
          : `<button class="n-vl-cp" title="インライン動画としてコピー" onclick="event.stopPropagation();window._notesVlItemCopyStart('${noteId}','${path}','${_esc(v.id)}')">⎘</button>`;
        return `<div class="n-vl-row" id="${rowId}" onclick="window._notesVlOpenVPanel('${noteId}','${path}','${v.id}')" style="cursor:pointer">
          <div class="n-vl-row-hdr">
            <div class="n-vl-thumb">${thumb ? `<img src="${thumb}" loading="lazy" onerror="this.style.display='none'">` : ''}</div>
            <div class="n-vl-info">
              <div class="n-vl-ttl">${_esc(v.title || v.id)}</div>
              <div class="n-vl-meta">${v.pl ? `<span class="n-vl-pl">${_esc(v.pl)}</span>` : ''}<span class="n-vl-ch">${_esc(v.channel || v.ch || '')}</span></div>
            </div>
            <div class="n-vl-dur">${_esc(dur)}</div>
            ${moveBtn}${removeBtn}
          </div>
        </div>`;
      }).join('')
    : `<div class="n-vl-empty">${isManual ? 'まだ動画が追加されていません' : '条件にマッチする動画がありません'}</div>`;
  const moreHtml = ''; // 全件表示のためmore不要
  const sortKey = block.sort?.key || 'addedAt';
  const sortAsc = !!block.sort?.asc;
  const sortArrow = sortAsc ? '↑' : '↓';
  return `<div class="n-vl-card" id="${cardId}" data-note-id="${noteId}" data-path="${path}">
    <div class="n-vl-hdr">
      <span class="n-vl-icon">📋</span>
      <span class="n-vl-name" title="タップで名前変更" onclick="event.stopPropagation();window._notesVlRenameTap('${noteId}','${path}',this)">${_esc(block.name || 'リスト')}</span>
      <span class="n-vl-badge">${all.length}</span>
      <select class="n-vl-sort-sel" onclick="event.stopPropagation()"
        onchange="window._notesVlSetSort('${noteId}','${path}',this.value)">
        <option value="addedAt"${sortKey==='addedAt'?' selected':''}>追加日</option>
        <option value="title"${sortKey==='title'?' selected':''}>タイトル</option>
        <option value="lastPlayed"${sortKey==='lastPlayed'?' selected':''}>最近再生</option>
        <option value="duration"${sortKey==='duration'?' selected':''}>再生時間</option>
      </select>
      <button class="n-vl-sort-dir" title="昇降順切替"
        onclick="event.stopPropagation();window._notesVlToggleSortDir('${noteId}','${path}')">${sortArrow}</button>
      <span class="n-vl-edit" title="条件編集"
        onclick="event.stopPropagation();window._notesVlEdit('${noteId}','${path}')">✎ 条件</span>
    </div>
    ${summary ? `<div class="n-vl-summary">${_esc(summary)}</div>` : ''}
    <div class="n-vl-list">${rowsHtml}${moreHtml}</div>
  </div>`;
}

// ── 動画リスト（vidlist）: ブロック位置を path 文字列で扱う共通ヘルパー ──
// path 形式:
//   "5"        - ルート階層 (note.blocks[5])
//   "3.0.1"    - カラム内 (note.blocks[3].cols[0][1])
function _vlGetBlockByPath(noteId, path) {
  const r = _findNote(noteId);
  if (!r) return null;
  const parts = String(path).split('.');
  if (parts.length === 1) {
    const b = r.note.blocks[+parts[0]];
    return b ? { note: r.note, block: b } : null;
  }
  if (parts.length === 3) {
    const cb = r.note.blocks[+parts[0]];
    if (!cb || cb.type !== 'col' || !cb.cols) return null;
    const b = cb.cols[+parts[1]]?.[+parts[2]];
    return b ? { note: r.note, block: b } : null;
  }
  return null;
}

// ── 動画リスト（vidlist）: モードに応じて動画を解決 + ブロック単位ソート適用 ──
function _resolveVidList(block) {
  if (!block) return [];
  let vids;
  if (block.mode === 'manual' && Array.isArray(block.ids)) {
    const map = new Map((window.videos || []).filter(v => !v.archived).map(v => [v.id, v]));
    vids = block.ids.map(id => map.get(id)).filter(Boolean);
  } else {
    vids = _filterVidList(block.filter || {});
  }
  return _applyVlSort(vids, block.sort);
}

// ブロックの並び替えキー設定に従って動画配列をソート
function _applyVlSort(vids, sort) {
  const k = sort?.key || 'addedAt';
  const asc = !!sort?.asc;
  const parseDur = d => {
    if (typeof d === 'number') return d;
    if (typeof d !== 'string' || !d) return 0;
    const parts = d.split(':').map(n => parseInt(n, 10) || 0);
    if (parts.length === 3) return parts[0]*3600 + parts[1]*60 + parts[2];
    if (parts.length === 2) return parts[0]*60 + parts[1];
    return parseFloat(d) || 0;
  };
  const get = v => {
    switch (k) {
      case 'addedAt':    return v.addedAt || '';
      case 'title':      return (v.title || '').toLowerCase();
      case 'lastPlayed': return v.lastPlayed || 0;
      case 'duration':   return parseDur(v.duration);
      default:           return v.addedAt || '';
    }
  };
  return vids.slice().sort((a, b) => {
    const va = get(a), vb = get(b);
    if (va < vb) return asc ? -1 : 1;
    if (va > vb) return asc ? 1 : -1;
    return 0;
  });
}

// ── 動画リスト（vidlist）: フィルタを共通形式に正規化 ──
// 旧フォーマット { tb[], cat[], pos[], tags[], pl, status, channel } と
// 新フォーマット（window.filtersスナップショット形式）両対応
function _vlGetFilterFields(filter) {
  if (!filter) return { pl:[], channel:[], tb:[], cat:[], pos:[], tags:[], prio:[], platform:[], unwOnly:false, watchedOnly:false, titleQ:'' };
  const arr = v => v == null ? [] : (Array.isArray(v) ? v : [v]);
  return {
    pl:       Array.isArray(filter.playlist) ? filter.playlist : arr(filter.pl),
    channel:  Array.isArray(filter.channel)  ? filter.channel  : arr(filter.channel),
    // タグはどの呼び名で入っていても合わせて読む（tag-filter.js）。
    // 以前は「tbNew || tb」で、空の tbNew（空配列も真）が中身のある tb を隠していた。
    tb:       _vlTagSel(filter, 'tb'),
    cat:      _vlTagSel(filter, 'cat'),
    pos:      _vlTagSel(filter, 'pos'),
    tags:     _vlTagSel(filter, 'tags'),
    prio:     filter.prio     || [],
    platform: filter.platform || [],
    unwOnly:     !!filter._unwOnly,
    watchedOnly: !!filter._watchedOnly,
    titleQ:   filter.titleQ || ''
  };
}

// 習得・マークは v52.876 から普通のタググループ（ID status / mark）。条件の読み替えは tag-filter.js。
// 古い形の条件は習得を文字列1つで持っていることがある（status:'理解'）。配列にして読む（保存は書き換えない）。
function _vlNorm(filter) {
  return filter && typeof filter.status === 'string' ? { ...filter, status: [filter.status] } : filter;
}

// 読み替えは tag-filter.js だけが持つ（index.html の head で必ず先に読まれる）
function _vlTagSel(filter, col) {
  const TF = window.tagFilter;
  return [...TF.selected(filter || {}, TF.gidOfField(col), 'lib')];
}

// メモから作ったノートの動画リスト（note-templates.js）は、メモのタグを { tags:[...] } で渡してくる。
// メモのタグはタグ1〜4のどこに付いている値でもよいので、「どのグループでもよい」として探す。
// 以前はタグ4だけを見ていて、ポジション等に付いている値だと0本になっていた
// （メモ側の「関連動画 N本」は全グループで数えるので、食い違っていた）。
// 目印: anyTag:true（新しく作るもの）か、中身が tags だけ（それより前に作られたもの）。
// 絞り込みの状態を保存したもの（スナップショット）は他の項目も必ず持つので、ここには当たらない。
function _vlIsAnyTag(filter) {
  if (!filter) return false;
  if (filter.anyTag === true) return true;
  const ks = Object.keys(filter);
  return ks.length === 1 && ks[0] === 'tags';
}

// ── 動画リスト: フィルタロジック ──
function _filterVidList(filter) {
  filter = _vlNorm(filter);
  const f = _vlGetFilterFields(filter);
  let vs = (window.videos || []).filter(v => !v.archived);
  if (f.pl.length)       vs = vs.filter(v => window.wkSetHit(f.pl, v.pl));
  if (f.channel.length)  vs = vs.filter(v => window.wkSetHit(f.channel, v.channel || v.ch));
  const TF = window.tagFilter;
  if (_vlIsAnyTag(filter)) {
    const want = new Set(f.tags);
    if (want.size) vs = vs.filter(v => TF
      ? TF.groups().some(g => TF.valuesOf(v, g.id).some(x => want.has(x)))
      : ['tb', 'cat', 'pos', 'tags'].some(k => (v[k] || []).some(x => want.has(x))));
  } else if (TF) {
    const ok = TF.compile(filter, 'lib');
    vs = vs.filter(ok);
  } else {
    if (f.tb.length)   vs = vs.filter(v => f.tb.some(t => (v.tb || []).includes(t)));
    if (f.cat.length)  vs = vs.filter(v => f.cat.some(c => (v.cat || []).includes(c)));
    if (f.pos.length)  vs = vs.filter(v => f.pos.some(p => (v.pos || []).includes(p)));
    if (f.tags.length) vs = vs.filter(v => f.tags.some(t => (v.tags || []).includes(t)));
  }
  if (f.prio.length)     vs = vs.filter(v => f.prio.includes(v.prio));
  if (f.platform.length) vs = vs.filter(v => window.wkSetHit(f.platform, v.pt || v.platform));
  // 未視聴 = 視聴済みでないもの（以前は存在しない v.unw を見ていて、未視聴の条件で0本になっていた）
  if (f.unwOnly)         vs = vs.filter(v => !v.watched);
  if (f.watchedOnly)     vs = vs.filter(v => v.watched);
  if (f.titleQ) {
    const q = f.titleQ.toLowerCase();
    vs = vs.filter(v => (v.title || '').toLowerCase().includes(q) || (v.channel || v.ch || '').toLowerCase().includes(q));
  }
  vs.sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''));
  return vs;
}

// ── タグの名前を変えた・まとめたとき（js/tag-ops.js。v52.883）──
// ノートの動画リスト（条件で出すもの）の条件の中の値の名前も変える。控え（ノート・場所・前・後）を返す（取り消し用）
function _vlEachFilterBlock(fn) {
  const notes = _root.concat(...(_data || []).map(c => c.notes || []));
  notes.forEach(n => (n.blocks || []).forEach((b, i) => {
    if (b && b.type === 'vidlist' && b.filter && b.mode !== 'manual') fn(n, String(i), b);
    if (b && b.type === 'col' && Array.isArray(b.cols)) b.cols.forEach((col, ci) => (col || []).forEach((cb, bi) => {
      if (cb && cb.type === 'vidlist' && cb.filter && cb.mode !== 'manual') fn(n, i + '.' + ci + '.' + bi, cb);
    }));
  }));
}
function _vlRenameIn(filter, gid, from, to) {
  const TF = window.tagFilter; if (!TF) return false;
  // メモから作った「どのグループでもよい」形（{ tags:[…] } / anyTag）は、どのグループの名前変更でも同じ値を置き換える
  if (_vlIsAnyTag(filter)) {
    const a = Array.isArray(filter.tags) ? filter.tags : null;
    const i = a ? a.indexOf(from) : -1;
    if (i < 0) return false;
    if (a.includes(to)) a.splice(i, 1); else a[i] = to;
    return true;
  }
  return TF.renameIn(filter, gid, 'lib', from, to);
}
window._notesCondUsing = function(gid, from) {
  let n = 0;
  _vlEachFilterBlock((note, path, b) => { const c = JSON.parse(JSON.stringify(b.filter)); if (_vlRenameIn(c, gid, from, from + '\u0000')) n++; });
  return n;
};
window._notesRenameCond = function(gid, from, to) {
  const out = [];
  _vlEachFilterBlock((note, path, b) => {
    const before = JSON.stringify(b.filter);
    if (_vlRenameIn(b.filter, gid, from, to)) out.push({ noteId: note.id, path, before, after: JSON.stringify(b.filter) });
  });
  if (out.length) _save();
  return out;
};
window._notesRestoreCond = function(list) {
  let n = 0;
  (list || []).forEach(r => {
    const ref = _vlGetBlockByPath(r.noteId, r.path);
    if (ref && ref.block && JSON.stringify(ref.block.filter) === r.after) { ref.block.filter = JSON.parse(r.before); n++; }
  });
  if (n) _save();
  return n;
};

// ── 動画リスト: 条件サマリー文字列 ──
function _vlSummary(filter) {
  filter = _vlNorm(filter);
  const f = _vlGetFilterFields(filter);
  const parts = [];
  if (f.tb.length)      parts.push(f.tb.join('/'));
  if (f.cat.length)     parts.push(f.cat.join('/'));
  if (f.pos.length)     parts.push(f.pos.join('/'));
  // 新しいタググループ（マーク・習得を含む）の条件も出す（見えない条件にしない）
  const _TF = window.tagFilter;
  if (_TF && !_vlIsAnyTag(filter)) _TF.groups().filter(g => g.store === 'map').forEach(g => {
    const a = [..._TF.selected(filter || {}, g.id, 'lib')]; if (a.length) parts.push(a.join('/'));
  });
  if (f.tags.length)    parts.push('#' + f.tags.join(' #'));
  if (f.pl.length)      parts.push('PL:' + f.pl.join(','));
  if (f.channel.length) parts.push(f.channel.join(','));
  if (f.unwOnly)        parts.push('未着手');
  if (f.watchedOnly)    parts.push('視聴済');
  if (f.titleQ)         parts.push('🔍 ' + f.titleQ);
  return parts.join(' · ');
}

// ── カスタムビューリンク: ピッカー表示 → ブロック挿入 ──
window._notesAddCvBlock = function(noteId) {
  const views = window._cvGetViews?.() || [];
  if (!views.length) {
    window.toast?.('カスタムビューがありません。先にビューを作成してください。', 2000);
    return;
  }
  let overlay = document.getElementById('n-cv-picker-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'n-cv-picker-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    document.body.appendChild(overlay);
  }
  overlay.innerHTML = `<div style="background:var(--surface);border-radius:14px;padding:18px 16px;min-width:260px;max-width:88vw;max-height:70vh;overflow-y:auto;box-shadow:0 20px 60px rgba(0,0,0,.5)">
    <div style="font-size:13px;font-weight:700;color:var(--text);margin-bottom:10px">📊 カスタムビューを選択</div>
    ${views.map(v => {
      const icon = v.saveMode === 'dynamic' ? '🔄' : '📌';
      const cnt  = v.saveMode === 'dynamic'
        ? (window._cvCountDynamic?.(v) ?? (v.videoIds||[]).length)
        : (v.videoIds||[]).length;
      return `<div onclick="window._notesPickCv('${noteId}','${v.id}');document.getElementById('n-cv-picker-overlay')?.remove()"
        style="padding:9px 12px;border-radius:8px;cursor:pointer;transition:background .12s;display:flex;align-items:center;gap:8px"
        onmouseover="this.style.background='var(--surface2)'" onmouseout="this.style.background='transparent'">
        <span style="font-size:15px">${icon}</span>
        <div style="min-width:0">
          <div style="font-size:12px;font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${_esc(v.label||'無名ビュー')}</div>
          <div style="font-size:10px;color:var(--text3)">${cnt}動画</div>
        </div>
      </div>`;
    }).join('')}
    <button onclick="document.getElementById('n-cv-picker-overlay')?.remove()"
      style="margin-top:10px;width:100%;padding:7px;border-radius:8px;border:1.5px solid var(--border);background:none;color:var(--text2);font-size:12px;cursor:pointer;font-family:inherit">キャンセル</button>
  </div>`;
};

window._notesPickCv = function(noteId, viewId) {
  const r = _findNote(noteId);
  if (!r) return;
  _blocksInsertOrPush(r.note.blocks, { type: 'customview', viewId });
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

window._notesOpenCv = function(noteId, viewId, label) {
  window.switchTab?.('home');
  window._libView?.('org');
  // fromNote=true でバナー消去をスキップ
  window._cvPickerSelect?.(viewId, true);
  const r = _findNote(noteId);
  window._cvShowReturnBanner?.(noteId, r?.note?.name || label || 'ノート');
};

window._notesInsertCvAt = function(noteId, afterIdx) {
  window._notesInsertAfterIdx = afterIdx;
  window._notesAddCvBlock(noteId);
};

function _showLinkSheet(noteId, editIdx) {
  _removeSheet();
  const isEdit = editIdx != null;
  const r = _findNote(noteId);
  const existing = isEdit ? r?.note?.blocks?.[editIdx] : null;
  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.innerHTML = `
    <div class="n-sheet" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr"><span class="n-sheet-title">🔗 外部リンクを${isEdit ? '編集' : '挿入'}</span></div>
      <div class="n-sheet-body">
        <label class="n-sheet-lbl">URL <span style="color:var(--red)">*</span></label>
        <input id="n-link-url" class="n-sheet-input" type="url" placeholder="https://..."
               value="${_esc(existing?.url || '')}"
               onkeydown="if(event.key==='Enter') document.getElementById('n-link-label')?.focus()"
               onblur="window._notesLinkFetchTitle()">
        <label class="n-sheet-lbl" style="margin-top:12px">表示名（任意）</label>
        <input id="n-link-label" class="n-sheet-input" type="text" placeholder="リンクのタイトル"
               value="${_esc(existing?.label || '')}"
               onkeydown="if(event.key==='Enter') window._notesLinkConfirm('${noteId}',${isEdit ? editIdx : 'null'})">
        <label class="n-sheet-lbl" style="margin-top:12px">説明（任意）</label>
        <input id="n-link-desc" class="n-sheet-input" type="text" placeholder="メモや説明"
               value="${_esc(existing?.desc || '')}"
               onkeydown="if(event.key==='Enter') window._notesLinkConfirm('${noteId}',${isEdit ? editIdx : 'null'})">
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
        <button class="n-btn n-btn-primary" onclick="window._notesLinkConfirm('${noteId}',${isEdit ? editIdx : 'null'})">${isEdit ? '更新する' : '追加する'}</button>
      </div>
    </div>
  `;
  overlay.addEventListener('click', window._notesSheetClose);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));
  setTimeout(() => document.getElementById('n-link-url')?.focus(), 80);
  document.addEventListener('keydown', _sheetEscHandler);
}

window._notesLinkFetchTitle = async function() {
  const urlEl   = document.getElementById('n-link-url');
  const labelEl = document.getElementById('n-link-label');
  if (!urlEl || !labelEl) return;
  const url = urlEl.value.trim();
  if (!url || labelEl.value.trim()) return; // ラベルが既にあれば何もしない
  labelEl.placeholder = '取得中…';
  try {
    const proxy = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
    const res = await fetch(proxy, { signal: AbortSignal.timeout(6000) });
    const json = await res.json();
    const m = json.contents?.match(/<title[^>]*>([^<]{1,200})<\/title>/i);
    if (m) labelEl.value = m[1].trim();
  } catch(_) {}
  labelEl.placeholder = 'リンクのタイトル';
};

window._notesAddLinkBlock = function(noteId) { _showLinkSheet(noteId, null); };

window._notesEditLinkBlock = function(noteId, idx) { _showLinkSheet(noteId, idx); };

window._notesLinkConfirm = function(noteId, editIdx) {
  const url = document.getElementById('n-link-url')?.value.trim();
  if (!url) { document.getElementById('n-link-url')?.focus(); return; }
  const label = document.getElementById('n-link-label')?.value.trim() || '';
  const desc  = document.getElementById('n-link-desc')?.value.trim() || '';
  const r = _findNote(noteId);
  if (!r) return;
  if (editIdx != null) {
    const block = r.note.blocks[editIdx];
    if (block) { block.url = url; block.label = label; block.desc = desc; }
  } else {
    _blocksInsertOrPush(r.note.blocks, { type: 'link', url, label, desc });
  }
  r.note.updatedAt = Date.now();
  _save();
  window._notesSheetClose();
  _renderNote(noteId);
};

window._notesInsertLinkAt = function(noteId, afterIdx) {
  window._notesInsertAfterIdx = afterIdx;
  window._notesAddLinkBlock(noteId);
};

// ── 動画リスト: ノートに新規追加 ──
window._notesAddVlBlock = function(noteId) {
  const r = _findNote(noteId);
  if (!r) return;
  _blocksInsertOrPush(r.note.blocks, {
    type: 'vidlist',
    name: '関連動画',
    mode: 'manual',
    ids: [],
    max: 20
  });
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

// ── 動画リスト: 条件編集 → 統一フィルタオーバーレイを vlBlock モードで開く ──
window._notesVlEdit = function(noteId, path) {
  const ref = _vlGetBlockByPath(noteId, path);
  if (!ref?.block || ref.block.type !== 'vidlist') return;
  if (typeof window.uniOpenForVlBlock !== 'function') {
    window.toast?.('フィルタ画面が読み込まれていません', 1800);
    return;
  }
  const f = _vlNorm(ref.block.filter || {});
  const arr = v => v == null ? [] : (Array.isArray(v) ? v : [v]);
  const snap = {
    prio:     f.prio     || [],
    // タグはどの呼び名で入っていても合わせて読む（空の配列が中身のある方を隠さない）
    tb:       _vlTagSel(f, 'tb'),
    tbNew:    _vlTagSel(f, 'tb'),
    action:   _vlTagSel(f, 'cat'),
    cat:      _vlTagSel(f, 'cat'),
    position: _vlTagSel(f, 'pos'),
    posNew:   _vlTagSel(f, 'pos'),
    playlist: Array.isArray(f.playlist) ? f.playlist : arr(f.pl),
    tags:     _vlTagSel(f, 'tags'),
    platform: f.platform || [],
    channel:  Array.isArray(f.channel)  ? f.channel  : arr(f.channel),
    _unwOnly:     !!f._unwOnly,
    _watchedOnly: !!f._watchedOnly,
    _prRank:      f._prRank ?? null,
    _prDate:      f._prDate ?? null,
    titleQ:       f.titleQ || ''
  };
  // 新しいタググループ（マーク・習得を含む）の条件（キーはグループID）も渡す。渡さないと、編集して保存したときに消える
  const _TF = window.tagFilter;
  if (_TF) _TF.groups().filter(g => g.store === 'map').forEach(g => { snap[g.id] = [..._TF.selected(f, g.id, 'lib')]; });
  window.uniOpenForVlBlock(noteId, String(path), snap);
};

// 統一フィルタオーバーレイ側から呼ばれる保存コールバック（フィルタ条件保存）
window._notesVlSaveFilter = function(noteId, path, filterSnapshot) {
  const ref = _vlGetBlockByPath(noteId, path);
  if (!ref?.block) return;
  ref.block.filter = filterSnapshot;
  ref.block.mode = 'filter';
  ref.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
  window.toast?.('📋 条件を保存しました', 1500);
};

// 1件ずつ手動でvidlistに追加
window._notesVlAddVideo = function(noteId, path, videoId) {
  const ref = _vlGetBlockByPath(noteId, path);
  if (!ref?.block) return;
  const b = ref.block;
  if (b.mode !== 'manual') { b.mode = 'manual'; b.ids = b.ids || []; }
  if (!Array.isArray(b.ids)) b.ids = [];
  if (b.ids.includes(videoId)) return;
  b.ids.push(videoId);
  ref.note.updatedAt = Date.now();
  _save();
  // 注意: ここで _renderNote すると統合オーバーレイが閉じてしまう。
  // 描画は次回 _renderNote 時に反映される。
};

// フィルタ結果すべてを手動リストに一括追加
window._notesVlAddAllVideos = function(noteId, path, videoIds) {
  const ref = _vlGetBlockByPath(noteId, path);
  if (!ref?.block) return 0;
  const b = ref.block;
  if (b.mode !== 'manual') { b.mode = 'manual'; b.ids = b.ids || []; }
  if (!Array.isArray(b.ids)) b.ids = [];
  let added = 0;
  videoIds.forEach(id => {
    if (!b.ids.includes(id)) { b.ids.push(id); added++; }
  });
  if (added > 0) {
    ref.note.updatedAt = Date.now();
    _save();
  }
  return added;
};

// 統合オーバーレイ等から呼べる、指定ノートの再描画
// テーマで解説ノートのループのリンクを直す（v53.336）。書くのはそのブロック（type:'opus'・同じ fid）の loopEd[key] だけ。
// key は描いたときのリンクの区間（動画id|開始|終了）。val が null なら外す（元に戻す）。
// expect: 今の loopEd[key] がこれと同じときだけ書く（待っている間・ほかの端末で変わっていたら書かない）。書けたら true
window._notesOpusFidAt = function(noteId, idx) {
  const f = _findNote(noteId), bl = f && (f.note.blocks || [])[idx];
  return bl && bl.type === 'opus' && bl.fid ? bl.fid : null;
};
window._notesOpusLoopGet = function(noteId, fid, key) {
  const f = _findNote(noteId); if (!f) return null;
  const bl = (f.note.blocks || []).find(b => b && b.type === 'opus' && b.fid === fid);
  return bl && bl.loopEd && bl.loopEd[key] ? JSON.parse(JSON.stringify(bl.loopEd[key])) : null;
};
window._notesOpusLoopSet = function(noteId, fid, key, val, expect) {
  const f = _findNote(noteId); if (!f) return false;
  const bl = (f.note.blocks || []).find(b => b && b.type === 'opus' && b.fid === fid); if (!bl) return false;
  const now = bl.loopEd && bl.loopEd[key] ? bl.loopEd[key] : null;
  if (JSON.stringify(now) !== JSON.stringify(expect == null ? null : expect)) return false;
  if (val) { if (!bl.loopEd || typeof bl.loopEd !== 'object') bl.loopEd = {}; bl.loopEd[key] = val; }
  else if (bl.loopEd) { delete bl.loopEd[key]; if (!Object.keys(bl.loopEd).length) delete bl.loopEd; }
  f.note.updatedAt = Date.now();
  _save();
  if (_activeId === noteId) _renderNote(noteId);
  return true;
};
// テーマの解説ノートを作り直したものに入れ替える（v53.346・オーナー「この形で今までのノートも全部直して」「テーマもおなじように」）。
// 【データ】変えるのは、前の結果（fid が oldFids のどれか）が入っているブロック1つずつと、名前が自動で付いた題のままのときの名前だけ。
//   ノートのほかのブロック・フォルダ・タグ・並びは変えない。ループの区間を手で直してあるブロック（loopEd）は入れ替えない（edited に数える）。
//   前の結果が入っているノートが無ければ何もしない（消したノートを戻さない）。
// 返り値 { done: [{ id, name, undo() }], edited }。undo は、今も入れ替えたときのままのブロックだけを前の中身に戻す
window._notesOpusReplace = function(oldFids, block, name) {
  const cp = x => JSON.parse(JSON.stringify(x)), done = []; let edited = 0;
  const autoName = b => String((b.note && b.note.title) || b.theme || 'テーマの解説ノート').slice(0, 200);
  for (const n of [..._root, ..._data.flatMap(c => c.notes || [])]) {
    const i = (n.blocks || []).findIndex(b => b && b.type === 'opus' && b.fid && oldFids.includes(b.fid)); if (i < 0) continue;
    const old = n.blocks[i]; if (old.loopEd && Object.keys(old.loopEd).length) { edited++; continue; }
    const nb = cp(block), nbS = JSON.stringify(nb), was = n.name, now = String(name || autoName(nb)).slice(0, 200), nm = was === autoName(old);
    n.blocks[i] = nb; if (nm) n.name = now; n.updatedAt = Date.now();
    const id = n.id;
    done.push({ id, name: n.name, undo: () => {
      const f = _findNote(id), k = f ? (f.note.blocks || []).findIndex(b => b && b.type === 'opus' && b.fid === nb.fid) : -1;
      if (k < 0 || JSON.stringify(f.note.blocks[k]) !== nbS) return false;
      f.note.blocks[k] = old; if (nm && f.note.name === now) f.note.name = was; f.note.updatedAt = Date.now();
      _save(); _renderSb(); if (_activeId === id) _renderNote(id); return true; } });
  }
  if (done.length) { _save(); _renderSb(); _renderRecent(); if (done.some(d => d.id === _activeId)) _renderNote(_activeId); }
  return { done, edited };
};
window._notesRerenderNote = function(noteId) {
  if (_findNote(noteId)) _renderNote(noteId);
};

// vidlist 編集中: ブロックに既に入ってる動画ID集合を返す（追加済みバッジ用）
window._notesVlGetIds = function(noteId, path) {
  const ref = _vlGetBlockByPath(noteId, path);
  if (!ref?.block || !Array.isArray(ref.block.ids)) return new Set();
  return new Set(ref.block.ids);
};

// vidlist のソートキー設定
window._notesVlSetSort = function(noteId, path, key) {
  const ref = _vlGetBlockByPath(noteId, path);
  if (!ref?.block) return;
  if (!ref.block.sort) ref.block.sort = { key: 'addedAt', asc: false };
  ref.block.sort.key = key;
  ref.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

// vidlist のソート方向（昇降）切替
window._notesVlToggleSortDir = function(noteId, path) {
  const ref = _vlGetBlockByPath(noteId, path);
  if (!ref?.block) return;
  if (!ref.block.sort) ref.block.sort = { key: 'addedAt', asc: false };
  ref.block.sort.asc = !ref.block.sort.asc;
  ref.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

// vidlist 行の × 削除（手動モード時）
window._notesVlRemoveId = function(noteId, path, videoId) {
  const ref = _vlGetBlockByPath(noteId, path);
  if (!ref?.block || ref.block.mode !== 'manual' || !Array.isArray(ref.block.ids)) return;
  const i = ref.block.ids.indexOf(videoId);
  if (i < 0) return;
  ref.block.ids.splice(i, 1);
  ref.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

// ── vidlist インライン再生: アコーディオン展開 + プレイヤー生成 ──
window._notesVlInlinePlay = function(rowId, videoId) {
  const row = document.getElementById(rowId);
  if (!row) return;
  const isOpen = row.classList.contains('acc-open');
  const btn = row.querySelector('.n-vl-play-btn');

  // 同じリスト内の他の展開済み行を閉じる
  const list = row.closest('.n-vl-list');
  if (list) {
    list.querySelectorAll('.n-vl-row.acc-open').forEach(r => {
      if (r === row) return;
      r.classList.remove('acc-open');
      const p = r.querySelector('.n-vl-inline-player');
      if (p) p.innerHTML = '';
      const b = r.querySelector('.n-vl-play-btn');
      if (b) b.textContent = '▶';
    });
  }

  if (isOpen) {
    // 閉じる
    row.classList.remove('acc-open');
    const player = document.getElementById(rowId + '-player');
    if (player) player.innerHTML = '';
    if (btn) btn.textContent = '▶';
    return;
  }

  // 開く
  row.classList.add('acc-open');
  if (btn) btn.textContent = '⏹';

  const v = (window.videos || []).find(v => v.id === videoId);
  const player = document.getElementById(rowId + '-player');
  if (!player) return;
  if (!v) { player.innerHTML = '<div style="padding:16px;color:#888;font-size:12px;">動画が見つかりません</div>'; return; }

  const isYT = v.pt === 'youtube';
  const isGD = v.pt === 'gdrive';
  const isX  = v.pt === 'x';
  const ytId = v.ytId || (isYT ? v.id : '');
  const gdId = isGD ? (v.id || '').replace('gd-', '') : '';
  const vmId = (!isYT && !isGD && !isX) ? (v.id || '').replace('yt-', '') : '';

  let src = '';
  if (isYT && ytId)      src = `https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0`;
  else if (isGD && gdId) src = `https://drive.google.com/file/d/${gdId}/preview`;
  else if (!isYT && !isGD && !isX && vmId) src = `https://player.vimeo.com/video/${vmId}?${v.vmHash ? 'h=' + v.vmHash + '&' : ''}autoplay=1`;

  if (src) {
    player.innerHTML = `<iframe src="${src}" allow="autoplay; fullscreen; encrypted-media" allowfullscreen></iframe>`;
  } else {
    player.innerHTML = '<div style="padding:14px;color:#888;font-size:12px;text-align:center">このプラットフォームはインライン再生非対応<br>タイトルをタップしてVPanelで再生してください</div>';
  }
};

// ── vidlist 動画クリック: _noteVidList をセットして vpanel を開く ──
window._notesVlOpenVPanel = function(noteId, path, videoId) {
  const ref = _vlGetBlockByPath(noteId, path);
  if (ref?.block) {
    const vids = _resolveVidList(ref.block);
    window._noteVidList = vids.length > 1 ? vids : null;
  }
  window.openVPanel?.(videoId);
};

// ── カラム内ブロック: 上下移動 ──
window._notesColBlockMove = function(noteId, colIdx, slot, bIdx, dir) {
  const r = _findNote(noteId);
  if (!r) return;
  const arr = r.note.blocks[colIdx]?.cols?.[slot];
  if (!arr) return;
  const newIdx = bIdx + dir;
  if (newIdx < 0 || newIdx >= arr.length) return;
  [arr[bIdx], arr[newIdx]] = [arr[newIdx], arr[bIdx]];
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

// ── カラム内動画: VPanel起動 ──
window._notesColVidOpenVP = function(noteId, colIdx, slot, bIdx) {
  const r = _findNote(noteId);
  const col = r?.note?.blocks?.[colIdx];
  const b = col?.cols?.[slot]?.[bIdx];
  if (!b?.videoId) return;
  const vids = (window.videos || []);
  const noteVids = [];
  (r.note.blocks || []).forEach(blk => {
    if (blk.type === 'video' && blk.videoId) {
      const v = vids.find(v => v.id === blk.videoId); if (v) noteVids.push(v);
    } else if (blk.type === 'col' && blk.cols) {
      blk.cols.forEach(sArr => (sArr || []).forEach(cb => {
        if (cb.type === 'video' && cb.videoId) {
          const v = vids.find(v => v.id === cb.videoId); if (v) noteVids.push(v);
        }
      }));
    }
  });
  window._noteVidList = noteVids.length > 1 ? noteVids : null;
  window.openVPanel?.(b.videoId);
};

// ── カラム内動画: アコーディオン展開（note内動画と同じシステム） ──
window._notesColIvToggle = function(noteId, colIdx, slot, bIdx) {
  const colKey = `col-${colIdx}-${slot}-${bIdx}`;
  const node = document.getElementById(`n-iv-${noteId}-${colKey}`);
  if (!node) return;
  const content = node.querySelector('.n-iv-content');
  const btn = node.querySelector('.n-iv-expand-btn');
  if (!content) return;
  const isOpen = node.classList.contains('acc-open');
  if (isOpen) {
    node.classList.remove('acc-open');
    content.style.display = 'none';
    if (btn) btn.textContent = '▶';
    _nBviClose(`${noteId}-${colKey}`);
  } else {
    node.classList.add('acc-open');
    content.style.display = 'block';
    if (btn) btn.textContent = '⏹';
    const r = _findNote(noteId);
    const b = r?.note?.blocks?.[colIdx]?.cols?.[slot]?.[bIdx];
    if (b?.videoId) {
      _nBviBlockMap[`${noteId}-${colKey}`] = b;
      _initInlineVideo(noteId, colKey, b);
    }
  }
};

// ── カラム内動画: ⋮ メニュー ──
window._notesColVidMenu = function(noteId, colIdx, slot, bIdx, btnEl) {
  const r = _findNote(noteId);
  if (!r) return;
  const b = r.note.blocks[colIdx]?.cols?.[slot]?.[bIdx];
  if (!b) return;
  const colKey = `col-${colIdx}-${slot}-${bIdx}`;
  const widthPct = b.vidWidth || 100;
  const existing = document.getElementById('n-iv-menu');
  if (existing) { existing.remove(); return; }
  const menu = document.createElement('div');
  menu.id = 'n-iv-menu';
  menu.style.cssText = 'position:fixed;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:6px;box-shadow:0 6px 20px rgba(0,0,0,.15);z-index:9700;min-width:200px;font-size:12px';
  const mi = (label, color='') => `<div class="n-iv-menu-item" style="padding:7px 11px;border-radius:5px;cursor:pointer;${color?'color:'+color:''}">${label}</div>`;
  menu.innerHTML = `
    <div style="padding:6px 10px;color:var(--text2);font-size:10px;letter-spacing:.5px">幅: <span id="n-iv-w-lbl">${widthPct}%</span></div>
    <div style="padding:0 10px 8px"><input type="range" min="30" max="100" step="5" value="${widthPct}" style="width:100%" id="n-iv-w-sl"></div>
    <div style="height:1px;background:var(--border2);margin:4px 0"></div>
    ${mi('▶ Vパネルで開く')}
    ${mi('📝 メモ')}
    <div style="height:1px;background:var(--border2);margin:4px 0"></div>
    ${mi('🔄 動画を差し替え')}
    ${mi('🗑 削除', '#c00')}`;
  document.body.appendChild(menu);
  const rect = btnEl.getBoundingClientRect();
  menu.style.top = (rect.bottom + 4) + 'px';
  menu.style.left = Math.max(8, rect.right - menu.offsetWidth) + 'px';
  const sl = menu.querySelector('#n-iv-w-sl');
  const lbl = menu.querySelector('#n-iv-w-lbl');
  sl.addEventListener('input', () => {
    const w = +sl.value;
    lbl.textContent = w + '%';
    b.vidWidth = w;
    const node = document.getElementById(`n-iv-${noteId}-${colKey}`);
    if (node) node.style.maxWidth = w + '%';
  });
  sl.addEventListener('change', () => { r.note.updatedAt = Date.now(); _save(); });
  const items = menu.querySelectorAll('.n-iv-menu-item');
  items[0].onclick = () => { menu.remove(); window._notesColVidOpenVP?.(noteId, colIdx, slot, bIdx); };
  items[1].onclick = () => {
    menu.remove();
    const sec = document.getElementById(`n-iv-memo-${noteId}-${colKey}`);
    if (!sec) return;
    const willOpen = sec.style.display === 'none';
    sec.style.display = willOpen ? 'block' : 'none';
    if (willOpen) {
      _ivPopulateMemo(noteId, colKey);
      // 開いた瞬間の自動フォーカスはしない（iOSでキーボードが立ち上がるため）
    }
  };
  items[2].onclick = () => {
    menu.remove();
    window._notesColContext = { noteId, colIdx, slot, replaceBIdx: bIdx };
    window._notesShowVidPicker?.(noteId);
  };
  items[3].onclick = () => { menu.remove(); window._notesColDelBlock?.(noteId, colIdx, slot, bIdx); };
  setTimeout(() => {
    document.addEventListener('click', function close(ev) {
      if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', close); }
    });
  }, 0);
};

// ── vidlist 名前: タップでインライン編集 ──
window._notesVlRenameTap = function(noteId, path, el) {
  // タッチで ctrl-bar が初めて表示されたタイミングの synthesized click は無視
  if (_ctrlJustActivated && _ctrlJustActivated === el.closest('.n-block-wrap, .n-col-block-wrap')) return;
  const cur = el.textContent;
  const input = document.createElement('input');
  input.value = cur;
  input.style.cssText = 'font:inherit;font-weight:700;font-size:inherit;border:none;border-bottom:1.5px solid var(--accent);outline:none;background:transparent;width:120px;max-width:160px;padding:0;color:inherit;';
  el.replaceWith(input);
  input.focus();
  input.select();
  const commit = () => {
    const val = input.value.trim() || cur;
    const ref = _vlGetBlockByPath(noteId, path);
    if (ref?.block) {
      ref.block.name = val;
      ref.note.updatedAt = Date.now();
      _save();
    }
    _renderNote(noteId);
  };
  input.onblur = commit;
  input.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
    if (e.key === 'Escape') { input.replaceWith(el); }
  };
};

// ── Vパネルが開かれたとき等に全インライン動画を一時停止 ──
window._notesPauseAllInlineVideos = function() {
  Object.values(_nBviYtP).forEach(p => { try { p?.pauseVideo?.(); } catch(e) {} });
  Object.values(_nBviVmP).forEach(p => { try { p?.pause?.(); } catch(e) {} });
  Object.values(_nBviGdV).forEach(v => { try { v?.pause?.(); } catch(e) {} });
};

// ── インライン動画ヘッダー: ⋮ メニュー ──
window._notesVidMenu = function(noteId, idx, btnEl) {
  const r = _findNote(noteId);
  if (!r) return;
  const b = r.note.blocks[idx];
  if (!b) return;
  const widthPct = b.vidWidth || 100;
  const existing = document.getElementById('n-iv-menu');
  if (existing) { existing.remove(); return; }
  const menu = document.createElement('div');
  menu.id = 'n-iv-menu';
  menu.style.cssText = 'position:fixed;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:6px;box-shadow:0 6px 20px rgba(0,0,0,.15);z-index:9700;min-width:200px;font-size:12px';
  const mi = (label, color='') => `<div class="n-iv-menu-item" style="padding:7px 11px;border-radius:5px;cursor:pointer;${color?'color:'+color:'}'}">${label}</div>`;
  menu.innerHTML = `
    <div style="padding:6px 10px;color:var(--text2);font-size:10px;letter-spacing:.5px">幅: <span id="n-iv-w-lbl">${widthPct}%</span></div>
    <div style="padding:0 10px 8px"><input type="range" min="30" max="100" step="5" value="${widthPct}" style="width:100%" id="n-iv-w-sl"></div>
    <div style="height:1px;background:var(--border2);margin:4px 0"></div>
    ${mi('▶ Vパネルで開く')}
    ${mi('📝 メモ')}
    <div style="height:1px;background:var(--border2);margin:4px 0"></div>
    ${mi('🔄 動画を差し替え')}
    ${mi('🗑 削除', '#c00')}`;
  document.body.appendChild(menu);
  const rect = btnEl.getBoundingClientRect();
  menu.style.top = (rect.bottom + 4) + 'px';
  menu.style.left = Math.max(8, rect.right - menu.offsetWidth) + 'px';
  const sl = menu.querySelector('#n-iv-w-sl');
  const lbl = menu.querySelector('#n-iv-w-lbl');
  sl.addEventListener('input', () => {
    const w = +sl.value;
    lbl.textContent = w + '%';
    b.vidWidth = w;
    const node = document.getElementById(`n-iv-${noteId}-${idx}`);
    if (node) node.style.maxWidth = w + '%';
  });
  sl.addEventListener('change', () => { r.note.updatedAt = Date.now(); _save(); });
  const items = menu.querySelectorAll('.n-iv-menu-item');
  items[0].onclick = () => { menu.remove(); window._notesVidJumpVp?.(noteId, idx); };
  items[1].onclick = () => { menu.remove(); window._notesVidTogMemo?.(noteId, idx); };
  items[2].onclick = () => { menu.remove(); window._notesShowVidPicker?.(noteId, { replaceIdx: idx }); };
  items[3].onclick = () => { menu.remove(); window._notesBlockDel?.(noteId, idx); };
  setTimeout(() => {
    document.addEventListener('click', function close(ev) {
      if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', close); }
    });
  }, 0);
};

// ── ブックマーク追加（現在位置） ──
window._notesIvBmAddNow = function(noteId, idx) {
  const k = _nBviKey(noteId, idx);
  const libV = _nBviGetLibV(noteId, idx);
  if (!libV) { window.toast?.('ライブラリにこの動画が見つかりません'); return; }
  const t = Math.floor(_nBviCurTime(k));
  const st = _nBviGetAb(k);
  if (!st.bookmarks) st.bookmarks = [];
  st.bookmarks.push({ a: t, label: '', note: '' });
  st.bookmarks.sort((a, b) => (a.a ?? 0) - (b.a ?? 0));
  _nBviSyncBmsToLib(k, noteId, idx);
  // 一覧を開いて再描画
  const list = document.querySelector(`#n-iv-bm-${noteId}-${idx} .n-iv-bm-list`);
  if (list && list.style.display === 'none') {
    list.style.display = 'block';
    const tgl = document.querySelector(`#n-iv-bm-${noteId}-${idx} .n-iv-bm-hdr .n-iv-toggle`);
    if (tgl) tgl.textContent = '∧';
  }
  _nBviRefreshBm(k, noteId, idx);
  window.toast?.(`📌 ${_nBviFmt(t)} に追加`, 1500);
};

// ── 右下ハンドルでドラッグリサイズ ──
window._notesIvResizeStart = function(event, noteId, idx) {
  event.preventDefault();
  event.stopPropagation();
  const node = document.getElementById(`n-iv-${noteId}-${idx}`);
  if (!node) return;
  const r = _findNote(noteId);
  if (!r) return;
  const b = r.note.blocks[idx];
  if (!b) return;
  const parentW = node.parentElement?.getBoundingClientRect().width || 600;
  const startX = event.touches ? event.touches[0].clientX : event.clientX;
  const startW = node.getBoundingClientRect().width;
  const move = (e) => {
    const x = e.touches ? e.touches[0].clientX : e.clientX;
    const newW = Math.max(150, Math.min(parentW, startW + (x - startX)));
    const pct = Math.round(Math.max(30, Math.min(100, (newW / parentW) * 100)) / 5) * 5;
    node.style.maxWidth = pct + '%';
    node.dataset.tempPct = String(pct);
  };
  const end = () => {
    document.removeEventListener('mousemove', move);
    document.removeEventListener('mouseup', end);
    document.removeEventListener('touchmove', move);
    document.removeEventListener('touchend', end);
    const pct = parseInt(node.dataset.tempPct || '100', 10);
    if (pct && pct !== (b.vidWidth || 100)) {
      b.vidWidth = pct;
      r.note.updatedAt = Date.now();
      _save();
    }
    delete node.dataset.tempPct;
  };
  document.addEventListener('mousemove', move);
  document.addEventListener('mouseup', end);
  document.addEventListener('touchmove', move, { passive: false });
  document.addEventListener('touchend', end);
};

// ── public actions ──
window._notesTogCat = function(id, e) {
  if (e.target.closest('.n-note-item') || e.target.closest('.n-cat-add') || e.target.closest('.n-cat-more')) return;
  document.getElementById('n-cat-' + id)?.classList.toggle('open');
};

window._notesOpenNote = function(id, e) {
  if (e && e.target.closest('.n-note-more')) return;
  if (e) e.stopPropagation();
  // ほかの画面（Dashboard・Journal・作ったノートを開く）から呼ばれたら、Notes の画面に切り替える
  if (!e && _findNote(id) && !document.getElementById('notesTab')?.classList.contains('active')) window.switchTab?.('notes');
  _activeId = id;
  _recentIds = [id, ..._recentIds.filter(x => x !== id)].slice(0, 3);
  _renderSb();
  _renderNote(id);
  _renderRecent();
  _closeSb();
};

window.notesOpenSb = function() {
  const sb = document.getElementById('notesSidebar');
  if (!sb) return;
  if (sb.classList.contains('open')) {
    _closeSb();
  } else {
    sb.classList.add('open');
    document.getElementById('notesSbOverlay')?.classList.add('vis');
  }
};

function _closeSb() {
  document.getElementById('notesSidebar')?.classList.remove('open');
  document.getElementById('notesSbOverlay')?.classList.remove('vis');
}
window._notesCloseSb = _closeSb;

// ── 動画追加ピッカー ──
// 旧「表示スタイル」（カード/インライン）はインライン統一に伴い廃止 (v52.107)

function _notesVidPickerRenderPick(overlay) {
  overlay.innerHTML = `<div class="n-sheet n-sheet-sm" onclick="event.stopPropagation()">
    <div class="n-sheet-hdr"><span class="n-sheet-title">＋ 動画を追加</span></div>
    <div class="n-sheet-body">
      <label class="n-sheet-lbl">追加方法を選択</label>
      <div class="n-src-list">
        <button class="n-src-btn" onclick="window._notesPickLib()">
          <span class="n-src-icon">🔍</span>
          <div class="n-src-info">
            <div class="n-src-ttl">ライブラリから選ぶ</div>
            <div class="n-src-sub">フィルターで絞り込んで選択</div>
          </div>
          <span class="n-src-arr">›</span>
        </button>
        <button class="n-src-btn" onclick="window._notesPickUrl()">
          <span class="n-src-icon">🔗</span>
          <div class="n-src-info">
            <div class="n-src-ttl">URLで追加</div>
            <div class="n-src-sub">YouTube・URL直接入力</div>
          </div>
          <span class="n-src-arr">›</span>
        </button>
      </div>
    </div>
    <div class="n-sheet-btns">
      <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
    </div>
  </div>`;
}

function _notesVidPickerRenderUrl(overlay) {
  // かつて表示モード（カルーセル/インライン）のピッカーをここに出していたが、
  // 選んだ値を使う側が無く（_notesVideoConfirm は viewMode:'inline' 固定、
  // _noteModeViewMode も誰も読まない）、描画関数 _modePick も存在しないまま
  // 呼び出しだけが残っていたため、このシートは開くと描画に失敗していた。
  // 動画ブロックは追加後に個別で切替できるので、死んだ呼び出しを外す。
  overlay.innerHTML = `<div class="n-sheet n-sheet-sm" onclick="event.stopPropagation()">
    <div class="n-sheet-hdr">
      <button class="n-sheet-back" onclick="window._notesPickerBack()">‹</button>
      <span class="n-sheet-title">🔗 URLで追加</span>
    </div>
    <div class="n-sheet-body">
      <label class="n-sheet-lbl">YouTube URL</label>
      <input id="n-block-video-url" class="n-sheet-input" type="text"
             placeholder="https://www.youtube.com/watch?v=..."
             style="margin-bottom:10px"
             oninput="window._notesUrlAutoFetch(this.value)"
             onkeydown="if(event.key==='Enter') window._notesVideoConfirm()">
      <label class="n-sheet-lbl">
        タイトル
        <span id="n-url-fetch-status" style="font-size:10px;color:var(--accent);margin-left:6px"></span>
      </label>
      <input id="n-block-video-title" class="n-sheet-input" type="text"
             placeholder="URLを入力すると自動取得"
             onkeydown="if(event.key==='Enter') window._notesVideoConfirm()">
    </div>
    <div class="n-sheet-btns">
      <button class="n-btn n-btn-ghost" onclick="window._notesPickerBack()">戻る</button>
      <button class="n-btn n-btn-primary" onclick="window._notesVideoConfirm()">追加する</button>
    </div>
  </div>`;
  setTimeout(() => document.getElementById('n-block-video-url')?.focus(), 80);
}

window._notesShowVidPicker = function(noteId) {
  _removeSheet();
  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.dataset.noteId = noteId;
  overlay.dataset.viewMode = 'carousel';
  _notesVidPickerRenderPick(overlay);
  overlay.addEventListener('click', e => { if (e.target === overlay) window._notesSheetClose(); });
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));
};

window._notesVmPick = function(vm) {
  const overlay = document.getElementById('n-sheet-overlay');
  if (overlay) overlay.dataset.viewMode = vm;
  document.querySelectorAll('#n-vm-pick .n-vm-btn').forEach(b => b.classList.toggle('sel', b.dataset.vm === vm));
};

window._notesPickLib = function() {
  const overlay = document.getElementById('n-sheet-overlay');
  if (!overlay) return;
  const noteId   = overlay.dataset.noteId;
  const viewMode = overlay.dataset.viewMode || 'carousel';
  window._noteModeViewMode = viewMode;
  window._notesSheetClose();
  window.uniOpenForNote?.(noteId);
};

window._notesPickUrl = function() {
  const overlay = document.getElementById('n-sheet-overlay');
  if (!overlay) return;
  _notesVidPickerRenderUrl(overlay);
};

window._notesPickerBack = function() {
  const overlay = document.getElementById('n-sheet-overlay');
  if (!overlay) return;
  _notesVidPickerRenderPick(overlay);
};

let _ytFetchTimer = null;
window._notesUrlAutoFetch = function(url) {
  clearTimeout(_ytFetchTimer);
  const status = document.getElementById('n-url-fetch-status');
  const ytId = _extractYtId(url);
  const listId = _extractPlaylistId(url);
  if (!ytId && !listId) { if (status) status.textContent = ''; return; }
  if (status) status.textContent = '取得中…';
  _ytFetchTimer = setTimeout(async () => {
    try {
      const oembedUrl = ytId
        ? `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${ytId}&format=json`
        : `https://www.youtube.com/oembed?url=https://www.youtube.com/playlist?list=${listId}&format=json`;
      const res = await fetch(oembedUrl);
      if (!res.ok) { if (status) status.textContent = ''; return; }
      const data = await res.json();
      const titleEl = document.getElementById('n-block-video-title');
      if (titleEl) {
        titleEl.value = data.title || '';
        titleEl.dataset.channel = data.author_name || '';
        titleEl.dataset.thumb = data.thumbnail_url || '';
      }
      if (status) status.textContent = '✓ 自動取得';
    } catch { if (status) status.textContent = ''; }
  }, 700);
};

window._notesGetAddedVideoIds = function(noteId) {
  const r = _findNote(noteId);
  if (!r) return new Set();
  return new Set(r.note.blocks.filter(b => b.type === 'video').map(b => b.videoId));
};

window._notesVideoConfirm = function() {
  const overlay = document.getElementById('n-sheet-overlay');
  if (!overlay) return;
  const noteId   = overlay.dataset.noteId;
  const viewMode = overlay.dataset.viewMode || 'carousel';
  const url = document.getElementById('n-block-video-url')?.value.trim();
  if (!url) { document.getElementById('n-block-video-url')?.focus(); return; }
  const videoId = _extractYtId(url) || url;
  const title   = document.getElementById('n-block-video-title')?.value.trim() || '';
  const channel = document.getElementById('n-block-video-title')?.dataset.channel || '';

  // フローチャートMap用インターセプト
  const _fcCb = window._notesFcVideoCallback;
  if (_fcCb) {
    window._notesFcVideoCallback = null;
    _fcCb({ videoId, title, channel, platform: 'youtube' });
    window._notesSheetClose();
    return;
  }

  // カラムスロットへの挿入・差し替え
  const ctx = window._notesColContext;
  window._notesColContext = null;
  if (ctx) {
    const r2 = _findNote(ctx.noteId);
    if (!r2) return;
    const colBlock = r2.note.blocks[ctx.colIdx];
    if (!colBlock || colBlock.type !== 'col') return;
    if (!colBlock.cols[ctx.slot]) colBlock.cols[ctx.slot] = [];
    const newBlock = { type: 'video', videoId, title, channel, duration: '', viewMode: 'inline', vidWidth: 100 };
    if (ctx.replaceBIdx != null) {
      const old = colBlock.cols[ctx.slot][ctx.replaceBIdx] || {};
      colBlock.cols[ctx.slot][ctx.replaceBIdx] = { ...newBlock, vidWidth: old.vidWidth || 30 };
    } else {
      colBlock.cols[ctx.slot].push(newBlock);
    }
    r2.note.updatedAt = Date.now();
    _save();
    window._notesSheetClose();
    _renderNote(ctx.noteId);
    return;
  }

  const r = _findNote(noteId);
  if (!r) return;
  const added = r.note.blocks.some(b => b.type === 'video' && b.videoId === videoId);
  if (added) { window.toast?.('この動画はすでに追加されています'); return; }
  _blocksInsertOrPush(r.note.blocks, { type: 'video', videoId, title, channel, duration: '', viewMode: 'inline', vidWidth: 100 });
  r.note.updatedAt = Date.now();
  _save();
  window._notesSheetClose();
  _renderNote(noteId);
};

window._notesAddVideoBlock = function(noteId) { window._notesShowVidPicker(noteId); };

// マインドマップ（v53.091）は同じ map ブロックに mode:'mind' を付けたもの。開くと js/mindmap.js のエディタになる
function _newMapBlock(mode) {
  return mode === 'mind'
    ? { type: 'map', mode: 'mind', name: 'マインドマップ', nodes: [], edges: [], abState: {} }
    : { type: 'map', name: 'マップ', nodes: [], edges: [], abState: {} };
}
window._notesAddMapBlock = function(noteId, mode) {
  const r = _findNote(noteId);
  if (!r) return;
  _blocksInsertOrPush(r.note.blocks, _newMapBlock(mode));
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

window._notesOpenMap = function(noteId, idx) {
  const r = _findNote(noteId);
  if (!r) return;
  const block = r.note.blocks[idx];
  if (!block || block.type !== 'map') return;
  if (!window.fcOpenEditor) return;
  window.fcOpenEditor(block, function(updated) {
    block.name    = updated.name;
    block.nodes   = updated.nodes;
    block.edges   = updated.edges;
    block.abState = updated.abState;
    if (updated.layout) block.layout = updated.layout;   // マインドマップの並べ方（v53.094）
    if (typeof updated.mapBg === 'string') block.mapBg = updated.mapBg;   // マインドマップの背景（v53.100。前の版・フローチャートは持たない）
    r.note.updatedAt = Date.now();
    // デバウンス経由だと失われることがあるため直接保存
    window._firebaseSaveNotes?.({ folders: _data, root: _root });
    if (!document.getElementById('fc-overlay')?.classList.contains('open')) {
      _renderNote(noteId);
    }
  });
};
window._notesColOpenMap = function(noteId, colIdx, slot, bIdx) {
  const r = _findNote(noteId);
  if (!r) return;
  const colBlock = r.note.blocks[colIdx];
  if (!colBlock || colBlock.type !== 'col') return;
  const block = (colBlock.cols[slot] || [])[bIdx];
  if (!block || block.type !== 'map') return;
  if (!window.fcOpenEditor) return;
  window.fcOpenEditor(block, function(updated) {
    block.name    = updated.name;
    block.nodes   = updated.nodes;
    block.edges   = updated.edges;
    block.abState = updated.abState;
    if (updated.layout) block.layout = updated.layout;   // マインドマップの並べ方（v53.094）
    if (typeof updated.mapBg === 'string') block.mapBg = updated.mapBg;   // マインドマップの背景（v53.100。前の版・フローチャートは持たない）
    r.note.updatedAt = Date.now();
    window._firebaseSaveNotes?.({ folders: _data, root: _root });
    if (!document.getElementById('fc-overlay')?.classList.contains('open')) {
      _renderNote(noteId);
    }
  });
};
window._notesAddImageBlock = function(noteId) {
  const r = _findNote(noteId);
  if (!r) return;
  const snapId = 'note_' + noteId + '_' + Date.now().toString(36);
  _blocksInsertOrPush(r.note.blocks, { type: 'image', snapId, refs: [] });
  r.note.updatedAt = Date.now();
  _save();
  _renderNote(noteId);
};

function _notesSnapAddPicker(noteId, targetSnapId) {
  _removeSheet();
  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.innerHTML = `
    <div class="n-sheet n-sheet-sm" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr"><span class="n-sheet-title">📸 画像を追加</span></div>
      <div class="n-src-list">
        <button class="n-src-btn" id="n-src-new-btn">
          <span class="n-src-icon">📷</span>
          <div class="n-src-info">
            <div class="n-src-ttl">新しく撮影・貼り付け</div>
            <div class="n-src-sub">スナップショットエディタで新規作成</div>
          </div>
          <span class="n-src-arr">›</span>
        </button>
        <button class="n-src-btn" id="n-src-hw-btn">
          <span class="n-src-icon">✏️</span>
          <div class="n-src-info">
            <div class="n-src-ttl">手書きキャンバス</div>
            <div class="n-src-sub">自由に描いてスナップに保存</div>
          </div>
          <span class="n-src-arr">›</span>
        </button>
        <button class="n-src-btn" id="n-src-lib-btn">
          <span class="n-src-icon">🎬</span>
          <div class="n-src-info">
            <div class="n-src-ttl">動画のスナップから選ぶ</div>
            <div class="n-src-sub">VPanelに登録済みの画像をインポート</div>
          </div>
          <span class="n-src-arr">›</span>
        </button>
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
      </div>
    </div>
  `;
  overlay.addEventListener('click', window._notesSheetClose);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));
  overlay.querySelector('#n-src-new-btn').addEventListener('click', () => {
    _removeSheet();
    window.triggerSnapFileInput?.();
  });
  overlay.querySelector('#n-src-hw-btn').addEventListener('click', () => {
    _removeSheet();
    window.snapOpenHandwritingCanvas?.();
  });
  overlay.querySelector('#n-src-lib-btn').addEventListener('click', () => {
    window._notesImgFromLib(noteId, targetSnapId);
  });
}

window._notesImgFromLib = async function(noteId, targetSnapId) {
  const r = _findNote(noteId);
  if (!r) return;
  const videoBs = r.note.blocks.filter(b => b.type === 'video' && b.videoId);
  const hasSnaps = videoBs.some(b => {
    const v = (window.videos || []).find(x => x.id === b.videoId);
    return (v?.snapshots?.length || 0) > 0;
  });
  if (!hasSnaps) {
    window.toast?.('VPanelにスナップショットが登録されている動画がありません');
    return;
  }
  _removeSheet();
  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.dataset.noteId = noteId;
  overlay.innerHTML = `
    <div class="n-sheet" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr">
        <button class="n-sheet-back" onclick="window._notesSheetClose()">‹</button>
        <span class="n-sheet-title">🎬 スナップを選ぶ</span>
      </div>
      <div class="n-sheet-body" id="n-snap-picker-body" style="overflow-y:auto;flex:1"></div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
      </div>
    </div>
  `;
  overlay.addEventListener('click', window._notesSheetClose);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));

  const body = document.getElementById('n-snap-picker-body');
  if (!body) return;

  for (const b of videoBs) {
    const v = (window.videos || []).find(x => x.id === b.videoId);
    const refs = v?.snapshots || [];
    if (!refs.length) continue;

    const hdr = document.createElement('div');
    hdr.className = 'n-snap-picker-hdr';
    hdr.textContent = b.title || b.videoId || '';
    body.appendChild(hdr);

    const grid = document.createElement('div');
    grid.className = 'n-snap-picker-grid';
    body.appendChild(grid);

    for (const ref of refs) {
      const card = document.createElement('div');
      card.className = 'n-snap-picker-card';
      card.title = ref.memo || '';
      card.onclick = () => window._notesAddSnapToBlock(noteId, targetSnapId, ref.id);
      card.innerHTML = `<span class="n-snap-picker-ph">📷</span>`;
      grid.appendChild(card);

      (async () => {
        try {
          const snap = await getSnapshot(ref.id);
          if (snap?.blob) {
            let url = _snapBlobCache.get(ref.id);
            if (!url) { url = URL.createObjectURL(snap.blob); _snapBlobCache.set(ref.id, url); }
            card.innerHTML = `<img src="${url}" style="width:100%;height:100%;object-fit:cover;border-radius:4px">`;
          }
        } catch {}
      })();
    }
  }
};

window._notesAddSnapToBlock = async function(noteId, targetSnapId, refSnapId) {
  const r = _findNote(noteId);
  if (!r) return;
  _removeSheet();
  window.toast?.('📷 読み込み中…');
  try {
    const snap = await getSnapshot(refSnapId);
    if (!snap?.blob) { window.toast?.('スナップの取得に失敗しました'); return; }
    const newSnapId = 'note_' + noteId + '_' + Date.now().toString(36);
    await putSnapshot(newSnapId, targetSnapId, snap.blob, snap.annotations || []);
    const block = r.note.blocks.find(b => b.snapId === targetSnapId);
    if (!block) { window.toast?.('スナップブロックが見つかりません'); return; }
    block.refs = block.refs || [];
    block.refs.push({ id: newSnapId, memo: '', order: block.refs.length });
    r.note.updatedAt = Date.now();
    _save();
    _renderNote(noteId);
    window.toast?.('📷 スナップを追加しました');
  } catch(e) { console.error('_notesAddSnapToBlock:', e); window.toast?.('エラーが発生しました'); }
};

function _initNoteSnap(noteId, snapId, block, blockIdx) {
  window._noteSnapVideos = window._noteSnapVideos || {};
  window._noteSnapVideos[snapId] = { id: snapId, snapshots: block.refs || [] };

  window._onSnapSync = async (sid, refs) => {
    if (sid !== snapId) return;
    const r2 = _findNote(noteId);
    if (!r2) return;
    const b = r2.note.blocks[blockIdx];
    if (b && b.snapId === snapId) {
      b.refs = refs;
      r2.note.updatedAt = Date.now();
      // 画像のFirestoreアップロードが完了してからノートを保存する（クロスデバイス同期のレースコンディション対策）
      if (pendingUploads.size > 0) await Promise.allSettled([...pendingUploads]);
      _save();
    }
  };

  const container = document.getElementById('n-snap-' + snapId);
  if (container && window.initSnapshotSection) {
    window.initSnapshotSection(snapId, container, {
      onAddClick: () => _notesSnapAddPicker(noteId, snapId)
    });
  }
}

function _initNoteSnapForCol(noteId, snapId, colIdx, slot) {
  window._noteSnapVideos = window._noteSnapVideos || {};
  window._noteSnapVideos[snapId] = { id: snapId, snapshots: [] };
  window._onSnapSync = async (sid, refs) => {
    if (sid !== snapId) return;
    const r2 = _findNote(noteId);
    if (!r2) return;
    const colBlock = r2.note.blocks[colIdx];
    if (!colBlock || colBlock.type !== 'col') return;
    const ib = (colBlock.cols[slot] || []).find(b => b.snapId === snapId);
    if (ib) {
      ib.refs = refs; r2.note.updatedAt = Date.now();
      if (pendingUploads.size > 0) await Promise.allSettled([...pendingUploads]);
      _save();
    }
  };
  const container = document.getElementById('n-snap-' + snapId);
  if (container && window.initSnapshotSection) {
    window.initSnapshotSection(snapId, container, { onAddClick: () => _notesSnapAddPicker(noteId, snapId) });
  }
}

function _showVideoAddSheet(noteId) {
  _removeSheet();
  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.dataset.mode = 'video-add';
  overlay.dataset.noteId = noteId;
  overlay.dataset.viewMode = 'inline';
  overlay.innerHTML = `
    <div class="n-sheet n-sheet-sm" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr"><span class="n-sheet-title">📹 動画を追加</span></div>
      <div class="n-sheet-body">
        <label class="n-sheet-lbl">YouTube URL</label>
        <input id="n-block-video-url" class="n-sheet-input" type="text"
               placeholder="https://www.youtube.com/watch?v=..."
               style="margin-bottom:10px"
               onkeydown="if(event.key==='Enter') window._notesVideoConfirm()">
        <label class="n-sheet-lbl">タイトル（省略可）</label>
        <input id="n-block-video-title" class="n-sheet-input" type="text" placeholder="動画タイトル"
               onkeydown="if(event.key==='Enter') window._notesVideoConfirm()">
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
        <button class="n-btn n-btn-primary" onclick="window._notesVideoConfirm()">追加する</button>
      </div>
    </div>
  `;
  overlay.addEventListener('click', window._notesSheetClose);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));
  setTimeout(() => document.getElementById('n-block-video-url')?.focus(), 80);
}

window._notesVmPick = function(vm) {
  const overlay = document.getElementById('n-sheet-overlay');
  if (overlay) overlay.dataset.viewMode = vm;
  document.querySelectorAll('#n-vm-pick .n-vm-btn').forEach(b => b.classList.toggle('sel', b.dataset.vm === vm));
};

window._notesVideoConfirm = function() {
  const overlay = document.getElementById('n-sheet-overlay');
  if (!overlay) return;
  const noteId   = overlay.dataset.noteId;
  const viewMode = overlay.dataset.viewMode || 'carousel';
  const url = document.getElementById('n-block-video-url')?.value.trim();
  if (!url) { document.getElementById('n-block-video-url')?.focus(); return; }
  const ytId   = _extractYtId(url);
  const listId = _extractPlaylistId(url);
  const isPlaylist = !ytId && !!listId;
  const videoId = ytId || listId || url;
  const title   = document.getElementById('n-block-video-title')?.value.trim() || '';
  const channel = document.getElementById('n-block-video-title')?.dataset.channel || '';
  const thumb   = document.getElementById('n-block-video-title')?.dataset.thumb || '';

  const block = { type: 'video', videoId, title, channel, duration: '', viewMode: 'inline', vidWidth: 100 };
  if (isPlaylist) { block.isPlaylist = true; if (thumb) block.thumb = thumb; }

  const ctx = window._notesColContext;
  window._notesColContext = null;
  if (ctx) {
    const r2 = _findNote(ctx.noteId);
    if (!r2) return;
    const colBlock = r2.note.blocks[ctx.colIdx];
    if (!colBlock || colBlock.type !== 'col') return;
    if (!colBlock.cols[ctx.slot]) colBlock.cols[ctx.slot] = [];
    const newBlock = { ...block, viewMode: 'inline' };
    if (ctx.replaceBIdx != null) {
      const old = colBlock.cols[ctx.slot][ctx.replaceBIdx] || {};
      colBlock.cols[ctx.slot][ctx.replaceBIdx] = { ...newBlock, vidWidth: old.vidWidth || 30 };
    } else {
      colBlock.cols[ctx.slot].push(newBlock);
    }
    r2.note.updatedAt = Date.now();
    _save();
    window._notesSheetClose();
    _renderNote(ctx.noteId);
    return;
  }

  const r = _findNote(noteId);
  if (!r) return;
  _blocksInsertOrPush(r.note.blocks, block);
  r.note.updatedAt = Date.now();
  _save();
  window._notesSheetClose();
  _renderNote(noteId);
};

function _showImageAddSheet(noteId) {
  _removeSheet();
  window._notesImgDataUrl = null;
  const overlay = document.createElement('div');
  overlay.id = 'n-sheet-overlay';
  overlay.className = 'n-sheet-overlay';
  overlay.dataset.mode = 'image-add';
  overlay.dataset.noteId = noteId;
  overlay.innerHTML = `
    <div class="n-sheet n-sheet-sm" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr"><span class="n-sheet-title">📸 画像を追加</span></div>
      <div class="n-sheet-body">
        <div class="n-img-drop" id="n-img-drop" onclick="document.getElementById('n-block-img-file').click()">
          <input type="file" id="n-block-img-file" accept="image/*" style="display:none"
                 onchange="window._notesImgFileChange(this)">
          <div id="n-img-drop-label">📸 クリックして画像を選択</div>
          <img id="n-block-img-preview" style="display:none;max-width:100%;border-radius:6px;margin-top:8px">
        </div>
        <label class="n-sheet-lbl" style="margin-top:10px">キャプション（省略可）</label>
        <input id="n-block-img-caption" class="n-sheet-input" type="text" placeholder="画像の説明"
               onkeydown="if(event.key==='Enter') window._notesImageConfirm()">
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._notesSheetClose()">キャンセル</button>
        <button class="n-btn n-btn-primary" onclick="window._notesImageConfirm()">追加する</button>
      </div>
    </div>
  `;
  overlay.addEventListener('click', window._notesSheetClose);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('vis'));
}

window._notesImageConfirm = function() {
  const overlay = document.getElementById('n-sheet-overlay');
  if (!overlay) return;
  const noteId = overlay.dataset.noteId;
  const src = window._notesImgDataUrl || '';
  if (!src) { document.getElementById('n-block-img-file')?.click(); return; }
  const caption = document.getElementById('n-block-img-caption')?.value.trim() || '';
  const r = _findNote(noteId);
  if (!r) return;
  _blocksInsertOrPush(r.note.blocks, { type: 'image', src, caption });
  r.note.updatedAt = Date.now();
  _save();
  window._notesImgDataUrl = null;
  window._notesSheetClose();
  _renderNote(noteId);
};

// called from "+ New" button and category "+" buttons
window.notesNew = function(catId = null) {
  _showCreateSheet({ mode: 'create', catId: catId || null });
};

// ── VPanel integration ──
// ノートを1つ選ぶだけの使い方（Dashboard のリンク・v53.361）。同じ窓・ノートには何も書かない
let _nvpsPick = null;
window.notesPickFor = function(fn) { _nvpsPick = fn; window.notesAddVideo('__pick__'); };
window._notesVpPick = function(noteId) { const fn = _nvpsPick; window._notesVpSheetClose(); fn?.(noteId); };
window.notesAddVideo = function(arg) {
  const videoId = typeof arg === 'string' ? arg : arg?.id;
  if (!videoId) return;
  const pick = videoId === '__pick__' && !!_nvpsPick;
  if (!pick) _nvpsPick = null;
  const sheet = document.getElementById('notesVpSheet');
  if (!sheet) return;
  const list = document.getElementById('notesVpSheetList');
  if (!list) return;
  const noteItemHTML = (n) => {
    const dotCls = STATUS_DOT[n.status] || '';
    const statusLbl = STATUS_LABEL[n.status] || '';
    const statusCls = STATUS_CLS[n.status] || '';
    return `<div class="nvps-note-item" data-nid="${_esc(n.id)}" onclick="${pick ? `window._notesVpPick('${n.id}')` : `window._notesVpAddConfirm('${n.id}','${_esc(videoId)}')`}">
      <span class="n-note-dot ${dotCls}" style="width:8px;height:8px"></span>
      <span class="nvps-note-name">${_esc(n.name)}</span>
      <span class="n-s-badge ${statusCls}" style="font-size:10px">${statusLbl}</span>
    </div>`;
  };
  let h = '';
  if (_root.length) {
    h += `<div class="nvps-cat-lbl">📄 フォルダなし</div>`;
    for (const n of _root) h += noteItemHTML(n);
  }
  for (const cat of _data) {
    h += `<div class="nvps-cat-lbl">${cat.icon} ${_esc(cat.name)}</div>`;
    for (const n of cat.notes) h += noteItemHTML(n);
  }
  // その場で新しいノートを作成して追加
  if (!pick) h += `<div class="nvps-note-item" onclick="window._notesVpCreateAndAdd('${_esc(videoId)}')" style="border-top:1px solid var(--border);margin-top:6px;padding-top:10px">
    <span style="font-size:15px;color:var(--accent);width:8px;text-align:center;line-height:1">＋</span>
    <span class="nvps-note-name" style="color:var(--accent);font-weight:700">新しいノートを作成</span>
  </div>`;
  list.innerHTML = h;
  const ttl = sheet.querySelector('.nvps-title'); if (ttl) ttl.textContent = pick ? '📓 どのノートのリンクを貼りますか？' : '📓 どのノートに追加しますか？';
  document.body.appendChild(sheet); // DOM末尾に移動して確実にVPanel上に表示
  sheet.classList.add('vis');
};

window._notesVpSheetClose = function() {
  _nvpsPick = null;
  document.getElementById('notesVpSheet')?.classList.remove('vis');
};

// その場で新しいノートを作成し、その動画を追加する
window._notesVpCreateAndAdd = function(videoId) {
  const name = (prompt('新しいノートの名前を入力してください') || '').trim();
  if (!name) return;
  const newNote = { id: _uid(), name, status: 'new', tags: [], updatedAt: Date.now(), blocks: [] };
  _root.push(newNote);
  _save();
  _renderSb?.();
  _renderRecent?.();
  // 作成したノートにこの動画を追加（_notesVpAddConfirm が追加＋閉じる＋トーストを実行）
  window._notesVpAddConfirm(newNote.id, videoId);
};

window._notesVpAddConfirm = function(noteId, videoId) {
  const r = _findNote(noteId);
  if (!r) return;
  const note = r.note;
  if (!note.blocks.some(b => b.type === 'video' && b.videoId === videoId)) {
    const v = (window.videos || []).find(x => x.id === videoId);
    const title = v?.title || '';
    const channel = v?.ch || '';
    const duration = v?.duration || '';
    const platform = v ? (v.pt || v.src || 'youtube') : 'youtube';
    const isYT = platform === 'youtube';
    note.blocks.push({
      type: 'video', videoId, title, channel, duration, memo: '', viewMode: 'inline', vidWidth: 100,
      platform,
      ytId: (isYT && v?.ytId) ? v.ytId : undefined,
      vmHash: v?.vmHash || undefined,
      thumb: isYT ? undefined : (v?.thumb && !v.thumb.includes('vumbnail.com') ? v.thumb : undefined),
    });
    note.updatedAt = Date.now();
    _save();
  }
  window._notesVpSheetClose();
  window.toast?.(`📓「${note.name}」に追加しました`);
  if (_activeId === noteId) _renderNote(noteId);
};

// ── フィルターオーバーレイからノートに動画を追加 ──
window._notesGetName = function(noteId) {
  const r = _findNote(noteId);
  return r?.note?.name || noteId;
};

window._notesAddFromLib = function(videoId, noteId) {
  // フローチャートMap用インターセプト
  const _fcCb = window._notesFcVideoCallback;
  if (_fcCb) {
    window._notesFcVideoCallback = null;
    const v2 = (window.videos || []).find(x => x.id === videoId);
    if (v2) {
      const platform2 = v2.pt || v2.src || 'youtube';
      const ytId2 = v2.ytId || (platform2 === 'youtube' ? v2.id : null);
      _fcCb({ videoId, platform: platform2, ytId: ytId2||undefined, vmHash: v2.vmHash||undefined, title: v2.title||'', channel: v2.channel||v2.ch||'', duration: v2.duration||'', bookmarks: v2.bookmarks||[] });
    }
    return;
  }

  const r = _findNote(noteId);
  if (!r) return;
  const note = r.note;
  const v = (window.videos || []).find(x => x.id === videoId);
  if (!v) return;
  const platform = v.pt || v.src || 'youtube';
  const ytId = v.ytId || (platform === 'youtube' ? v.id : null);
  const vidBlock = {
    type: 'video', videoId, platform, viewMode: 'inline', vidWidth: 100,
    ytId: ytId || undefined,
    vmHash: v.vmHash || undefined,
    thumb: ytId ? undefined
         : (v.thumb && !v.thumb.includes('vumbnail.com') ? v.thumb : undefined),
    title: v.title || '', channel: v.channel || v.ch || '', duration: v.duration || '', memo: ''
  };
  const ctx = window._notesColContext;
  window._notesColContext = null;
  if (ctx && ctx.noteId === noteId) {
    const colBlock = note.blocks[ctx.colIdx];
    if (colBlock && colBlock.type === 'col') {
      if (!colBlock.cols[ctx.slot]) colBlock.cols[ctx.slot] = [];
      colBlock.cols[ctx.slot].push(vidBlock);
      note.updatedAt = Date.now();
      _save();
      window.toast?.(`📓「${note.name}」に「${v.title || videoId}」を追加しました`);
      if (_activeId === noteId) _renderNote(noteId);
      return;
    }
  }
  const alreadyInCol = note.blocks.some(b =>
    b.type === 'col' && b.cols?.some(sl => sl?.some(sb => sb.videoId === videoId))
  );
  if (!alreadyInCol && !note.blocks.some(b => b.type === 'video' && b.videoId === videoId)) {
    note.blocks.push(vidBlock);
    note.updatedAt = Date.now();
    _save();
  }
  window.toast?.(`📓「${note.name}」に「${v.title || videoId}」を追加しました`);
  if (_activeId === noteId) _renderNote(noteId);
};

// ── テキスト書式ツールバー ──
function _setupFormatBar() {
  if (document.getElementById('n-fmt-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'n-fmt-bar';
  bar.className = 'n-fmt-bar';
  bar.innerHTML = `
    <button class="n-fmt-btn" data-cmd="bold"          title="太字 (Ctrl+B)"><b>B</b></button>
    <button class="n-fmt-btn" data-cmd="italic"        title="斜体 (Ctrl+I)"><i>I</i></button>
    <button class="n-fmt-btn" data-cmd="underline"     title="下線 (Ctrl+U)"><u>U</u></button>
    <button class="n-fmt-btn" data-cmd="strikeThrough" title="取り消し線"><s>S</s></button>
    <div class="n-fmt-sep"></div>
    <button class="n-fmt-btn" data-cmd="fontSize" data-val="1" title="最小" style="font-size:9px">A</button>
    <button class="n-fmt-btn" data-cmd="fontSize" data-val="2" title="小" style="font-size:11px">A</button>
    <button class="n-fmt-btn" data-cmd="fontSize" data-val="3" title="標準" style="font-size:13px">A</button>
    <button class="n-fmt-btn" data-cmd="fontSize" data-val="5" title="大" style="font-size:16px">A</button>
    <button class="n-fmt-btn" data-cmd="fontSize" data-val="7" title="最大" style="font-size:20px">A</button>
    <div class="n-fmt-sep"></div>
    <button class="n-fmt-btn n-fmt-marker-trigger" title="マーカー">🌟</button>
    <button class="n-fmt-btn" data-cmd="removeFormat"                    title="書式クリア">✕</button>
  `;
  // マーカー色パレット（フローティングバー用）
  const palette = document.createElement('div');
  palette.className = 'n-fmt-palette';
  palette.id = 'nFmtPalette';
  const colors = [
    { val: '#fff176', label: '黄' },
    { val: '#f48fb1', label: 'ピンク' },
    { val: '#a5d6a7', label: '緑' },
    { val: '#90caf9', label: '青' },
    { val: '#ffcc80', label: 'オレンジ' },
    { val: '#ce93d8', label: '紫' },
  ];
  palette.innerHTML = colors.map(c =>
    `<button class="n-fmt-palette-dot" data-cmd="hiliteColor" data-val="${c.val}" title="${c.label}" style="background:${c.val}"></button>`
  ).join('') + `<button class="n-fmt-palette-dot n-fmt-palette-clear" data-cmd="removeFormat" title="クリア">✕</button>`;
  bar.appendChild(palette);

  // パレット開閉
  bar.querySelector('.n-fmt-marker-trigger').addEventListener('mousedown', e => {
    e.preventDefault(); e.stopPropagation();
    palette.classList.toggle('vis');
  });
  bar.querySelector('.n-fmt-marker-trigger').addEventListener('touchend', e => {
    e.preventDefault(); e.stopPropagation();
    palette.classList.toggle('vis');
  });
  // パレット内ボタンクリック
  palette.addEventListener('mousedown', e => {
    e.preventDefault(); e.stopPropagation();
    const dot = e.target.closest('[data-cmd]');
    if (!dot) return;
    _applyFmtCmd(dot.dataset.cmd, dot.dataset.val);
    palette.classList.remove('vis');
  });
  palette.addEventListener('touchend', e => {
    e.preventDefault(); e.stopPropagation();
    const dot = e.target.closest('[data-cmd]');
    if (!dot) return;
    _applyFmtCmd(dot.dataset.cmd, dot.dataset.val);
    palette.classList.remove('vis');
  });

  bar.addEventListener('mousedown', e => {
    e.preventDefault();
    const btn = e.target.closest('[data-cmd]');
    if (!btn) return;
    _applyFmtCmd(btn.dataset.cmd, btn.dataset.val);
  });
  bar.addEventListener('touchstart', e => {
    e.preventDefault();
  }, { passive: false });
  bar.addEventListener('touchend', e => {
    e.preventDefault();
    const btn = e.target.closest('[data-cmd]');
    if (!btn) return;
    _applyFmtCmd(btn.dataset.cmd, btn.dataset.val);
  });
  document.body.appendChild(bar);

  // モバイル: topbar 内の書式ボタンをワイヤーアップ
  const topbarFmt = document.getElementById('nTopbarFmt');
  if (topbarFmt) {
    topbarFmt.addEventListener('touchstart', e => {
      e.preventDefault(); // blur・selection クリア防止
    }, { passive: false });
    topbarFmt.addEventListener('touchend', e => {
      e.preventDefault();
      const btn = e.target.closest('[data-cmd]');
      if (!btn) return;
      // Android では tap で selection が消えるため保存済み range を復元
      _applyFmtCmd(btn.dataset.cmd, btn.dataset.val);
    });
    // マウス操作（デスクトップ兼用）
    topbarFmt.addEventListener('mousedown', e => {
      e.preventDefault();
      const btn = e.target.closest('[data-cmd]');
      if (!btn) return;
      _applyFmtCmd(btn.dataset.cmd, btn.dataset.val);
    });

    // topbar マーカー色パレット
    const tbPalette = document.getElementById('nTopbarPalette');
    const tbMarkerBtn = topbarFmt.querySelector('.n-topbar-marker-trigger');
    if (tbPalette && tbMarkerBtn) {
      const tColors = [
        { val: '#fff176', label: '黄' },
        { val: '#f48fb1', label: 'ピンク' },
        { val: '#a5d6a7', label: '緑' },
        { val: '#90caf9', label: '青' },
        { val: '#ffcc80', label: 'オレンジ' },
        { val: '#ce93d8', label: '紫' },
      ];
      tbPalette.innerHTML = tColors.map(c =>
        `<button class="n-fmt-palette-dot" data-cmd="hiliteColor" data-val="${c.val}" title="${c.label}" style="background:${c.val}"></button>`
      ).join('') + `<button class="n-fmt-palette-dot n-fmt-palette-clear" data-cmd="removeFormat" title="クリア">✕</button>`;
      const toggleTbPalette = e => { e.preventDefault(); e.stopPropagation(); tbPalette.classList.toggle('vis'); };
      tbMarkerBtn.addEventListener('mousedown', toggleTbPalette);
      tbMarkerBtn.addEventListener('touchend', toggleTbPalette);
      const handleTbPalettePick = e => {
        e.preventDefault(); e.stopPropagation();
        const dot = e.target.closest('[data-cmd]');
        if (!dot) return;
        _applyFmtCmd(dot.dataset.cmd, dot.dataset.val);
        tbPalette.classList.remove('vis');
      };
      tbPalette.addEventListener('mousedown', handleTbPalettePick);
      tbPalette.addEventListener('touchend', handleTbPalettePick);
    }
  }

  // selectionchange で常に range を保存（Android用）
  document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const node = sel.anchorNode;
      const editable = (node?.nodeType === 3 ? node.parentElement : node)?.closest?.('.n-editable');
      if (editable) {
        _savedFmtRange = sel.getRangeAt(0).cloneRange();
        _savedFmtEl = editable;
      }
    }
    _onSelectionChange();
  });
  // Android: selectionchange alone is unreliable after finger lift — touchend is the reliable trigger
  document.addEventListener('touchend', () => {
    clearTimeout(_fmtDebounce);
    _fmtDebounce = setTimeout(_checkFmtBar, 200);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      document.getElementById('n-fmt-bar')?.classList.remove('vis');
      document.getElementById('nFmtPalette')?.classList.remove('vis');
      document.getElementById('nTopbarPalette')?.classList.remove('vis');
    }
  });
  // パレットを外クリックで閉じる
  document.addEventListener('mousedown', e => {
    if (!e.target.closest('.n-fmt-palette, .n-fmt-marker-trigger, .n-topbar-palette, .n-topbar-marker-trigger')) {
      document.getElementById('nFmtPalette')?.classList.remove('vis');
      document.getElementById('nTopbarPalette')?.classList.remove('vis');
    }
  });
}

let _savedFmtRange = null;
let _savedFmtEl = null;
function _applyFmtCmd(cmd, val) {
  // 全画面トグル (選択不要)
  if (cmd === 'fullscreen') {
    const main = document.querySelector('.notes-main');
    if (!main) return;
    const on = main.classList.toggle('n-fullscreen');
    const btn = document.querySelector('[data-cmd="fullscreen"]');
    if (btn) btn.textContent = on ? '⤡' : '⤢';
    // フルスクリーン時はtopbarを常時表示
    const tb = document.querySelector('.notes-topbar');
    if (tb && on) tb.classList.remove('n-tb-hidden', 'n-tb-floating');
    return;
  }
  // 保存済み range を復元してから execCommand
  if (_savedFmtRange && _savedFmtEl) {
    _savedFmtEl.focus();
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(_savedFmtRange);
  }
  if (cmd === 'createLink') {
    const url = window.prompt('リンクURL', 'https://');
    if (!url) return;
    document.execCommand('createLink', false, url);
  } else if (cmd === 'code') {
    const text = window.getSelection()?.toString() || '';
    document.execCommand('insertHTML', false, `<code>${text || '\u200B'}</code>`);
  } else {
    document.execCommand(cmd, false, val || null);
  }
  setTimeout(() => {
    if (cmd !== 'undo' && cmd !== 'redo') {
      const el = _savedFmtEl || document.querySelector('.n-editable:focus');
      if (el) window._notesBlockSave(el);
    }
    _updateTopbarFmt();
    _updateFmtBar();
  }, 0);
}

let _fmtDebounce = null;
function _checkFmtBar() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) {
    document.getElementById('n-fmt-bar')?.classList.remove('vis');
    return;
  }
  const node = sel.anchorNode;
  if (!node) return;
  const editable = node.nodeType === 3 ? node.parentElement?.closest('.n-editable') : node.closest?.('.n-editable');
  if (!editable) {
    document.getElementById('n-fmt-bar')?.classList.remove('vis');
    return;
  }
  _positionFmtBar(sel);
  _updateFmtBar();
}
function _onSelectionChange() {
  clearTimeout(_fmtDebounce);
  _fmtDebounce = setTimeout(_checkFmtBar, 150);
}

function _positionFmtBar(sel) {
  const bar = document.getElementById('n-fmt-bar');
  if (!bar) return;
  bar.classList.add('vis');
  const bw = bar.offsetWidth || 260;
  const bh = bar.offsetHeight || 36;
  const margin = 8;

  // Get selection bounding rect (fall back to saved range for Android)
  let rect = null;
  try {
    const range = (sel && sel.rangeCount > 0) ? sel.getRangeAt(0) : _savedFmtRange;
    if (range) rect = range.getBoundingClientRect();
  } catch (e) {}
  if (!rect || (rect.width === 0 && rect.height === 0)) rect = null;

  bar.style.transform = '';

  // Horizontal: centered on selection, clamped to screen
  if (rect) {
    let left = rect.left + rect.width / 2 - bw / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - bw - margin));
    bar.style.left = left + 'px';
  } else {
    bar.style.left = Math.max(margin, window.innerWidth / 2 - bw / 2) + 'px';
  }

  if (_isTouchDevice()) {
    // Mobile: place BELOW the selection so we don't overlap the text.
    // The OS native bar (cut/copy/paste) appears ABOVE the selection handles,
    // so placing our bar below avoids collision with both text and OS bar.
    if (rect) {
      // 48px clearance for selection handles below the text
      const below = rect.bottom + 48;
      const above = rect.top - bh - 8;
      if (below + bh + margin <= window.innerHeight) {
        bar.style.top = below + 'px';
      } else if (above >= margin) {
        // Not enough room below — go above, accepting possible OS toolbar overlap
        bar.style.top = above + 'px';
      } else {
        bar.style.top = margin + 'px';
      }
    } else {
      bar.style.top = '72px';
    }
  } else {
    if (rect) {
      let top = rect.top > bh + 12 ? rect.top - bh - 8 : rect.bottom + 8;
      top = Math.max(margin, Math.min(top, window.innerHeight - bh - margin));
      bar.style.top = top + 'px';
    } else {
      bar.style.top = margin + 'px';
    }
  }
}

function _updateTopbarFmt() {
  const toolbar = document.getElementById('nTopbarFmt');
  if (!toolbar) return;
  ['bold','italic','underline','strikeThrough'].forEach(cmd => {
    const btn = toolbar.querySelector(`[data-cmd="${cmd}"]`);
    if (btn) btn.classList.toggle('active', document.queryCommandState(cmd));
  });
}

function _updateFmtBar() {
  const bar = document.getElementById('n-fmt-bar');
  if (!bar) return;
  ['bold','italic','underline','strikeThrough'].forEach(cmd => {
    const btn = bar.querySelector(`[data-cmd="${cmd}"]`);
    if (btn) btn.classList.toggle('active', document.queryCommandState(cmd));
  });
}

// ── topbar scroll-aware ──
function _setupTopbarScroll() {
  if (window._notesScrollSetup) return;
  window._notesScrollSetup = true;
  let _lastY = 0;
  let _ticking = false;
  window.addEventListener('scroll', () => {
    if (!document.getElementById('notesTab')?.classList.contains('active')) return;
    if (_ticking) return;
    _ticking = true;
    requestAnimationFrame(() => {
      const tb = document.querySelector('.notes-topbar');
      if (tb) {
        const y = window.scrollY;
        // フルスクリーン中は常時表示
        if (document.querySelector('.notes-main.n-fullscreen')) {
          tb.classList.remove('n-tb-hidden', 'n-tb-floating');
          _lastY = y;
          _ticking = false;
          return;
        }
        const delta = y - _lastY;
        if (y < 10) {
          tb.classList.remove('n-tb-hidden', 'n-tb-floating');
        } else if (delta < 0) {
          tb.classList.remove('n-tb-hidden');
          tb.classList.add('n-tb-floating');
        } else if (delta > 2) {
          tb.classList.add('n-tb-hidden');
          tb.classList.remove('n-tb-floating');
        }
        _lastY = y;
      }
      _ticking = false;
    });
  }, { passive: true });
}

// ── init ──
export function renderNotes() {
  _setupFormatBar();
  _setupTopbarScroll();
  // タブ切り替え時は常にサイドバー表示・未選択状態をデフォルトにする
  _activeId = null;
  _renderSb();
  const bc = document.getElementById('notesBreadcrumb');
  if (bc) bc.innerHTML = '';
  const content = document.getElementById('notesContent');
  if (content) content.innerHTML = '';
  ['nVideoViewBtn', 'nVideoViewSep', 'nTocBtn', 'nTocSep'].forEach(x => { const el = document.getElementById(x); if (el) el.style.display = 'none'; }); document.getElementById('note-toc-pop')?.remove();
  // デフォルトでサイドバーを開く（モバイルはオーバーレイも表示）
  document.getElementById('notesSidebar')?.classList.add('open');
  if (window.innerWidth < 768) {
    document.getElementById('notesSbOverlay')?.classList.add('vis');
  }
  _renderRecent();
}

// ── ホバーライン移動モード ──────────────────────────────────────
let _moveMode = null;

function _moveModeEsc(e) { if (e.key === 'Escape') _notesMoveCancelAll(); }

function _notesMoveCancelAll() {
  if (!_moveMode) return;
  const root = document.getElementById('n-blocks-' + _moveMode.noteId);
  root?.classList.remove('n-move-active');
  root?.querySelectorAll('.n-move-gap').forEach(g => g.remove());
  root?.querySelectorAll('.n-col-slot').forEach(s => s.classList.remove('n-move-active'));
  root?.querySelectorAll('.n-moving').forEach(el => el.classList.remove('n-moving'));
  root?.querySelectorAll('.n-vl-card.n-vl-drop-target').forEach(card => {
    card.classList.remove('n-vl-drop-target');
    if (card._vlDropHandler) { card.removeEventListener('click', card._vlDropHandler); delete card._vlDropHandler; }
  });
  document.removeEventListener('keydown', _moveModeEsc);
  document.getElementById('n-move-overlay')?.remove();
  document.getElementById('n-move-banner')?.remove();
  _moveMode = null;
}
window._notesMoveCancelAll = _notesMoveCancelAll;

function _makeMoveGap(clickHandler, noop) {
  const el = document.createElement('div');
  el.className = 'n-move-gap' + (noop ? ' n-move-gap-noop' : '');
  if (!noop) el.addEventListener('click', () => { clickHandler(); });
  return el;
}

// 移動モード共通起動 — 全コンテナにギャップラインを展開
function _startMoveMode(noteId, src) {
  if (_moveMode) { _notesMoveCancelAll(); return; }
  _moveMode = { noteId, ...src };

  const root = document.getElementById('n-blocks-' + noteId);
  if (!root) return;

  root.classList.add('n-move-active');

  // オーバーレイ＋上部バナー
  const overlay = document.createElement('div');
  overlay.id = 'n-move-overlay';
  overlay.className = 'n-move-overlay';
  document.body.appendChild(overlay);

  const banner = document.createElement('div');
  banner.id = 'n-move-banner';
  banner.className = 'n-move-banner';
  banner.innerHTML = '<span>📍 移動モード — 移動先のラインをタップ</span>'
    + '<button class="n-move-banner-cancel" onclick="window._notesMoveCancelAll()">✕ キャンセル</button>';
  document.body.appendChild(banner);

  // ── 移動元ブロックをハイライト ──
  if (src.type === 'block') {
    root.querySelector(`.n-block-wrap[data-idx="${src.srcIdx}"]`)?.classList.add('n-moving');
  } else if (src.type === 'col') {
    root.querySelector(
      `.n-col-slot[data-col-idx="${src.colIdx}"][data-slot="${src.slot}"]`
    )?.querySelectorAll('.n-col-block-wrap')[src.srcBIdx]?.classList.add('n-moving');
  } else if (src.type === 'vlist-item' || src.type === 'vlist-copy') {
    const rowId = `n-vl-r-${noteId}-${src.vlVideoId}`.replace(/[^a-zA-Z0-9\-_]/g, '_');
    document.getElementById(rowId)?.classList.add('n-moving');
  }

  // ── メインリストにギャップ挿入 ──
  const r = _findNote(noteId);
  const isColTypeBlock = src.type === 'block' && r?.note?.blocks?.[src.srcIdx]?.type === 'col';
  const mainWraps = [...root.querySelectorAll(':scope > .n-block-wrap')];
  root.insertBefore(
    _makeMoveGap(() => _execMove(noteId, 'block', -1, null, null),
      src.type === 'block' && src.srcIdx === 0),
    mainWraps[0] || null
  );
  mainWraps.forEach((w, i) => {
    const noop = src.type === 'block' && (i === src.srcIdx - 1 || i === src.srcIdx);
    w.after(_makeMoveGap(() => _execMove(noteId, 'block', i, null, null), noop));
  });

  // ── 全カラムスロットにギャップ挿入（col型ブロックは除外）──
  if (!isColTypeBlock) {
    root.querySelectorAll('.n-col-slot').forEach(slotEl => {
      const tColIdx = parseInt(slotEl.dataset.colIdx);
      const tSlot   = parseInt(slotEl.dataset.slot);
      slotEl.classList.add('n-move-active');

      const colWraps = [...slotEl.querySelectorAll(':scope > .n-col-block-wrap')];
      const isSameSlot = src.type === 'col' && src.colIdx === tColIdx && src.slot === tSlot;
      slotEl.insertBefore(
        _makeMoveGap(() => _execMove(noteId, 'col', -1, tColIdx, tSlot),
          isSameSlot && src.srcBIdx === 0),
        colWraps[0] || null
      );
      colWraps.forEach((w, i) => {
        const noop = isSameSlot && (i === src.srcBIdx - 1 || i === src.srcBIdx);
        w.after(_makeMoveGap(() => _execMove(noteId, 'col', i, tColIdx, tSlot), noop));
      });
    });
  }

  // ── 動画ブロックを移動中: manual vlistカードをドロップターゲットにする ──
  const srcBlock = src.type === 'block' ? r?.note?.blocks?.[src.srcIdx]
    : src.type === 'col' ? r?.note?.blocks?.[src.colIdx]?.cols?.[src.slot]?.[src.srcBIdx]
    : null;
  const isVideoSrc = srcBlock?.type === 'video' || src.type === 'vlist-item' || src.type === 'vlist-copy';
  if (isVideoSrc) {
    root.querySelectorAll('.n-vl-card[data-note-id][data-path]').forEach(card => {
      const vlPath = card.dataset.path;
      if (src.type === 'vlist-item' && vlPath === src.vlPath) return; // 自分自身は除外
      const vlRef = _vlGetBlockByPath(noteId, vlPath);
      if (!vlRef?.block || vlRef.block.mode !== 'manual') return; // manual only
      card.classList.add('n-vl-drop-target');
      const handler = (e) => { e.stopPropagation(); _execMoveToVlist(noteId, vlPath); };
      card.addEventListener('click', handler);
      card._vlDropHandler = handler;
    });
  }

  document.addEventListener('keydown', _moveModeEsc);
}

// ── vlistカードへのドロップ実行 ──
function _execMoveToVlist(noteId, vlPath) {
  if (!_moveMode || _moveMode.noteId !== noteId) return;
  const { type: srcType, srcIdx, colIdx: srcColIdx, slot: srcSlot, srcBIdx } = _moveMode;
  const r = _findNote(noteId);
  if (!r) { _notesMoveCancelAll(); return; }
  const vlRef = _vlGetBlockByPath(noteId, vlPath);
  if (!vlRef?.block || vlRef.block.type !== 'vidlist' || vlRef.block.mode !== 'manual') { _notesMoveCancelAll(); return; }

  let videoId;
  if (srcType === 'vlist-item') {
    videoId = _moveMode.vlVideoId;
    const srcVlRef = _vlGetBlockByPath(noteId, _moveMode.vlPath);
    if (srcVlRef?.block?.mode === 'manual' && Array.isArray(srcVlRef.block.ids))
      srcVlRef.block.ids = srcVlRef.block.ids.filter(id => id !== videoId);
  } else if (srcType === 'block') {
    const b = r.note.blocks[srcIdx];
    if (b?.type !== 'video') { _notesMoveCancelAll(); return; }
    videoId = b.videoId;
    r.note.blocks.splice(srcIdx, 1);
  } else if (srcType === 'col') {
    const srcArr = r.note.blocks[srcColIdx]?.cols?.[srcSlot];
    if (!srcArr) { _notesMoveCancelAll(); return; }
    const b = srcArr[srcBIdx];
    if (b?.type !== 'video') { _notesMoveCancelAll(); return; }
    videoId = b.videoId;
    srcArr.splice(srcBIdx, 1);
  }
  if (!videoId) { _notesMoveCancelAll(); return; }

  if (!Array.isArray(vlRef.block.ids)) vlRef.block.ids = [];
  if (!vlRef.block.ids.includes(videoId)) vlRef.block.ids.unshift(videoId);

  r.note.updatedAt = Date.now();
  _save();
  _notesMoveCancelAll();
  _renderNote(noteId);
}

// 移動実行
function _execMove(noteId, tgtType, afterIdx, tgtColIdx, tgtSlot) {
  if (!_moveMode || _moveMode.noteId !== noteId) return;
  const { type: srcType, srcIdx, colIdx: srcColIdx, slot: srcSlot, srcBIdx } = _moveMode;
  const r = _findNote(noteId);
  if (!r) { _notesMoveCancelAll(); return; }

  // 移動元からブロックを取り出す
  let moved;
  if (srcType === 'block') {
    [moved] = r.note.blocks.splice(srcIdx, 1);
  } else if (srcType === 'col') {
    const srcArr = r.note.blocks[srcColIdx]?.cols?.[srcSlot];
    if (!srcArr) { _notesMoveCancelAll(); return; }
    [moved] = srcArr.splice(srcBIdx, 1);
  } else if (srcType === 'vlist-item') {
    const { vlPath, vlVideoId } = _moveMode;
    const vlRef = _vlGetBlockByPath(noteId, vlPath);
    if (!vlRef?.block) { _notesMoveCancelAll(); return; }
    if (vlRef.block.mode === 'manual' && Array.isArray(vlRef.block.ids)) {
      vlRef.block.ids = vlRef.block.ids.filter(id => id !== vlVideoId);
    }
    const libV = (window.videos || []).find(v => v.id === vlVideoId);
    moved = { type: 'video', videoId: vlVideoId, title: libV?.title || '', channel: libV?.channel || libV?.ch || '', duration: '', viewMode: 'inline', vidWidth: 100 };
  } else if (srcType === 'vlist-copy') {
    const libV = (window.videos || []).find(v => v.id === _moveMode.vlVideoId);
    moved = { type: 'video', videoId: _moveMode.vlVideoId, title: libV?.title || '', channel: libV?.channel || libV?.ch || '', duration: '', viewMode: 'inline', vidWidth: 100 };
  }

  // 挿入先に応じて位置計算して挿入
  if (tgtType === 'block') {
    // メインリストへ
    let ins = srcType === 'block'
      ? (afterIdx < srcIdx ? afterIdx + 1 : afterIdx)
      : afterIdx + 1;
    ins = Math.max(0, Math.min(r.note.blocks.length, ins));
    r.note.blocks.splice(ins, 0, moved);
  } else {
    // カラムスロットへ
    // main→col の場合、splice(srcIdx) でメイン配列が1つ縮んでいるので tgtColIdx を補正
    const adjColIdx = (srcType === 'block' && tgtColIdx > srcIdx) ? tgtColIdx - 1 : tgtColIdx;
    const tgtArr = r.note.blocks[adjColIdx]?.cols?.[tgtSlot];
    if (!tgtArr) { _notesMoveCancelAll(); return; }
    const isSameSlot = srcType === 'col' && srcColIdx === tgtColIdx && srcSlot === tgtSlot;
    let ins = isSameSlot
      ? (afterIdx < srcBIdx ? afterIdx + 1 : afterIdx)
      : afterIdx + 1;
    ins = Math.max(0, Math.min(tgtArr.length, ins));
    tgtArr.splice(ins, 0, moved);
  }

  r.note.updatedAt = Date.now();
  _save();
  _notesMoveCancelAll();
  _renderNote(noteId);
}

// 公開エントリポイント
window._notesMoveStart       = (noteId, srcIdx)                => _startMoveMode(noteId, { type: 'block', srcIdx });
window._notesColMoveStart    = (noteId, colIdx, slot, srcBIdx) => _startMoveMode(noteId, { type: 'col', colIdx, slot, srcBIdx });
window._notesVlItemMoveStart = (noteId, path, videoId)         => _startMoveMode(noteId, { type: 'vlist-item', vlPath: path, vlVideoId: videoId });
window._notesVlItemCopyStart = (noteId, path, videoId)         => _startMoveMode(noteId, { type: 'vlist-copy', vlPath: path, vlVideoId: videoId });
