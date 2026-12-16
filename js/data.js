// ═══ WAZA KIMURA — データ操作 ═══

// ─── 自動保存（debounce + 直列化）───
// 連打しても (1) 600ms待ってまとめて1回、(2) 保存中はもう1回だけ予約して直列実行。
// これで saveUserData が並走して競合チェックをすり抜ける事故を防ぐ。
let _autoSaveTimer = null;
let _saveInFlight = false;
let _savePending = false;
let _nowWaiters = [];   // saveNow() で「保存できたか」を待っている人（次に始まる保存の結果を渡す）

async function _runSave() {
  if (_saveInFlight) { _savePending = true; return; } // 実行中なら末尾に1回だけ予約
  _saveInFlight = true;
  const waiters = _nowWaiters.splice(0);   // この保存が始まる前に頼まれた分だけ、この結果を渡す
  let ok = false;
  try {
    if (window.saveUserData) ok = (await window.saveUserData()) === true;
  } catch (e) {
    console.error('debounceSave error:', e);
  } finally {
    waiters.forEach(r => { try { r(ok); } catch (_) {} });
    _saveInFlight = false;
    if (_savePending) { _savePending = false; _runSave(); } // 予約分を流す
  }
}

export function debounceSave() {
  clearTimeout(_autoSaveTimer);
  _autoSaveTimer = setTimeout(_runSave, 600);
}

// 今すぐ保存して、クラウドに書けたか（true/false）を返す（v53.306）。
// 同じ直列の道（_runSave）を通るので、保存が並走しない。保存中に呼ばれたら、その次の保存の結果を返す。
export function saveNow() {
  clearTimeout(_autoSaveTimer);
  return new Promise(res => { _nowWaiters.push(res); _runSave(); });
}




export function qWatch(id) {
  const v = window.videos?.find(v => v.id === id);
  if (v) { v.watched = !v.watched; window.AF(); window.toast(v.watched ? '✅ 視聴済み' : '👁 未視聴に戻しました'); debounceSave(); }
}

export function archOne(id) {
  const v = window.videos?.find(v => v.id === id);
  if (!v) return;
  v.archived = true;
  window.AF();
  window.toastUndo('📦 アーカイブ', () => { v.archived = false; window.AF(); });
}

export function setPrio(id, prio) {
  const v = window.videos?.find(v => v.id === id);
  if (!v) return;
  v.prio = (v.prio === prio) ? '保留' : prio;
  debounceSave();
  if (window.renderOrg) window.renderOrg();
  const emoji = { '今すぐ': '🔴', 'そのうち': '🔵', '保留': '⬜' }[v.prio] || '';
  window.toast(emoji + ' Priority: ' + v.prio);
}
