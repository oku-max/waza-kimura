// ═══ WAZA KIMURA — UI共通 ═══

// Firebase経由のトースト（script[0]用）
export function showToast(msg, duration = 3000) {
  const existing = document.getElementById('wk-toast');
  if (existing) existing.remove();
  const t = document.createElement('div');
  t.id = 'wk-toast';
  t.textContent = msg;
  t.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:#333;color:#fff;padding:10px 18px;border-radius:8px;z-index:9999;font-size:13px;opacity:1;transition:opacity 0.3s';
  document.body.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, duration);
}

// アプリ内トースト（#toastエレメント使用）
export function toast(msg, duration = 2200) {
  const t = document.getElementById('toast');
  if (!t) { try { console.warn('[toast]', msg); } catch(e) {} return; } // 要素が無くても落ちない
  clearTimeout(t._tid);
  t.innerHTML = '';
  t.appendChild(document.createTextNode(msg));
  t.classList.add('show');
  t._tid = setTimeout(() => t.classList.remove('show'), duration); // 呼び出し側のdurationを尊重
}

// 取り消しボタン付きトースト
// label は省略時 '↩ 取り消し'。用途によって「⏮ 最初から」等に差し替えられる。
export function toastUndo(msg, undoFn, label) {
  const t = document.getElementById('toast');
  clearTimeout(t._tid);
  t.innerHTML = '';
  t.appendChild(document.createTextNode(msg));
  const btn = document.createElement('button');
  btn.textContent = label || '↩ 取り消し';
  btn.className = 'toast-undo-btn';
  btn.onclick = () => { clearTimeout(t._tid); t.classList.remove('show'); undoFn(); };
  t.appendChild(btn);
  t.classList.add('show');
  t._tid = setTimeout(() => t.classList.remove('show'), 5000);
}

// スクロールヘルパー
export function scr(id, dir) {
  const el = document.getElementById('srow-' + id);
  if (el) el.scrollLeft += dir * 160;
}

// タブ切り替え
export function switchTab(t) {
  if (window.openVPanelId) window.closeVPanel?.();
  if (document.getElementById('vp-panel')?.classList.contains('show')) window.closePanel?.();
  // organizeタブはhomeタブのテーブルビューとして統合
  if (t === 'organize') { window._libViewMode = 'org'; t = 'home'; }
  // archiveタブはsettingsタブのサブタブとして統合
  if (t === 'archive') { window._pendingSettingsSub = 'archive'; t = 'settings'; }
  ['home','community','archive','settings','admin','search','notes','drills','murmurs','dashboard'].forEach(n => {
    const p  = document.getElementById(n + 'Tab');   if (p)  p.className  = 'tab-panel' + (t === n ? ' active' : '');
    const m  = document.getElementById('mnav-' + n); if (m)  m.className  = 'mn-i'      + (t === n ? ' active' : '');
    const tn = document.getElementById('tnav-' + n); if (tn) tn.className = 'tn-i'      + (t === n ? ' active' : '');
    const fn = document.getElementById('fnav-' + n); if (fn) fn.className = 'fs-nav-i'  + (t === n ? ' active' : '');
  });
  // ob-help-btn は acct-menu 内の「使い方ガイド」に統合済み（v52.398〜）
  try {
    const libC = document.getElementById('fs-library-content');
    const orgC = document.getElementById('fs-organize-content');
    const settingsC = document.getElementById('fs-settings-content');
    if (t === 'home') {
      if (settingsC) settingsC.style.display = 'none';
      // ほかのタブから戻るだけなので、開いているリストは閉じない（v53.055。以前は戻るたびにマスターになった）
      window._cvInternalNav = true;
      window._libView?.(window._libViewMode || 'card');
    } else if (t === 'settings' || t === 'admin') {
      if (orgC) orgC.style.display = 'none';
      if (libC) libC.style.display = 'none';
      if (settingsC) settingsC.style.display = t === 'settings' ? '' : 'none';
    } else if (t === 'search' || t === 'notes' || t === 'murmurs' || t === 'drills' || t === 'dashboard') {
      if (orgC) orgC.style.display = 'none';
      if (libC) libC.style.display = 'none';
      if (settingsC) settingsC.style.display = 'none';
      const fsEl = document.getElementById('filterSidebar');
      const rz   = document.getElementById('sbResizer');
      if (fsEl) fsEl.style.setProperty('display', 'none', 'important');
      if (rz)   rz.style.setProperty('display',   'none', 'important');
    } else {
      const fsEl = document.getElementById('filterSidebar');
      const rz   = document.getElementById('sbResizer');
      if (fsEl) fsEl.style.removeProperty('display');
      if (rz)   rz.style.removeProperty('display');
      if (orgC) orgC.style.display = 'none';
      if (libC) libC.style.display = '';
      if (settingsC) settingsC.style.display = 'none';
    }
    window.showFsBulkBtn?.(t === 'home');
    window.showOrgFsBulkBtn?.(false);
  } catch(e) { console.error('switchTab sidebar error:', e); }
  if (t === 'community') window.renderComm?.();
  if (t === 'settings') { window.renderSettings?.(); window.switchSettingsSub?.(window._pendingSettingsSub || 'settings'); window._pendingSettingsSub = null; }
  if (t === 'admin')     window.renderAdminDashboard?.();
  if (t === 'search')   window.ytSrInit?.();
  if (t === 'notes')    window.renderNotes?.();
  if (t === 'murmurs')  window.renderMurmurs?.();
  if (t === 'drills')   window.renderDrills?.();
  if (t === 'dashboard') window.renderDashboard?.();   // v53.319 試験版（オーナーだけ）
  if (window.bulkMode) {
    if (t !== 'home') window.exitBulk?.();
  }
}
