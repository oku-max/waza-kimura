// ═══ WAZA KIMURA — Firebase・認証 v52.255 ═══
import { showToast } from './ui.js';

const firebaseConfig = {
  apiKey: "AIzaSyC1VafF24ys4XdTZe7lqIDAZjSmOUqM6Lw",
  authDomain: "waza-kimura.firebaseapp.com",
  projectId: "waza-kimura",
  storageBucket: "waza-kimura.firebasestorage.app",
  messagingSenderId: "502684957551",
  appId: "1:502684957551:web:0e16f0d37868851479869a"
};

firebase.initializeApp(firebaseConfig);
export const auth    = firebase.auth();
export const db      = firebase.firestore();
export const storage = firebase.storage();
// iOS Safari/WebKit で WebSocket が30秒ハングしてからlong-pollingにフォールバックする問題の対策。
// 最初からlong-pollingを使うことで、その30秒待ちを回避する。
db.settings({ experimentalForceLongPolling: true });

export let currentUser = null;
let _durFetchDone = false; // duration補完は初回ロード1回だけ

// ── 本数が減る保存への歯止め ───────────────────────────────
// videos.json は1ファイルを上書きする方式なので、減った状態で保存した瞬間に
// 差分は復元できなくなる。「クラウドにある本数」を覚えておき、ユーザーが承知して
// 減らした分（明示削除・バックアップ復元）を超えて減っていたら確認してから書く。
let _videosCloudCount = 0;  // クラウド側の本数（読込時・保存成功時に更新）
let _deleteIntent     = 0;  // ユーザーが承知のうえ減らした本数
// いま手元の動画データがどこから来たか。'storage' 以外のときに Storage のファイルを
// 上書きしてはいけない（読んでいないファイルを潰すことになる）。
let _videosSource = 'none'; // 'storage' | 'firestore-legacy' | 'none'
// 明示的に減らす経路はここで申告する（申告の無い減少は事故として扱う）
window._wkDeleteIntent = function(n) { _deleteIntent += Math.max(0, Number(n) || 0); };

// ── この端末の動画の控え（v52.934・起動を待たせないため）──────────────────
// 起動のたびに 10MB 超の videos.json を落とし切るまで「0本」だった（オーナーの実測で約5秒）。
// そこで、クラウドから読んだ／クラウドへ書いた中身を「そのまま」この端末（IndexedDB）に控え、
// 次に開いたときは控えを先に出し、クラウドが届いたら次のとおり扱う:
//   ・同じ版（updatedAt が同じ）… 控え＝クラウドなので、画面はそのまま。保存のロックを外す
//   ・違う版（ほかの端末で更新）… 控えを捨てて、クラウドで丸ごと入れ替える（足し合わせない＝
//                                 ほかの端末で消した動画を戻さない）
//   ・読めない … 控えを出したまま、保存はロックのまま（今までどおり）
// 控えはクラウドへは書かない。控えの版のまま保存することも無い（保存はクラウドが届いてから）。
const _VC_DB = 'wk-video-cache', _VC_STORE = 'c';
let _vcShown = false;      // いま画面に出ているのは控え（クラウドはまだ）
let _vcAt = '';            // 出している控えの版（updatedAt）
let _vcDirty = false;      // 控えを出している間に変更があった（保存を待たせている）
let _vcNeedsSave = false;  // 控えを読み込んだときの変換で保存が要る形になった
let _vcSettled = false;    // このログインで、クラウドの結果が出た（以後、控えは出さない）
function _vcOpen() {
  return new Promise((res, rej) => {
    try {
      const rq = indexedDB.open(_VC_DB, 1);
      rq.onupgradeneeded = () => { try { rq.result.createObjectStore(_VC_STORE); } catch (e) {} };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    } catch (e) { rej(e); }
  });
}
async function _vcRead(uid) {
  try {
    const dbx = await _vcOpen();
    return await new Promise(res => {
      const rq = dbx.transaction(_VC_STORE, 'readonly').objectStore(_VC_STORE).get(uid);
      rq.onsuccess = () => res(rq.result || null);
      rq.onerror = () => res(null);
    });
  } catch (e) { return null; }
}
// text はクラウドのファイルと同じ文字列（読んだもの／書いたもの）。それ以外は控えにしない
function _vcWrite(uid, text, updatedAt) {
  if (!uid || !text || !updatedAt) return;
  setTimeout(async () => {
    try {
      const dbx = await _vcOpen();
      dbx.transaction(_VC_STORE, 'readwrite').objectStore(_VC_STORE).put({ text, updatedAt, at: Date.now() }, uid);
    } catch (e) { console.warn('[videoCache] 控えを書けませんでした:', e?.message || e); }
  }, 300);   // 画面の描画を先に済ませる。書けずに閉じても、次はクラウドで入れ替わるだけ（安全側）
}
async function _vcShow(uid) {
  const rec = await _vcRead(uid);
  if (!rec?.text || !rec.updatedAt) return;
  // 待っている間にクラウドが届いた・ユーザーが変わった・すでに動画がある → 出さない
  if (_vcSettled || currentUser?.uid !== uid || (window.videos || []).length) return;
  let data = null;
  try { data = JSON.parse(rec.text); } catch (e) { return; }
  if (!Array.isArray(data?.videos) || !data.videos.length || data.updatedAt !== rec.updatedAt) return;
  if (_vcSettled || currentUser?.uid !== uid || (window.videos || []).length) return;
  _vcNeedsSave = await _applyVideosData(data.videos);   // クラウドを読んだときと同じ変換を通す
  _vcShown = true; _vcAt = rec.updatedAt; _vcDirty = false;
  window.__pmark?.('v_cache');
  console.log('[videoCache] 控えを表示:', data.videos.length, '本 /', rec.updatedAt);
  window.AF?.();
  if (window._libViewMode === 'org') window.renderOrg?.();
}
// クラウドの結果が出たときに呼ぶ。控えを出していたら、その状態を返して控えの扱いを終える
function _vcTakeOver() {
  _vcSettled = true;
  if (!_vcShown) return null;
  const st = { at: _vcAt, dirty: _vcDirty, needsSave: _vcNeedsSave };
  _vcShown = false; _vcAt = ''; _vcDirty = false; _vcNeedsSave = false;
  return st;
}
window._wkVideoCacheState = () => ({ shown: _vcShown, at: _vcAt, dirty: _vcDirty, settled: _vcSettled });

window._currentUserUid = () => currentUser?.uid;

auth.onAuthStateChanged(async (user) => {
  const _prevUid = currentUser?.uid || null;
  const _newUid = user?.uid || null;
  // ユーザーが変わったら必ず全リスナーを先に解除する（Firebase標準パターン）
  if (_notesUnsubscribe)  { _notesUnsubscribe();  _notesUnsubscribe  = null; }
  if (_videosUnsubscribe) { _videosUnsubscribe(); _videosUnsubscribe = null; }
  if (_cvUnsubscribe)     { _cvUnsubscribe();     _cvUnsubscribe     = null; }
  if (_murmursUnsubscribe) { _murmursUnsubscribe(); _murmursUnsubscribe = null; }
  if (_regUnsubscribe)     { _regUnsubscribe();     _regUnsubscribe     = null; }

  // ユーザーが実際に変わった/ログアウトしたときだけ保存を一旦ロック。
  // （同一ユーザーのトークン更新では再ロード中も保存ロックの警告を出さない）
  if (_newUid !== _prevUid) {
    _videosReady = false;
    _settingsReady = false;
    _regReady = false;
    _regWriteBlocked = false;
  }
  currentUser = user;
  if (window.__pmark && !window.__perf?.auth) window.__pmark('auth');
  updateAuthUI(user);
  if (user) {
    window._notesInitForUser?.();
    window._murmursInitForUser?.();
    // この端末の控えを先に出す（待たない。クラウドの読み込みと並んで走る）
    _vcSettled = false; _vcShown = false; _vcDirty = false;
    _vcShow(user.uid);
    _cvFiltStart(user.uid);           // リストごとの絞り込み（小さい文書）。待たない＝動画の読み込みと並んで走る
    _drillStart(user.uid);            // ドリル（data/drills・小さい文書）。待たない
    _mkStart(user.uid);               // つぶやきの種類の一覧（data/murmurKinds・小さい文書）。待たない
    _vpPrefStart(user.uid);           // 動画パネルのショートカット（data/vpPrefs・小さい文書）。待たない
    _grpStart(user.uid);              // グルーピング（data/groupings・小さい文書）。待たない
    _dashStart(user.uid);             // Dashboard（試験版・data/dashboard・小さい文書）。待たない
    loadNotes(user.uid);              // ノート（v53.092）。待たない＝動画（10MB 超）の読み込みを待たずに届く。届くまでノートは保存しない（_notesReady）
    await loadUserData(user.uid);
    await loadCvStartup(user.uid);   // 起動設定(list/scope/共有直近ビュー)を settings より先に読む
    window.__pmark?.('cv_startup');
    await loadUserSettings(user.uid);
    window.__pmark?.('settings');
    await loadTagRegistry(user.uid);  // 設定（テンプレート含む）を読んだ後でないと、旧テンプレートを移せない
    _cvWatch(user.uid);               // 他端末のカスタムビュー変更を拾う（読むだけ）
    await loadMurmurs(user.uid);
    await loadTagMasterAliases(user.uid);
    await loadTagRules(user.uid);
  } else {
    _notesReady = false;
    window._notesClear?.();
    window._murmursClear?.();
    // 絞り込みの見張りを止めて、以後クラウドへ書かない（この端末の控えは消さない）
    if (_cvFiltUnsub) { _cvFiltUnsub(); _cvFiltUnsub = null; }
    _cvFiltReady = false; _cvFiltUid = null;
    if (_drillUnsub) { _drillUnsub(); _drillUnsub = null; }
    _drillReady = false; _drillUid = null;
    if (_vpPrefUnsub) { _vpPrefUnsub(); _vpPrefUnsub = null; }
    _vpPrefReady = false; _vpPrefUid = null;
    if (_dashUnsub) { _dashUnsub(); _dashUnsub = null; }
    _dashReady = false; _dashUid = null;
    if (_mkUnsub) { _mkUnsub(); _mkUnsub = null; }
    _mkReady = false; _mkUid = null;
    if (_grpUnsub) { _grpUnsub(); _grpUnsub = null; }
    _grpReady = false; _grpUid = null;
  }
});

// ── Firestore リアルタイム同期 共通 ──
// Firestoreはネスト配列（Array<Array>）を禁止。保存前に配列→オブジェクト変換、読み込み後に逆変換する
function _packNested(v) {
  if (Array.isArray(v)) {
    const mapped = v.map(_packNested);
    return mapped.map(item => Array.isArray(item) ? { _s: item } : item);
  }
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, val] of Object.entries(v)) o[k] = _packNested(val);
    return o;
  }
  return v;
}
function _unpackNested(v) {
  if (Array.isArray(v)) {
    return v.map(item =>
      (item && typeof item === 'object' && '_s' in item && Object.keys(item).length === 1)
        ? _unpackNested(item._s)
        : _unpackNested(item)
    );
  }
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, val] of Object.entries(v)) o[k] = _unpackNested(val);
    return o;
  }
  return v;
}

let _notesUnsubscribe = null;
let _murmursUnsubscribe = null;
let _videosUnsubscribe = null;
let _videosLoadedAt = '';
// ── 保存ガード用フラグ（v52.558）──
// クラウドの状態を「確実に把握できた」ときだけ true。読み込み失敗時は false のままにして、
// 空/部分データでクラウドを上書きする事故（cf. v52.541 カスタムビュー消失）を防ぐ。
let _videosReady = false;   // loadUserData がクラウドの動画状態を確定できた
// 読むだけの窓口（v53.299）: 開いていない動画のメモに解説ノート（Opus）を入れるのは、クラウドの動画を読み終えた後だけ（読む前の控えに足すと、届いた版で捨てられる）
window._wkVideosReady = () => _videosReady;
let _settingsReady = false; // loadUserSettings がクラウドの設定状態を確定できた
// セッションID: このタブ/ページロードを一意に識別（メモリのみ、再起動で再生成）
const _sessionId = Math.random().toString(36).slice(2);

// クラウドのノートを読み終えた（または「無い」と分かった）ときだけ true（v53.092）。
// それまでは保存しない。以前は読み込みの前にノートを作る・直すと、その中身だけでクラウドのノート全部を上書きしていた。
let _notesReady = false;
window._firebaseSaveNotes = async function(payload) {
  if (!currentUser) { console.warn('[notes] save skipped: not logged in'); return false; }
  if (!_notesReady) { console.warn('[notes] save held: cloud notes not loaded yet'); window._notesMarkUnsent?.(); return false; }
  try {
    const uid = currentUser.uid;
    const updatedAt = new Date().toISOString();
    const folders = Array.isArray(payload) ? payload : (payload?.folders || []);
    const root    = Array.isArray(payload) ? []      : (payload?.root    || []);
    const safe     = _packNested(JSON.parse(JSON.stringify(folders)));
    const safeRoot = _packNested(JSON.parse(JSON.stringify(root)));
    await db.collection('users').doc(uid).collection('data').doc('notes').set({
      data: safe, root: safeRoot, updatedAt, savedBy: _sessionId
    });
    console.log('[notes] saved', folders.length, 'folders,', root.length, 'root notes');
    return true;
  } catch(e) { console.error('[notes] save error:', e); showToast('⚠️ ノート保存失敗: ' + e.message, 5000); return false; }
};
// クラウドのノートを読み終えたか（v53.312・読み終える前に足したノートを保存しない守りは _firebaseSaveNotes が持つ）
window._wkNotesReady = () => !!currentUser && _notesReady;

async function loadNotes(uid) {
  if (_notesUnsubscribe) { _notesUnsubscribe(); _notesUnsubscribe = null; }
  _notesReady = false;
  const docRef = db.collection('users').doc(uid).collection('data').doc('notes');
  let first = true;

  _notesUnsubscribe = docRef.onSnapshot(async snap => {
    if (currentUser?.uid !== uid) return; // stale listener guard: 別ユーザーに切り替わっていたら無視
    const snapData = snap.exists ? snap.data() : null;
    if (first) {
      // 1回目＝クラウドの今の中身。ここで初めて保存してよくなる。読み込み前に作ったノートは notes.js が足し合わせて送る
      first = false;
      _notesReady = true;
      if (window.__perf) { try { window.__perf.notes_kb = Math.round(JSON.stringify(snapData || {}).length / 1024); } catch (e) {} }
      window.__pmark?.('notes');
      const has = !!(snapData && (snapData.data?.length || snapData.root?.length));
      window._notesCloudReady?.(has ? {
        folders: _unpackNested(snapData.data || []),
        root: snapData.root ? _unpackNested(snapData.root) : []
      } : null);
      return;
    }
    if (!snap.exists) return;
    // フォルダが0件でもroot（フォルダ外）ノートがあれば読み込む
    if (!snapData?.data?.length && !snapData?.root?.length) return;
    if (snapData.savedBy === _sessionId) return;
    window._notesLoadFromRemote?.({
      folders: _unpackNested(snapData.data || []),
      root: snapData.root ? _unpackNested(snapData.root) : []
    });
  }, e => console.error('notes onSnapshot:', e));
}

// ═══ Journal（Murmurs）══════════════════════════════════════
// 新規 doc: users/{uid}/data/murmurs。他の doc には一切触らない。
window._firebaseSaveMurmurs = async function(payload) {
  if (!currentUser) { console.warn('[murmurs] save skipped: not logged in'); return; }
  const data = Array.isArray(payload?.data) ? payload.data : [];
  const tpls = Array.isArray(payload?.tpls) ? payload.tpls : [];
  try {
    const uid = currentUser.uid;
    await db.collection('users').doc(uid).collection('data').doc('murmurs').set({
      data: JSON.parse(JSON.stringify(data)),
      tpls: JSON.parse(JSON.stringify(tpls)),
      updatedAt: new Date().toISOString(),
      savedBy: _sessionId
    });
    console.log('[murmurs] saved', data.length, 'murmurs,', tpls.length, 'templates');
  } catch(e) {
    console.error('[murmurs] save error:', e);
    showToast('⚠️ Journal の保存に失敗しました: ' + e.message, 5000);
  }
};

async function loadMurmurs(uid) {
  if (_murmursUnsubscribe) { _murmursUnsubscribe(); _murmursUnsubscribe = null; }
  const docRef = db.collection('users').doc(uid).collection('data').doc('murmurs');

  // 初回は get() で「クラウドにまだ無い」ことを確定させる。
  // 確定するまで murmurs 側は保存しない（空でクラウドを上書きしないため）。
  try {
    const snap = await docRef.get();
    if (currentUser?.uid !== uid) return;
    if (snap.exists) {
      const d = snap.data();
      window._murmursLoadFromRemote?.({ data: d?.data || [], tpls: d?.tpls || [] });
    } else {
      window._murmursMarkReady?.();   // クラウドに無いと確定 → ローカル分を上げてよい
    }
  } catch(e) {
    // 読めなかったときは _ready を立てない＝保存もしない（部分データでの上書き防止）
    console.error('[murmurs] initial load failed:', e);
    return;
  }

  _murmursUnsubscribe = docRef.onSnapshot(snap => {
    if (currentUser?.uid !== uid) return;   // 別ユーザーに切り替わっていたら無視
    if (!snap.exists) return;
    const d = snap.data();
    if (d?.savedBy === _sessionId) return;  // 自分が書いたものは読み返さない
    window._murmursLoadFromRemote?.({ data: d?.data || [], tpls: d?.tpls || [] });
  }, e => console.error('murmurs onSnapshot:', e));
}

// 手動同期：ヘッダーの同期ボタンから呼ばれる
window._notesSyncNow = async function() {
  if (!currentUser) return;
  // 未保存のローカル変更がある間は同期を拒否（上書き競合防止）
  if (window._notesHasPendingSave?.()) {
    showToast('⚠️ 保存中です。しばらくしてから再試行してください', 3000);
    return;
  }
  const icon = document.getElementById('nSyncIcon');
  const lbl  = document.getElementById('nSyncLbl');
  const btn  = document.getElementById('nSyncBtn');
  if (btn) btn.disabled = true;
  if (icon) icon.textContent = '⟳';
  if (lbl)  lbl.textContent  = '同期中…';
  try {
    const snap = await db.collection('users').doc(currentUser.uid).collection('data').doc('notes').get();
    // フォルダが0件でもroot（フォルダ外）ノートがあれば読み込む
    if (snap.exists && (snap.data()?.data?.length || snap.data()?.root?.length)) {
      const d = snap.data();
      window._notesLoadFromRemote?.({
        folders: _unpackNested(d.data || []),
        root: d.root ? _unpackNested(d.root) : []
      });
    }
  } catch(e) {
    console.error('[sync] manual sync failed:', e);
    showToast('⚠️ 同期に失敗しました: ' + e.message, 4000);
  } finally {
    if (btn) btn.disabled = false;
    if (icon) icon.textContent = '✓';
    if (lbl)  lbl.textContent  = '完了';
    setTimeout(() => {
      if (icon) icon.textContent = '↕';
      if (lbl)  lbl.textContent  = '同期';
    }, 2000);
  }
};

export function updateAuthUI(user) {
  const signIn = () => {
    const p = new firebase.auth.GoogleAuthProvider();
    auth.signInWithPopup(p).catch(e => console.error('login error:', e));
  };
  // グローバルに公開（ドロップダウン内の未ログインボタンから呼ぶ）
  window._acctSignIn = signIn;

  const acctBtn      = document.getElementById('acct-btn');
  const menuUser     = document.getElementById('acct-menu-user');
  const menuLogin    = document.getElementById('acct-menu-login');
  const menuAddVideo = document.getElementById('acct-menu-add-video');
  const menuLogout   = document.getElementById('acct-menu-logout');
  const sep1         = document.getElementById('acct-sep1');
  const sep2         = document.getElementById('acct-sep2');
  const avatarText   = document.getElementById('acct-menu-avatar-text');
  const userName     = document.getElementById('acct-menu-user-name');
  const userEmail    = document.getElementById('acct-menu-user-email');

  if (user) {
    const initial = (user.displayName || user.email || '?')[0].toUpperCase();
    if (acctBtn) {
      acctBtn.textContent = initial;
      acctBtn.className   = 'acct-btn acct-btn-in';
      acctBtn.title       = user.displayName || user.email || '';
    }
    if (avatarText) avatarText.textContent = initial;
    if (userName)   userName.textContent   = user.displayName || '';
    if (userEmail)  userEmail.textContent  = user.email || '';
    if (menuUser)     menuUser.style.display     = '';
    if (menuLogin)    menuLogin.style.display     = 'none';
    if (menuAddVideo) menuAddVideo.style.display  = '';
    if (sep1)         sep1.style.display           = '';
    if (sep2)         sep2.style.display           = '';
    if (menuLogout) {
      menuLogout.style.display = '';
      menuLogout.onclick = () => { auth.signOut(); window.closeAcctMenu?.(); };
    }
  } else {
    if (acctBtn) {
      acctBtn.textContent = '👤';
      acctBtn.className   = 'acct-btn acct-btn-out';
      acctBtn.title       = 'ログイン';
    }
    if (menuUser)     menuUser.style.display     = 'none';
    if (menuLogin)    menuLogin.style.display      = '';
    if (menuAddVideo) menuAddVideo.style.display   = 'none';
    if (sep1)         sep1.style.display            = 'none';
    if (sep2)         sep2.style.display            = 'none';
    if (menuLogout)   menuLogout.style.display      = 'none';
    window._ytToken = null;
  }
  window.initOwnerSettings?.();
}

// 動画データをメモリに適用してマイグレーションを実行。再保存が必要なら true を返す
async function _applyVideosData(saved) {
  saved.forEach(sv => {
    const v = window.videos?.find(v => v.id === sv.id);
    if (v) Object.assign(v, sv);
    else if (window.videos) window.videos.push(sv);
  });
  if (window.migrateAllVideos && window.videos) window.videos = window.migrateAllVideos(window.videos);
  (window.videos || []).forEach(v => {
    // 旧表記が保存データに残っていれば正準値へ書き換え（status未設定のものは触らない）
    if (v.status === '把握' || v.status === '習得中') v.status = window.normStatus(v.status);
  });
  // v52.814: ログインのたびに走っていた一括再タグ付け（retagAllFromTitle）を廃止。
  // タイトルからのキーワード推定で、ユーザーの動画に勝手にタグを書き込んでいた。
  // 既に付いているタグはそのまま残る（消さない）。以後タグを足すのはユーザーだけ。
  const _oneMonthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  let migratedAddedAt = 0;
  (window.videos || []).forEach(v => { if (!v.addedAt) { v.addedAt = _oneMonthAgo; migratedAddedAt++; } });
  if (migratedAddedAt > 0) console.log(`[migration] addedAt補完: ${migratedAddedAt}本`);
  // v52.876: マーク（v.fav/next/drill）・習得（v.status）を普通のタグ（v.tg.mark / v.tg.status）へ写す。
  // 足すだけ・元の欄は消さない・まだ写していない動画だけ。クラウドの動画を読み終えたここでだけ動かす
  // （保存は呼び出し側の needsSave → 保存ロックが外れた後の saveUserData）。
  const migratedMarks = window.tagRegistry?.migrateMarkStatus?.(window.videos) || 0;
  if (migratedMarks > 0) console.log(`[migration] マーク・習得をタグへ: ${migratedMarks}本`);
  return migratedAddedAt > 0 || migratedMarks > 0;
}

export async function loadUserData(uid) {
  if (_videosUnsubscribe) { _videosUnsubscribe(); _videosUnsubscribe = null; }
  if (window.__pmark && !window.__perf?.data_first) window.__pmark('data_first');

  let loaded = false;
  let needsSave = false;
  let storageKnown = false;  // Storageの状態を確実に把握できた（中身を最後まで読めた or 不在を確認）
  let storageAbsent = false; // ファイルが「存在しない」と確認できた（＝上書きする相手がいない）
  _videosSource = 'none';
  // 1. Firebase Storage を優先
  try {
    const url = await storage.ref(`users/${uid}/videos.json`).getDownloadURL();
    window.__pmark?.('v_url');   // 起動の待ち時間の内訳（?perf=1 で表示。v52.928）
    // ブラウザ/CDNキャッシュを避けて常に最新を取得（保存直後の別端末反映のため）
    const resp = await fetch(url, { cache: 'no-store' });
    window.__pmark?.('v_head');
    if (resp.ok) {
      // 本文を最後まで読み切ってから「把握できた」とする。
      // ここを resp.ok の時点で true にしていたため、通信が途中で切れて JSON が壊れると
      // 「動画0本の状態で保存ロックだけ解除」になっていた。
      const rawText = await resp.text();
      const json = JSON.parse(rawText);
      window.__pmark?.('v_body');
      if (window.__perf) { window.__perf.v_kb = Math.round((+resp.headers.get('content-length') || 0) / 1024); window.__perf.v_n = json.videos?.length || 0; }
      // ?perf=1 のときだけ: ファイルのどの項目が重いかを数える（読むだけ。何も書き換えない）
      if (window.__perfRender && Array.isArray(json.videos)) {
        try {
          const by = {};
          json.videos.forEach(v => { for (const k in v) by[k] = (by[k] || 0) + JSON.stringify(v[k] ?? null).length; });
          window.__perf.v_fields = Object.entries(by).sort((x, y) => y[1] - x[1]).slice(0, 8)
            .map(([k, n]) => [k, Math.round(n / 1024)]);
        } catch (e) {}
      }
      storageKnown = true;
      const cached = _vcTakeOver();   // 控えを出していたか
      if (json.videos?.length) {
        if (cached && cached.at && json.updatedAt && cached.at === json.updatedAt) {
          // 控えと同じ版 → 画面の中身はクラウドを読んだのと同じ。控えを出している間の変更も残す
          needsSave = cached.needsSave || cached.dirty;
          console.log('[videoCache] クラウドは控えと同じ版:', json.updatedAt, cached.dirty ? '（待たせていた変更を保存します）' : '');
        } else {
          // 違う版（または控えなし）→ クラウドで丸ごと入れ替える。控えに足し合わせない
          if (cached) {
            window.videos = [];
            console.log('[videoCache] クラウドが新しい版のため入れ替え:', cached.at, '→', json.updatedAt);
            if (cached.dirty) showToast('⚠️ 読み込み中に行った変更は、ほかの端末の更新を優先したため反映されませんでした', 7000);
          }
          needsSave = await _applyVideosData(json.videos);
        }
        window.__pmark?.('v_apply');
        _videosLoadedAt = json.updatedAt || '';
        _videosSource = 'storage';
        loaded = true;
        if (!needsSave) _vcWrite(uid, rawText, json.updatedAt);   // 読んだものをそのまま控える（保存するなら保存の後で控える）
      } else {
        if (cached) window.videos = [];   // 控えは出さない（今までどおり空として扱う）
        storageAbsent = true; // ファイルはあるが中身が空 = 新規/空ユーザーと同じ扱い
        _videosSource = 'storage';
      }
    }
  } catch (e) {
    const cached = _vcTakeOver();
    if (e.code === 'storage/object-not-found') {
      if (cached) window.videos = [];   // ファイルが無いのに控えを出したままにしない
      storageKnown = true; storageAbsent = true; // ファイル不在を確認 = 新規/空ユーザー（状態は確定）
    } else {
      // 読めなかった。控えは出したまま（見るだけ）。保存はロックのまま（下の警告どおり）
      console.warn('[loadUserData] Storage:', e.message); // 実際の読込失敗 → 状態未確定
    }
  }

  // 2. Firestore にフォールバック（旧データの自動移行）
  //
  // ⚠️ ここは「Storageにファイルが無いと確認できたとき」だけに限る。
  //    data/videos は Storage 移行前の古いスナップショットで、移行後は誰も書いていない。
  //    以前は Storage の読み込みが通信エラーで失敗しただけでもここへ落ちて、その古い
  //    スナップショットを読み → needsSave で即 Storage に書き戻していた。つまり一度の
  //    通信失敗で、移行後に追加した動画（アーカイブ済みも含む）が丸ごと消える経路だった。
  if (!loaded && storageAbsent) {
    try {
      const snap = await db.collection('users').doc(uid).collection('data').doc('videos').get();
      const data = snap.data();
      if (snap.exists && data?.videos?.length) {
        needsSave = await _applyVideosData(data.videos);
        _videosLoadedAt = data.updatedAt || '';
        _videosSource = 'firestore-legacy';
        loaded = true;
        needsSave = true;
        console.log('[migration] Firestore → Storage移行を開始');
      }
    } catch (e) {
      console.error('[loadUserData] Firestore:', e);
    }
  } else if (!loaded && !storageAbsent) {
    console.warn('[loadUserData] Storageを読めませんでした。古いFirestoreデータでの上書きを避けるため、何も読み込みません');
    showToast('⚠️ データを読み込めませんでした。通信を確認してページを更新してください（保存は止めています）', 8000);
  }

  // 保存ロック解除の判定: クラウド状態を確実に把握できたときだけ保存を許可する。
  //   - 非空データを読み込めた → 当然OK
  //   - Storageを読めた/不在を確認できた（新規・空ユーザー） → OK（_videosLoadedAtは空のまま）
  //   - それ以外（ネットワーク/権限エラーで未確定） → ロックのまま（空上書き防止）
  if (loaded || storageKnown) _videosReady = true;

  // ── 本数の記録（この端末の localStorage のみ・表示専用）──
  // クラウドの状態を確定できたときだけ記録する。前回より大きく減っていたら警告を出す。
  // ここでは何も書き換えない・消さない。気づかないうちに減っていた、を無くすための観測。
  if (loaded || storageKnown) {
    try {
      _videosCloudCount = (window.videos || []).length;
      _deleteIntent = 0;
      const drop = window.wkLogVideoCount?.(_videosCloudCount, '読込');
      if (drop) {
        console.warn('[loadUserData] 前回より本数が減っています:', drop.prev, '→', drop.now);
        window.wkVideoCountWarn?.(drop);
      }
    } catch (e) {}
  }

  if (!loaded) return;

  if (needsSave) await saveUserData();

  if (window.AF) window.AF();
  showToast('✅ データを読み込みました');
  if (!_durFetchDone) {
    _durFetchDone = true;
    window.fetchMissingGdDurations?.();
    window.fetchMissingVimeoDurations?.();
  }
}

export async function saveUserData() {
  if (!currentUser) {
    console.warn('[saveUserData] currentUser is null — save skipped. Videos in memory:', (window.videos||[]).length);
    showToast('⚠️ 未ログイン: データを保存できませんでした', 4000);
    return false;
  }
  // クラウドの動画状態を読めていない（読込失敗等）ときは保存しない。
  // メモリが空のままクラウドの非空データを上書きする事故を防ぐ。
  if (!_videosReady && _vcShown) {
    // 控えを出している間（クラウドがまだ届いていない）。届いて同じ版なら、その時に保存する
    if (!_vcDirty) showToast('⏳ 読み込みが終わったら保存します', 2500);
    _vcDirty = true;
    return false;
  }
  if (!_videosReady) {
    console.warn('[saveUserData] not ready (load incomplete) — save skipped to avoid overwriting cloud data');
    showToast('⚠️ データ読込が未完了のため保存を見送りました。ページを更新してください', 5000);
    return false;
  }
  try {
    const uid = currentUser.uid;
    const ref = storage.ref(`users/${uid}/videos.json`);

    // ── 上書きしてよいかの確認 ──
    // 原則: 「いま自分が読んだファイル」以外は絶対に上書きしない。
    //   (a) サーバーの状態を確認できない（getMetadata が not-found 以外で失敗）→ 保存しない
    //   (b) ファイルはあるのに、手元のデータが Storage 由来でない → 保存しない
    //       （通信失敗時に古い Firestore スナップショットで潰す事故がこれ）
    //   (c) サーバーのタイムスタンプが自分のロード時より新しい → 保存しない（他端末の更新）
    let serverExists = false;
    try {
      const meta = await ref.getMetadata();
      serverExists = true;
      const serverUpdatedAt = meta.customMetadata?.updatedAt || '';
      if (_videosSource !== 'storage') {
        console.warn('[saveUserData] 手元のデータがStorage由来でないため保存を中止:', _videosSource);
        showToast('🛑 読み込めていないデータを上書きしそうになったため保存を止めました。ページを更新してください', 8000);
        return false;
      }
      if (serverUpdatedAt && _videosLoadedAt && serverUpdatedAt > _videosLoadedAt) {
        console.warn('[saveUserData] 競合検出 — サーバー:', serverUpdatedAt, '自分がロードした時刻:', _videosLoadedAt);
        showToast('⚠️ 別の端末で更新されています。ページを更新してから再操作してください', 7000);
        return false;
      }
    } catch (metaErr) {
      if (metaErr.code === 'storage/object-not-found') {
        serverExists = false;   // ファイルが無い＝潰す相手がいないので新規作成してよい
      } else {
        // サーバーの状態が分からないまま書くと、古い内容で潰す可能性がある
        console.warn('[saveUserData] メタデータ取得失敗のため保存を中止:', metaErr.message);
        showToast('⚠️ サーバーの状態を確認できないため保存を見送りました。通信を確認してください', 7000);
        return false;
      }
    }

    const videos = (window.videos || []).filter(v => !v._srTemp);

    // ── 本数が大きく減る保存は、承知のうえかを確認してから書く ──
    // 申告済みの削除ぶん（+2本は編集中のゆらぎ）を超える減少だけを止める。
    // 中止した場合はクラウドのデータをそのまま残す（＝何も壊さない）。
    const _shrink = _videosCloudCount - videos.length;
    if (_videosCloudCount > 0 && _shrink > _deleteIntent + 2) {
      const ok = window.confirm(
        `⚠️ 動画が ${_videosCloudCount}本 → ${videos.length}本 に減っています（${_shrink}本 減）。\n\n` +
        `このまま保存すると、減った ${_shrink}本 は元に戻せません。\n` +
        `心当たりが無ければ「キャンセル」を押し、ページを更新してから確認してください。\n\n` +
        `それでも保存しますか？`
      );
      if (!ok) {
        console.warn('[saveUserData] 本数の減少により保存を中止:', _videosCloudCount, '→', videos.length);
        showToast('🛑 保存を中止しました（クラウドのデータはそのままです）', 6000);
        return false;
      }
    }

    const updatedAt = new Date().toISOString();
    _videosLoadedAt = updatedAt;
    const _text = JSON.stringify({ videos, updatedAt, savedBy: _sessionId });
    const blob = new Blob([_text], { type: 'application/json' });
    await ref.put(blob, {
      contentType: 'application/json',
      cacheControl: 'no-cache, max-age=0',
      customMetadata: { updatedAt }, // 競合チェック用タイムスタンプをメタデータにも保存
    });
    // 書き終えた内容＝いま手元の内容なので、この時点で「Storage由来」になる
    _videosSource = 'storage';
    _vcWrite(uid, _text, updatedAt);   // クラウドに書いたものと同じ文字列を控える
    _videosCloudCount = videos.length;
    _deleteIntent = 0;
    try { window.wkLogVideoCount?.(videos.length, '保存'); } catch (e) {}
    showToast('💾 保存', 1500);
    return true;
  } catch (e) {
    console.error('[saveUserData] save failed:', e);
    showToast('⚠️ 保存に失敗しました: ' + e.message, 5000);
    return false;
  }
}

// ═══ 動画データの出どころを調べる（読むだけ・何も書かない）═══════════════════
// 「2500本あったのに1897本になった」ような事故の原因を、推測ではなく事実で確かめる。
//   - いま Storage にある videos.json … 本数・保存時刻・保存した端末
//   - 移行前の古い Firestore data/videos … 本数・その中身が今の一覧と一致するか
//   - 手元のデータの addedAt … どの日付で追加が途切れているか
// 古いスナップショットで上書きされていたなら、「Firestoreの中身＝いまのStorageの中身」
// になり、addedAt もその日付でぴたりと途切れる。
window.wkDataForensics = async function () {
  const out = { now: {}, storage: {}, firestore: {}, verdict: '' };
  const mem = (window.videos || []);
  out.now.count = mem.length;
  const dates = mem.map(v => String(v?.addedAt || '')).filter(Boolean).sort();
  out.now.addedAtMax = dates[dates.length - 1] || '';
  out.now.addedAtMin = dates[0] || '';
  const byMonth = {};
  for (const d of dates) { const m = d.slice(0, 7); byMonth[m] = (byMonth[m] || 0) + 1; }
  out.now.byMonth = Object.entries(byMonth).sort().slice(-8);
  out.now.source  = _videosSource;

  if (!currentUser) { out.verdict = '未ログイン'; return out; }
  const uid = currentUser.uid;

  try {
    const ref  = storage.ref(`users/${uid}/videos.json`);
    const meta = await ref.getMetadata();
    out.storage.size      = meta.size;
    out.storage.updated   = meta.customMetadata?.updatedAt || meta.updated || '';
    const resp = await fetch(await ref.getDownloadURL(), { cache: 'no-store' });
    const json = await resp.json();
    out.storage.count   = (json.videos || []).length;
    out.storage.savedBy = json.savedBy || '';
    out.storage.ids     = new Set((json.videos || []).map(v => v && v.id));
  } catch (e) { out.storage.error = e?.code || e?.message || String(e); }

  try {
    const snap = await db.collection('users').doc(uid).collection('data').doc('videos').get();
    const d = snap.exists ? (snap.data() || {}) : null;
    if (!d) out.firestore.exists = false;
    else {
      out.firestore.exists  = true;
      out.firestore.count   = (d.videos || []).length;
      out.firestore.updated = d.updatedAt || '(なし)';
      const fsIds = new Set((d.videos || []).map(v => v && v.id));
      out.firestore.ids = fsIds;
      if (out.storage.ids) {
        let both = 0;
        for (const id of fsIds) if (out.storage.ids.has(id)) both++;
        out.firestore.sameAsStorage = (fsIds.size === out.storage.ids.size && both === fsIds.size);
        out.firestore.overlap = both;
      }
    }
  } catch (e) { out.firestore.error = e?.code || e?.message || String(e); }

  if (out.firestore.sameAsStorage) {
    out.verdict = '確定: いまStorageにあるデータは、移行前の古いFirestoreスナップショットと同一。'
                + '通信失敗時のフォールバックが古い内容で上書きした事故。';
  } else if (out.firestore.exists && out.firestore.count > out.storage.count) {
    out.verdict = `古いFirestore側の方が ${out.firestore.count - out.storage.count}本 多い。`
                + 'そちらから拾える動画がある。';
  } else if (out.storage.error) {
    out.verdict = 'Storageを読めなかった（' + out.storage.error + '）。通信を確認して再実行。';
  } else {
    out.verdict = 'Storageと古いFirestoreの中身は別物。上書き以外の原因を追う必要がある。';
  }
  // Set はログに出ないので数だけ残す
  out.storage.ids = out.storage.ids ? out.storage.ids.size : 0;
  out.firestore.ids = out.firestore.ids ? out.firestore.ids.size : 0;
  console.log('[wkDataForensics]', JSON.stringify(out, null, 2));
  return out;
};

// ── 移行前の古い Firestore スナップショットから、いま無い動画だけを戻す ──
// 足すだけ。今ある動画には一切触れない（同じIDがあればそちらを優先して何もしない）。
// 古い方にしか残っていない動画は、メモ・タグ・ブックマークごと戻る。
window.wkRestoreFromLegacyFirestore = async function () {
  if (!currentUser) { showToast('⚠️ ログインしてから実行してください', 5000); return { added: 0 }; }
  const snap = await db.collection('users').doc(currentUser.uid).collection('data').doc('videos').get();
  const old  = snap.exists ? (snap.data()?.videos || []) : [];
  if (!old.length) { showToast('古いデータは見つかりませんでした', 5000); return { added: 0 }; }
  const have = new Set((window.videos || []).map(v => v && v.id));
  const miss = old.filter(v => v && v.id && !have.has(v.id));
  if (!miss.length) { showToast(`古いデータ（${old.length}本）に、いま無い動画はありませんでした`, 6000); return { added: 0 }; }
  if (!window.confirm(`古いデータにしか無い動画 ${miss.length}本 を一覧に戻します。\n\n今ある動画には触れません（足すだけ）。\nメモ・タグ・ブックマークもそのまま戻ります。\n\n実行しますか？`)) return { added: 0 };
  window.videos = (window.videos || []).concat(miss);
  window.tagRegistry?.migrateMarkStatus?.(miss);   // 古いデータのマーク・習得もタグへ写す（足すだけ）
  window.AF?.();
  window.renderOrg?.();
  const ok = await saveUserData();
  showToast(ok ? `✅ ${miss.length}本を戻しました` : '⚠️ 保存に失敗しました。もう一度お試しください', 7000);
  return { added: miss.length, saved: ok };
};

// ═══ カスタムビュー: プレイリスト単位の別ドキュメント同期 ═══════════════════════
// 背景: 全カスタムプレイリストを settings ドキュメント1件の customViews 配列に .set() で
//   丸ごと保存していたため、(1) Firestore 1MiB 上限を超えると保存が全拒否され以降同期停止、
//   (2) 複数端末が同時に配列全体を上書きすると片方の追加が消える（last-write-wins のクロバー）。
//   → プレイリストごとに data/cv_<id> ドキュメントへ分離し、変更されたものだけ書く。
//   本実装は「追加のみ・非破壊」: 旧 customViews 配列と saveUserSettings はそのまま残すので、
//   新経路が失敗（バグ/ルール拒否）しても従来動作にフォールバックし、既存データを壊さない。
const CV_DOC_PREFIX = 'cv_';
const CV_INDEX_DOC  = 'cv_index';
let _cvLastSynced = {};   // id -> 直近クラウドと一致した内容のJSON署名。差分のあるビューだけ書く基準。
// この端末がクラウドで一度でも見た（読んだ・書いた）リストの id。_cvLastSynced は読み直すたびに
// 作り直されるので「まだ送れていない」と「ほかの端末で消された」の区別には使えない（v52.951）。
// ここに無い id だけを「まだ送れていない」として残す。減らすのはこの端末で消したときだけ。
const _cvSeenInCloud = new Set();
let _cvMigrated   = false; // cv_index.migrated: 移行完了後は旧 customViews 配列を読まない（削除の復活防止）

// リストの同期の見える化（v52.954）。?perf=1 のパネルに、送った・受け取った・無視した（理由）を時刻つきで出す。
// 2台で開けば、どちらの何秒で止まっているかが見える。読むだけ・何も保存しない。
function _cvLog(msg) {
  const d = new Date(), z = n => String(n).padStart(2, '0');
  const log = (window.__cvSyncLog ||= []);
  log.push(`${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())} ${msg}`);
  if (log.length > 10) log.shift();
  window.__perfRender?.();
}

const _dataDoc    = (uid, name) => db.collection('users').doc(uid).collection('data').doc(name);
const _cvViewRef  = (uid, id)   => _dataDoc(uid, CV_DOC_PREFIX + id);
const _cvIndexRef = (uid)       => _dataDoc(uid, CV_INDEX_DOC);

// 変更されたビューだけを各ドキュメントへ保存（他プレイリストには触れない＝多端末クロバー防止）
window._cvSyncRemote = async function(force) {
  if (!currentUser) return;
  // 通常保存はロード完了(_settingsReady)まで待つ（空/部分上書き防止）。
  // 移行シードは _cvLoadAndMerge 直後＝クラウド状態を確定済みで呼ぶため force で通す。
  if (!_settingsReady && !force) { console.warn('[cvSync] settings未確定のためスキップ（空/部分上書き防止）'); _cvLog('送信→送らず（起動の読み込み中）'); return; }
  const uid = currentUser.uid;
  const views = window._cvViews || [];
  const ids = [];
  let wrote = 0, failed = 0;
  for (let i = 0; i < views.length; i++) {
    const v = views[i];
    if (!v || !v.id) continue;
    ids.push(v.id);
    const sig = JSON.stringify({ v, order: i });   // 内容＋並び順の署名
    if (_cvLastSynced[v.id] === sig) continue;      // 変化なし→書かない（他端末の更新を stale 上書きしない）
    try {
      const packed = _packNested(JSON.parse(JSON.stringify(v)));
      await _cvViewRef(uid, v.id).set({
        view: packed, order: i,
        updatedAt: new Date().toISOString(), savedBy: _sessionId
      });
      _cvLastSynced[v.id] = sig;
      _cvSeenInCloud.add(v.id);
      window._cvPendDel?.(v.id);   // 送れたので「まだ送れていない」の控えから外す（v53.159）
      wrote++;
    } catch (e) { failed++; console.error('[cvSync] 保存失敗', v.id, e); }
  }
  // idインデックスは arrayUnion のみ（union は多端末でも消えない）。削除は _cvDeleteRemote 側で arrayRemove。
  // 何か書いたときだけ更新（不変時の無駄な書き込みを避ける。arrayUnion は冪等なので全idを渡してよい）。
  if (wrote && ids.length) {
    try {
      await _cvIndexRef(uid).set({
        ids: firebase.firestore.FieldValue.arrayUnion(...ids),
        updatedAt: new Date().toISOString(),
        savedBy: _sessionId   // 自分の書き込みで自分のリスナーを発火させないための印
      }, { merge: true });
    } catch (e) { console.error('[cvSync] index更新失敗', e); }
  }
  if (wrote) console.log(`[cvSync] ${wrote}件のプレイリストを個別保存${failed ? ` / ${failed}件失敗` : ''}`);
  if (wrote || failed) _cvLog(`送信 ${wrote}件${failed ? ` / 失敗${failed}件` : ''}`);
  if (failed) showToast('⚠️ 一部プレイリストの保存に失敗しました', 5000);
};

// 明示削除時だけ該当ドキュメントを削除（配列差分による自動削除はしない＝誤消去防止）
window._cvDeleteRemote = async function(id) {
  if (!currentUser || !id) return;
  const uid = currentUser.uid;
  try {
    await _cvViewRef(uid, id).delete();
    await _cvIndexRef(uid).set({
      ids: firebase.firestore.FieldValue.arrayRemove(id), savedBy: _sessionId,
    }, { merge: true });
    delete _cvLastSynced[id];
    console.log('[cvDelete] 個別プレイリスト削除', id);
  } catch (e) { console.error('[cvDelete] 削除同期失敗', id, e); showToast('⚠️ プレイリスト削除の同期に失敗しました', 5000); }
};

// ── 他端末のカスタムビュー変更を拾う ────────────────────────────
// これまでカスタムビューは「ログイン/リロード時に1回読む」だけだった（ノートには
// onSnapshot があるのに、こちらには無かった）。だから別の端末で作ったリストは
// 相手が読み直すまで出てこない。索引ドキュメントを監視して、変わったら読み直す。
//
// この経路では絶対に書き込まない。読んでメモリを更新して描き直すだけ。
// localStorage にも Firestore にも触れない。理由: v52.541 で「空になった状態が
// 保存に流れて全端末から消える」事故を起こしている。読み取り専用なら、最悪でも
// 画面の表示が古いままになるだけで、データは減らない。
//
// 安全側の決まり:
//   1. 非空 → 空 の置き換えはしない（クラウドが一時的に空でも消さない）
//   2. まだ一度も同期していないローカルのビューは残す
//      （オフラインで作った直後に他端末の更新が来ても消さない）
//   3. 自分が書いた変更では発火させない（savedBy）
//   4. 例外が出たら何もしない（現状維持）
let _cvUnsubscribe = null;

function _cvWatch(uid) {
  if (_cvUnsubscribe) { _cvUnsubscribe(); _cvUnsubscribe = null; }
  window.__pmark?.('cv_watch');
  let first = true;
  _cvUnsubscribe = _cvIndexRef(uid).onSnapshot(async snap => {
    const tag = first ? '見張り開始' : '受信';
    first = false;
    try {
      if (currentUser?.uid !== uid) return;          // 別ユーザーに切り替わった
      if (!snap.exists) { _cvLog(`${tag}→目次が無い`); return; }
      if (!_settingsReady) { _cvLog(`${tag}→無視（起動の読み込み中）`); return; }   // 初回ロードが終わるまでは触らない
      if (snap.data()?.savedBy === _sessionId) { _cvLog(`${tag}（この端末の送信）`); return; } // 自分の書き込み
      if (snap.metadata?.hasPendingWrites) return;     // 自分のローカル書き込みの反映

      const before = window._cvViews || [];
      const { merged, idxExists, cloudIds } = await _cvLoadAndMerge(uid, null);
      if (!Array.isArray(merged)) return;
      if (!idxExists) { _cvLog(`${tag}→目次を読めず何もしない`); return; }   // 索引を読めなかった＝消されたか分からない。何もしない

      // 決まり2: 一度もクラウドに載ったことのないローカルのビューは残す（まだ送れていない）。
      // 一度載ったのにクラウドから消えたものは、ほかの端末で消されたので落とす。
      // 以前は _cvLastSynced を見ていたが、_cvLoadAndMerge が直前にそれを作り直すので、
      // ほかの端末で消したリストがいつも「まだ送れていない」扱いで残り、
      // この端末が次に保存したときクラウドへ書き戻して、消した端末でも復活していた（v52.951）。
      const ids = new Set(merged.map(v => v && v.id));
      // 落とすのは索引からも外れたもの（明示の削除だけが索引から外す）。索引にあるのに本体が
      // 一時的に読めなかったものは残す。
      const keep = before.filter(v => v && v.id && !ids.has(v.id) && !(_cvSeenInCloud.has(v.id) && !cloudIds.has(v.id)));
      const next = merged.concat(keep);

      // 決まり1: 非空 → 空 にはしない
      if (!next.length && before.length) {
        console.warn('[cvWatch] クラウドが空。ローカルを残す（消さない）');
        _cvLog(`${tag}→クラウドが空なので残す`);
        return;
      }
      if (JSON.stringify(next) === JSON.stringify(before)) { _cvLog(`${tag}→変化なし`); return; }   // 変化なし
      console.log(`[cvWatch] 他端末の変更を反映: ${before.length}件 → ${next.length}件`);
      _cvLog(`${tag}→反映 ${before.length}件→${next.length}件`);
      window._cvApplyLoadedViews?.(next);
      showToast('🔄 リストを他の端末の内容に更新しました', 3000);
    } catch (e) {
      console.error('[cvWatch] 反映に失敗（現状維持）', e);
      _cvLog(`${tag}→失敗: ${String(e?.message || e).slice(0, 60)}`);
    }
  }, e => { console.error('[cvWatch] onSnapshot:', e); _cvLog(`見張りエラー: ${e?.code || e?.message || e}`); });
}

// ── リストごとの絞り込みを端末をまたいで覚える（v52.959）────────────
// 文書 users/{uid}/data/cvFilters = { snaps: { [リストid|'master']: { snap, at } }, savedBy, updatedAt }。
// リストの本体（cv_* 文書・settings.customViews）とは別の文書。中身の判断は custom-view.js（_cvFiltRecord / _cvFiltApplyRemote）。
// 【安全側の決まり】
//   ・クラウドを読み終えるまで書かない（_cvFiltReady）。読めなかったら書かない
//   ・書くのは変えたリストの分だけ（update で snaps.{key} の1つだけを置き換える。ほかのリストの分には触らない）
//   ・自分が書いた変更の知らせは受け取らない（savedBy）
//   ・リストを消しても、その分は消さない（小さな記録が残るだけ。消す操作を増やさない）
let _cvFiltReady = false, _cvFiltUid = null, _cvFiltUnsub = null;
const _cvFiltRef = uid => _dataDoc(uid, 'cvFilters');
const _CVF_KEY_OK = k => typeof k === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(k);
async function _cvFiltWrite(uid, key, entry) {
  if (!_CVF_KEY_OK(key) || !entry || !entry.snap) return;
  const payload = JSON.parse(JSON.stringify({ snap: entry.snap, at: Number(entry.at) || Date.now() }));
  try {
    await _cvFiltRef(uid).update({ ['snaps.' + key]: payload, savedBy: _sessionId, updatedAt: new Date().toISOString() });
  } catch (e) {
    // 文書がまだ無いときだけ作る（作るときは、ほかのリストの分はまだ無い）
    if (e && (e.code === 'not-found' || /No document to update/i.test(String(e.message)))) {
      try { await _cvFiltRef(uid).set({ snaps: { [key]: payload }, savedBy: _sessionId, updatedAt: new Date().toISOString() }, { merge: true }); }
      catch (e2) { console.warn('[cvFilters] 保存に失敗', e2); }
    } else console.warn('[cvFilters] 保存に失敗', e);
  }
}
window._cvFiltPush = function(key, entry) {
  if (!_cvFiltReady || !currentUser || currentUser.uid !== _cvFiltUid) return;   // 読み終えるまでは書かない（読んだ後に送る）
  _cvFiltWrite(currentUser.uid, key, entry);
};
async function _cvFiltStart(uid) {
  _cvFiltReady = false; _cvFiltUid = uid;
  if (_cvFiltUnsub) { _cvFiltUnsub(); _cvFiltUnsub = null; }
  let cloud = {};
  try {
    const snap = await _cvFiltRef(uid).get();
    if (currentUser?.uid !== uid) return;
    cloud = (snap.exists && snap.data()?.snaps && typeof snap.data().snaps === 'object') ? snap.data().snaps : {};
  } catch (e) { console.warn('[cvFilters] 読み込みに失敗（この端末の分だけ使う・クラウドへは書かない）', e); return; }
  window._cvFiltApplyRemote?.(cloud);
  _cvFiltReady = true;
  // この端末にだけある分・この端末の方が新しい分を送る（クラウドを読んだ後なので、古い分で上書きしない）
  const local = window._cvFiltLocalEntries?.() || {};
  Object.keys(local).forEach(k => {
    const c = cloud[k];
    if (!c || !(Number(c.at) >= Number(local[k].at))) _cvFiltWrite(uid, k, local[k]);
  });
  // ほかの端末の変更を受け取る（読むだけ）
  _cvFiltUnsub = _cvFiltRef(uid).onSnapshot(s => {
    try {
      if (currentUser?.uid !== uid || !s.exists) return;
      if (s.metadata?.hasPendingWrites) return;
      const d = s.data() || {};
      if (d.savedBy === _sessionId) return;
      window._cvFiltApplyRemote?.(d.snaps || {});
    } catch (e) { console.warn('[cvFilters] 受け取りに失敗（現状維持）', e); }
  }, e => console.warn('[cvFilters] onSnapshot:', e));
}

// ── 動画パネルのショートカット（v53.118・オーナー決定 mock-vp-drawer.html「端末ごとではなくアカウント全体で」）──
// 文書 users/{uid}/data/vpPrefs = { shortcuts: { list: [項目のキー…最大4], at }, savedBy, updatedAt }。
// 動画・設定・リストの文書とは別。中身の判断（新しい方を採る・形が正しいか）は js/vp-drawer.js（wkVpSc）。
// 【安全側の決まり】cvFilters・drills と同じ
//   ・クラウドを読み終えるまで書かない（_vpPrefReady）。読めなかったら書かない
//   ・書くのは shortcuts の1つの欄だけ（update）。文書のほかの欄には触らない
//   ・書くのはユーザーが選び直したときだけ（既定＝何も無い、を書きに行かない）
//   ・自分が書いた変更の知らせは受け取らない（savedBy）
let _vpPrefReady = false, _vpPrefUid = null, _vpPrefUnsub = null;
const _vpPrefRef = uid => _dataDoc(uid, 'vpPrefs');
async function _vpPrefWrite(uid, entry) {
  if (!entry || !Array.isArray(entry.list) || !(Number(entry.at) > 0)) return;
  const payload = { list: entry.list.slice(0, 4).map(String), at: Number(entry.at) };
  const meta = { savedBy: _sessionId, updatedAt: new Date().toISOString() };
  try {
    await _vpPrefRef(uid).update({ shortcuts: payload, ...meta });
  } catch (e) {
    if (e && (e.code === 'not-found' || /No document to update/i.test(String(e.message)))) {
      try { await _vpPrefRef(uid).set({ shortcuts: payload, ...meta }, { merge: true }); }
      catch (e2) { console.warn('[vpPrefs] 保存に失敗', e2); }
    } else console.warn('[vpPrefs] 保存に失敗', e);
  }
}
window._vpPrefPush = function(entry) {
  if (!_vpPrefReady || !currentUser || currentUser.uid !== _vpPrefUid) return;   // 読み終えるまでは書かない（読んだ後に送る）
  _vpPrefWrite(currentUser.uid, entry);
};
async function _vpPrefStart(uid) {
  _vpPrefReady = false; _vpPrefUid = uid;
  if (_vpPrefUnsub) { _vpPrefUnsub(); _vpPrefUnsub = null; }
  let cloud = null;
  try {
    const snap = await _vpPrefRef(uid).get();
    if (currentUser?.uid !== uid) return;
    const d = snap.exists ? (snap.data() || {}) : {};
    cloud = (d.shortcuts && typeof d.shortcuts === 'object') ? d.shortcuts : null;
  } catch (e) { console.warn('[vpPrefs] 読み込みに失敗（この端末の分だけ使う・クラウドへは書かない）', e); return; }
  // 手元と比べて新しい方を採る。手元の方が新しければ（ログアウト中に選んだ等・同じアカウントの分だけ）送る
  const push = window.wkVpSc?.applyRemote(cloud, uid, true);
  _vpPrefReady = true;
  if (push) _vpPrefWrite(uid, push);
  _vpPrefUnsub = _vpPrefRef(uid).onSnapshot(s => {
    try {
      if (currentUser?.uid !== uid || !s.exists) return;
      if (s.metadata?.hasPendingWrites) return;
      const d = s.data() || {};
      if (d.savedBy === _sessionId) return;
      window.wkVpSc?.applyRemote(d.shortcuts || null, uid, false);
    } catch (e) { console.warn('[vpPrefs] 受け取りに失敗（現状維持）', e); }
  }, e => console.warn('[vpPrefs] onSnapshot:', e));
}

// ── Dashboard（v53.328・試験版・オーナーだけ・js/dashboard.js）──
// 文書 users/{uid}/data/dashboard = { layout: {list, at}, conf: {freq, at}, sums: { <id>: {…, at} }, savedBy, updatedAt }。
// 動画・つぶやき・設定の文書とは別。中身の判断（新しい方を採る・形が正しいか）は js/dashboard.js（wkDash.applyRemote）。
// 【安全側の決まり】vpPrefs と同じ
//   ・クラウドを読み終えるまで書かない（_dashReady）。読めなかったら書かない
//   ・書くのは変えた1つの欄だけ（update の欄の道）。文書のほかの欄には触らない。消す書き方はしない
//   ・自分が書いた変更の知らせは受け取らない（savedBy）
let _dashReady = false, _dashUid = null, _dashUnsub = null;
// 同期の状態（画面に出すだけ・保存しない）。v53.330: ほかの端末に出ないとき、どこで止まっているかを画面で見るため
const _dashSync = { read: '', readErr: '', sent: 0, sentAt: 0, wErr: '', wErrAt: 0, recvAt: 0 };
window._dashSyncState = () => ({ ..._dashSync, ready: _dashReady });
const _dashSyncTell = () => { try { window.wkDash?.syncChanged?.(); } catch (e) {} };
const _dashRef = uid => _dataDoc(uid, 'dashboard');
async function _dashWrite(uid, path, val) {
  if (!Array.isArray(path) || !path.length || val == null) return;
  const meta = { savedBy: _sessionId, updatedAt: new Date().toISOString() };
  try {
    await _dashRef(uid).update(new firebase.firestore.FieldPath(...path), val, 'savedBy', meta.savedBy, 'updatedAt', meta.updatedAt);
    _dashSync.sent++; _dashSync.sentAt = Date.now(); _dashSync.wErr = '';
  } catch (e) {
    if (e && (e.code === 'not-found' || /No document to update/i.test(String(e.message)))) {
      const o = {}; let c = o;
      path.forEach((k, i) => { c[k] = i === path.length - 1 ? val : {}; c = c[k]; });
      try { await _dashRef(uid).set({ ...o, ...meta }, { merge: true }); _dashSync.sent++; _dashSync.sentAt = Date.now(); _dashSync.wErr = ''; }
      catch (e2) { console.warn('[dashboard] 保存に失敗', e2); _dashSync.wErr = (e2 && (e2.code || e2.message)) || 'error'; _dashSync.wErrAt = Date.now(); }
    } else { console.warn('[dashboard] 保存に失敗', e); _dashSync.wErr = (e && (e.code || e.message)) || 'error'; _dashSync.wErrAt = Date.now(); }
  }
  _dashSyncTell();
}
window._dashPush = function(path, val) {
  if (!_dashReady || !currentUser || currentUser.uid !== _dashUid) return false;   // 読み終えるまでは書かない（読んだ後に送る）
  _dashWrite(currentUser.uid, path, val);
  return true;
};
window._dashCloudReady = () => !!(_dashReady && currentUser && currentUser.uid === _dashUid);
async function _dashStart(uid) {
  _dashReady = false; _dashUid = uid;
  if (_dashUnsub) { _dashUnsub(); _dashUnsub = null; }
  let d = null;
  try {
    const snap = await _dashRef(uid).get();
    if (currentUser?.uid !== uid) return;
    d = snap.exists ? (snap.data() || {}) : {};
  } catch (e) { console.warn('[dashboard] 読み込みに失敗（この端末の分だけ使う・クラウドへは書かない）', e);
    _dashSync.read = 'fail'; _dashSync.readErr = (e && (e.code || e.message)) || 'error'; _dashSyncTell(); return; }
  _dashSync.read = 'ok'; _dashSync.readErr = ''; _dashSyncTell();
  // 手元と比べて新しい方を採る。手元の方が新しい欄（同じアカウントの分だけ）は送る
  const push = window.wkDash?.applyRemote(d, uid, true) || [];
  _dashReady = true;
  for (const [path, val] of push) _dashWrite(uid, path, val);
  _dashUnsub = _dashRef(uid).onSnapshot(s => {
    try {
      if (currentUser?.uid !== uid || !s.exists) return;
      if (s.metadata?.hasPendingWrites) return;
      const x = s.data() || {};
      if (x.savedBy === _sessionId) return;
      window.wkDash?.applyRemote(x, uid, false);
      _dashSync.recvAt = Date.now(); _dashSyncTell();
    } catch (e) { console.warn('[dashboard] 受け取りに失敗（現状維持）', e); }
  }, e => { console.warn('[dashboard] onSnapshot:', e); _dashSync.read = 'fail'; _dashSync.readErr = 'onSnapshot: ' + ((e && (e.code || e.message)) || 'error'); _dashSyncTell(); });
}

// ── 見た日の記録（v53.328・試験版・オーナーだけ）──
// 文書 users/{uid}/data/playLog = { days: { 'YYYY-MM-DD': { <動画id>: 開いた回数 } } }。
// 動画を開くたびに、その日のその動画の数を1つ足すだけ（increment＝端末どうしで上書きしない・消さない）。
// 前は日ごとの記録が無かった（動画ごとの累計 playCount と最後に開いた日時 lastPlayed だけ）。過去の分は作れない。
const _playLogRef = uid => _dataDoc(uid, 'playLog');
const _dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
window._playLogAdd = async function(vid) {
  if (!currentUser || !vid || !window.wkIsOwner?.()) return;
  const uid = currentUser.uid, day = _dayKey(), inc = firebase.firestore.FieldValue.increment(1);
  window.wkDash?.playLocal?.(day, vid);
  try { await _playLogRef(uid).update(new firebase.firestore.FieldPath('days', day, String(vid)), inc); }
  catch (e) {
    if (e && (e.code === 'not-found' || /No document to update/i.test(String(e.message)))) {
      try { await _playLogRef(uid).set({ days: { [day]: { [String(vid)]: inc } } }, { merge: true }); }
      catch (e2) { console.warn('[playLog] 記録に失敗', e2); }
    } else console.warn('[playLog] 記録に失敗', e);
  }
};
window._playLogLoad = async function() {
  if (!currentUser) return null;
  try { const s = await _playLogRef(currentUser.uid).get(); return s.exists ? ((s.data() || {}).days || {}) : {}; }
  catch (e) { console.warn('[playLog] 読み込みに失敗', e); return null; }
};

// ── つぶやきの種類の一覧（v53.196・オーナー決定「課題・よかったこと・コツ・発見・やること」・足せる・複数選べる）──
// 文書 users/{uid}/data/murmurKinds = { kinds: { list: [{id, name, del?}], at }, savedBy, updatedAt }。
// data/murmurs とは別の文書にする（murmurs は丸ごと .set なので、前の版のアプリが書くと知らない欄が消える）。
// 中身の判断（新しい方を採る・形が正しいか）は js/murmurs.js（_murmursKindsApplyRemote）。
// 【安全側の決まり】vpPrefs と同じ: 読み終えるまで書かない・kinds の1欄だけ・既定を書きに行かない・自分の書き込みは受け取らない
let _mkReady = false, _mkUid = null, _mkUnsub = null;
const _mkRef = uid => _dataDoc(uid, 'murmurKinds');
async function _mkWrite(uid, entry) {
  if (!entry || !Array.isArray(entry.list) || !(Number(entry.at) > 0)) return;
  const payload = { list: JSON.parse(JSON.stringify(entry.list)), at: Number(entry.at) };
  const meta = { savedBy: _sessionId, updatedAt: new Date().toISOString() };
  try {
    await _mkRef(uid).update({ kinds: payload, ...meta });
  } catch (e) {
    if (e && (e.code === 'not-found' || /No document to update/i.test(String(e.message)))) {
      try { await _mkRef(uid).set({ kinds: payload, ...meta }, { merge: true }); }
      catch (e2) { console.warn('[murmurKinds] 保存に失敗', e2); }
    } else console.warn('[murmurKinds] 保存に失敗', e);
  }
}
window._murmurKindsPush = function(entry) {
  if (!_mkReady || !currentUser || currentUser.uid !== _mkUid) return;   // 読み終えるまでは書かない（読んだ後に送る）
  _mkWrite(currentUser.uid, entry);
};
async function _mkStart(uid) {
  _mkReady = false; _mkUid = uid;
  if (_mkUnsub) { _mkUnsub(); _mkUnsub = null; }
  let cloud = null;
  try {
    const snap = await _mkRef(uid).get();
    if (currentUser?.uid !== uid) return;
    const d = snap.exists ? (snap.data() || {}) : {};
    cloud = (d.kinds && typeof d.kinds === 'object') ? d.kinds : null;
  } catch (e) { console.warn('[murmurKinds] 読み込みに失敗（この端末の分だけ使う・クラウドへは書かない）', e); return; }
  const push = window._murmursKindsApplyRemote?.(cloud, uid, true);
  _mkReady = true;
  if (push) _mkWrite(uid, push);
  _mkUnsub = _mkRef(uid).onSnapshot(s => {
    try {
      if (currentUser?.uid !== uid || !s.exists) return;
      if (s.metadata?.hasPendingWrites) return;
      const d = s.data() || {};
      if (d.savedBy === _sessionId) return;
      window._murmursKindsApplyRemote?.(d.kinds || null, uid, false);
    } catch (e) { console.warn('[murmurKinds] 受け取りに失敗（現状維持）', e); }
  }, e => console.warn('[murmurKinds] onSnapshot:', e));
}

// ── ドリル（v52.989・オーナー決定 mock-drill.html）──────────────
// 文書 users/{uid}/data/drills = { items: { [ドリルid]: {...} }, menus: { [メニューid]: {...} }, savedBy, updatedAt }。
// 動画（videos.json）・設定・リストの文書とは別。中身の判断（どちらが新しいか・形が正しいか）は js/drills.js。
// 【安全側の決まり】cvFilters と同じ
//   ・クラウドを読み終えるまで書かない（_drillReady）。読めなかったら書かない
//   ・書くのは変えた1つだけ（update で items.{id} / menus.{id} の1つを置き換える）。ほかのドリルには触らない
//   ・消すときも欄は消さない（{id, del:true, at} を書く＝ほかの端末に「消した」が届き、古い端末から復活しない）
//   ・自分が書いた変更の知らせは受け取らない（savedBy）
let _drillReady = false, _drillUid = null, _drillUnsub = null;
const _drillRef = uid => _dataDoc(uid, 'drills');
const _DRILL_KEY_OK = k => typeof k === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(k);
async function _drillWrite(uid, kind, id, entry) {
  if (!['items', 'menus', 'conf', 'hstars'].includes(kind) || !_DRILL_KEY_OK(id) || !entry || entry.id !== id) return;
  const payload = JSON.parse(JSON.stringify(entry));
  const meta = { savedBy: _sessionId, updatedAt: new Date().toISOString() };
  try {
    await _drillRef(uid).update({ [kind + '.' + id]: payload, ...meta });
  } catch (e) {
    if (e && (e.code === 'not-found' || /No document to update/i.test(String(e.message)))) {
      // 文書がまだ無いときだけ作る（merge なので、あっても他の欄は消さない）
      try { await _drillRef(uid).set({ [kind]: { [id]: payload }, ...meta }, { merge: true }); }
      catch (e2) { console.warn('[drills] 保存に失敗', e2); }
    } else console.warn('[drills] 保存に失敗', e);
  }
}
window._drillPush = function(kind, id, entry) {
  if (!_drillReady || !currentUser || currentUser.uid !== _drillUid) return;   // 読み終えるまでは書かない（読んだ後にまとめて送る）
  _drillWrite(currentUser.uid, kind, id, entry);
};
async function _drillStart(uid) {
  _drillReady = false; _drillUid = uid;
  if (_drillUnsub) { _drillUnsub(); _drillUnsub = null; }
  let cloud = {};
  try {
    const snap = await _drillRef(uid).get();
    if (currentUser?.uid !== uid) return;
    const d = snap.exists ? (snap.data() || {}) : {};
    cloud = { items: (d.items && typeof d.items === 'object') ? d.items : {}, menus: (d.menus && typeof d.menus === 'object') ? d.menus : {}, conf: (d.conf && typeof d.conf === 'object') ? d.conf : {}, hstars: (d.hstars && typeof d.hstars === 'object') ? d.hstars : {} };
  } catch (e) { console.warn('[drills] 読み込みに失敗（この端末の分だけ使う・クラウドへは書かない）', e); return; }
  // 手元の控えに足し合わせる（新しい方を採る）。手元にだけある分・手元の方が新しい分は、送る候補として返ってくる
  const toPush = window._drillApplyRemote?.(cloud, uid, true) || [];
  _drillReady = true;
  toPush.forEach(x => _drillWrite(uid, x.kind, x.id, x.entry));
  _drillUnsub = _drillRef(uid).onSnapshot(s => {
    try {
      if (currentUser?.uid !== uid || !s.exists) return;
      if (s.metadata?.hasPendingWrites) return;
      const d = s.data() || {};
      if (d.savedBy === _sessionId) return;
      window._drillApplyRemote?.({ items: d.items || {}, menus: d.menus || {}, conf: d.conf || {}, hstars: d.hstars || {} }, uid, false);
    } catch (e) { console.warn('[drills] 受け取りに失敗（現状維持）', e); }
  }, e => console.warn('[drills] onSnapshot:', e));
}

// ── グルーピング（v53.048・js/cv-groupings.js）──────────────
// 文書 users/{uid}/data/groupings = { items: { [id]: {...} }, savedBy, updatedAt }。リスト・動画・設定の文書とは別。
// 決まりはドリルと同じ: 読み終えるまで書かない／書くのは変えた1件だけ（update で items.{id}）／消すときも del の印を書く／自分の書き込みは受け取らない
let _grpReady = false, _grpUid = null, _grpUnsub = null;
const _grpRef = uid => _dataDoc(uid, 'groupings');
async function _grpWrite(uid, id, entry) {
  if (!_DRILL_KEY_OK(id) || !entry || entry.id !== id) return;
  const payload = JSON.parse(JSON.stringify(entry));
  const meta = { savedBy: _sessionId, updatedAt: new Date().toISOString() };
  try {
    await _grpRef(uid).update({ ['items.' + id]: payload, ...meta });
  } catch (e) {
    if (e && (e.code === 'not-found' || /No document to update/i.test(String(e.message)))) {
      try { await _grpRef(uid).set({ items: { [id]: payload }, ...meta }, { merge: true }); }
      catch (e2) { console.warn('[groupings] 保存に失敗', e2); }
    } else console.warn('[groupings] 保存に失敗', e);
  }
}
window._grpPush = function(id, entry) {
  if (!_grpReady || !currentUser || currentUser.uid !== _grpUid) return;
  _grpWrite(currentUser.uid, id, entry);
};
async function _grpStart(uid) {
  _grpReady = false; _grpUid = uid;
  if (_grpUnsub) { _grpUnsub(); _grpUnsub = null; }
  let cloud = {};
  try {
    const snap = await _grpRef(uid).get();
    if (currentUser?.uid !== uid) return;
    const d = snap.exists ? (snap.data() || {}) : {};
    cloud = { items: (d.items && typeof d.items === 'object') ? d.items : {} };
  } catch (e) { console.warn('[groupings] 読み込みに失敗（この端末の分だけ使う・クラウドへは書かない）', e); return; }
  const toPush = window._grpApplyRemote?.(cloud, uid, true) || [];
  _grpReady = true;
  toPush.forEach(x => _grpWrite(uid, x.id, x.entry));
  _grpUnsub = _grpRef(uid).onSnapshot(s => {
    try {
      if (currentUser?.uid !== uid || !s.exists) return;
      if (s.metadata?.hasPendingWrites) return;
      const d = s.data() || {};
      if (d.savedBy === _sessionId) return;
      window._grpApplyRemote?.({ items: d.items || {} }, uid, false);
    } catch (e) { console.warn('[groupings] 受け取りに失敗（現状維持）', e); }
  }, e => console.warn('[groupings] onSnapshot:', e));
}

// ── カスタムビューの同期状態を出す（読むだけ・何も書かない）──────
// 「端末間で同期されない」を推測で追わないための道具。
// この端末が持っているもの / クラウドにあるもの / 食い違いを並べて出す。
// コンソールで wkCvDiag() と打つ。
window.wkCvDiag = async function() {
  if (!currentUser) { console.log('ログインしていません'); return; }
  const uid = currentUser.uid;
  const local = window._cvViews || [];
  let lsCount = 0;
  try { lsCount = (JSON.parse(localStorage.getItem('wk_cv_views') || '[]') || []).length; } catch (e) {}

  let idx = null, legacy = [];
  try { const s = await _cvIndexRef(uid).get(); if (s.exists) idx = s.data(); } catch (e) { console.error('index読込失敗', e); }
  try {
    const s = await _dataDoc(uid, 'settings').get();
    if (s.exists && Array.isArray(s.data().customViews)) legacy = s.data().customViews;
  } catch (e) {}

  const ids = (idx && Array.isArray(idx.ids)) ? idx.ids.filter(Boolean) : [];
  const snaps = await Promise.all(ids.map(id => _cvViewRef(uid, id).get().catch(() => null)));
  const cloud = new Map();
  snaps.forEach((s, i) => {
    if (s && s.exists) { const v = _unpackNested(s.data().view); if (v && v.id) cloud.set(v.id, v); }
    else cloud.set(ids[i], null);   // 索引にあるのに本体が無い
  });

  const allIds = [...new Set([...local.map(v => v.id), ...ids, ...legacy.map(v => v && v.id)])].filter(Boolean);
  const rows = allIds.map(id => {
    const l = local.find(v => v.id === id);
    const c = cloud.has(id) ? cloud.get(id) : undefined;
    return {
      名前: (l || c || legacy.find(v => v && v.id === id) || {}).label || '(不明)',
      この端末: l ? '✓' : '—',
      クラウド: c === undefined ? '—' : (c === null ? '索引のみ(本体なし)' : '✓'),
      旧形式: legacy.some(v => v && v.id === id) ? '✓' : '—',
      未送信: l && _cvLastSynced[id] === undefined ? '⚠️ まだ送れていない' : '',
      id,
    };
  });
  console.log(`── カスタムビューの同期状態 ──
  この端末(メモリ)   ${local.length}件
  この端末(保存済み) ${lsCount}件
  クラウド(索引)     ${ids.length}件
  クラウド(本体)     ${[...cloud.values()].filter(Boolean).length}件
  クラウド(旧形式)   ${legacy.length}件
  移行済みフラグ     ${idx && idx.migrated ? 'true（旧形式は読まない）' : 'false'}
  保存ロック         ${_settingsReady ? '解除済み（保存できる）' : '⚠️ ロック中（保存がスキップされる）'}
  セッションID       ${_sessionId}`);
  console.table(rows);
  const notSent = rows.filter(r => r.未送信);
  if (notSent.length) console.warn(`⚠️ ${notSent.length}件がクラウドへ送れていません。この端末で何か1つリストを編集すると再送されます。`);
  return rows;
};

// 新形式(プレイリスト単位ドキュメント)＋旧形式(settings.customViews)を安全にマージして返す。
// 優先度: per-doc(最新) > legacy配列 > localStorage(クラウドが全空のときの自己修復のみ)。
async function _cvLoadAndMerge(uid, legacyArr) {
  const legacy = Array.isArray(legacyArr) ? legacyArr : [];
  let idx = null;
  try { const s = await _cvIndexRef(uid).get(); if (s.exists) idx = s.data(); } catch (e) { console.error('[cvLoad] index読込失敗', e); }
  _cvMigrated = !!(idx && idx.migrated);
  const cvIds = (idx && Array.isArray(idx.ids)) ? idx.ids.filter(x => x) : [];

  // per-doc を並列取得
  const perDoc = new Map();  // id -> {v, order}
  if (cvIds.length) {
    const snaps = await Promise.all(cvIds.map(id => _cvViewRef(uid, id).get().catch(() => null)));
    snaps.forEach(s => {
      if (s && s.exists) {
        const d = s.data();
        const v = _unpackNested(d.view);
        if (v && v.id) perDoc.set(v.id, { v, order: typeof d.order === 'number' ? d.order : 9999 });
      }
    });
  }

  // クラウドが完全に空のときだけ localStorage/メモリから自己修復（誤消去からの復旧。cf v52.541）
  const cloudEmpty = !perDoc.size && !legacy.length;
  let baseLocal = [];
  if (cloudEmpty) {
    baseLocal = window._cvViews || [];
    if (!baseLocal.length) { try { baseLocal = JSON.parse(localStorage.getItem('wk_cv_views') || '[]') || []; } catch (e) {} }
  }

  // マージ（優先度 低→高 で上書き）: local < legacy < perDoc。どの層のビューも失わない。
  const map = new Map();  // id -> {v, order}
  baseLocal.forEach((v, i) => { if (v && v.id) map.set(v.id, { v, order: i }); });
  if (!_cvMigrated) legacy.forEach((v, i) => { if (v && v.id) map.set(v.id, { v, order: i }); });
  perDoc.forEach((e, id) => map.set(id, e));
  perDoc.forEach((e, id) => _cvSeenInCloud.add(id));
  // この端末で作って、まだ一度も送れていないリスト（v53.159）。起動の読み込み中に作ったものは送られておらず、
  // ここで落とすと作った端末からも消えていた。控え（wk_cv_pending）にある id だけを手元から残す（下の needSeed で送る）。
  // 控えに載るのはこの端末で作ったものだけなので、ほかの端末で消したリストは生き返らない。
  try {
    const pend = window._cvPendingIds?.() || [];
    if (pend.length) {
      let local = window._cvViews || [];
      if (!local.length) { try { local = JSON.parse(localStorage.getItem('wk_cv_views') || '[]') || []; } catch (e) { local = []; } }
      let n = 0;
      pend.forEach(id => {
        if (map.has(id)) { if (perDoc.has(id)) window._cvPendDel?.(id); return; }   // もうクラウドにある
        const v = local.find(x => x && x.id === id);
        if (v) { map.set(id, { v, order: 100000 + (n++) }); _cvLog?.(`送れていないリストを残す「${v.label || id}」`); }
        else window._cvPendDel?.(id);   // 手元にも無い（この端末で消した）
      });
    }
  } catch (e) { console.error('[cvLoad] 送れていないリストの取り込み失敗', e); }

  const merged = [...map.values()].sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999)).map(e => e.v);

  // 差分基準を初期化: per-doc に既にあり並び順も一致するものは「同期済み」とし、
  // legacy/local 由来（per-doc に無い or 並び順ずれ）は未記録＝次の同期で per-doc へ書き込まれる。
  _cvLastSynced = {};
  merged.forEach((v, i) => {
    const p = perDoc.get(v.id);
    if (p && p.order === i) _cvLastSynced[v.id] = JSON.stringify({ v, order: i });
  });

  const needSeed = merged.some(v => !perDoc.has(v.id));
  return { merged, needSeed, hadLegacy: legacy.length > 0, idxExists: !!idx, cloudIds: new Set(cvIds) };
}

export async function saveUserSettings() {
  if (!currentUser) return;
  // クラウドの設定を読めていないうちは保存しない（空配列で全置換して消す事故を防ぐ）。
  if (!_settingsReady) {
    console.warn('[saveUserSettings] not ready (settings not loaded) — save skipped');
    return;
  }
  const payload = {
    tagSettings:       window.tagSettings       || [],
    aiSettings:        window.aiSettings        || {},
    // 「保存した検索条件」はカスタムビューに統合し廃止。payload から除外することで
    // 次回の settings 保存(.set)時に Firestore 側のフィールドごと削除される（v52.594）。
    filterPresets:     window.filterPresets     || [],
    orgColOrder:       window.orgColOrder       || [],
    orgColVisibility:  window.orgColVisibility  || {},
    filterColVis:      window.filterColVis      || {},
    // appearance はデバイスごと（localStorage管理）のため Firebase に保存しない
    tagGroups:         window.getTagGroups?.()  || [],
    // タグのテンプレート。まだ一度も編集していない端末は null を書く（見本しか
    // 持っていない端末が、他の端末で育てたテンプレートを消さないため）。
    // ログイン直後に loadUserSettings → applyRemoteTagTemplates でローカルへ
    // 取り込んでから保存が解禁される(_settingsReady)ので、ここが null になるのは
    // 「クラウドにも無い」ときだけ。
    tagTemplates:      window.getTagTemplatesRaw?.() || null,
    customViews:       window._cvViews         || [],
    // 共有列（マスター・複数リストで使う列）の定義。一度も共有列を作っていない端末は null
    // （＝何も持っていない端末がクラウドの共有列を空で上書きしない。読込側も null は無視）。
    cvShared:          window._cvSharedRaw?.()  || null,
    updatedAt: new Date().toISOString()
  };
  // ── 見える化: 設定ドキュメントのサイズを計測（Firestoreは1ドキュメント=1MiB上限）──
  // カスタムプレイリスト等が積み上がって上限を超えると .set() が失敗し、以降の同期が止まる。
  // 原因を実データで確定できるよう、サイズと上限接近を常にログし、超過見込みは警告する。
  const LIMIT = 1048576; // 1 MiB
  let sizeBytes = 0;
  try {
    sizeBytes = new Blob([JSON.stringify(payload)]).size;
    const cvBytes = new Blob([JSON.stringify(payload.customViews)]).size;
    const kb = (sizeBytes / 1024).toFixed(0);
    console.log(`[saveUserSettings] settings doc size: ${kb}KB (customViews ${(cvBytes/1024).toFixed(0)}KB, ${payload.customViews.length}件) / 上限1024KB`);
    if (sizeBytes >= LIMIT) {
      console.error(`[saveUserSettings] ⚠️ 1MiB上限超過 (${kb}KB)。この保存はFirestoreに拒否され、同期が止まります。`);
      showToast(`⚠️ プレイリスト設定が容量上限(1MB)を超えています(${kb}KB)。これ以上の変更は他デバイスに同期されません`, 8000);
    } else if (sizeBytes >= LIMIT * 0.85) {
      console.warn(`[saveUserSettings] 容量上限に接近 (${kb}KB / 1024KB)`);
      showToast(`⚠️ プレイリスト設定の容量が上限に接近しています(${kb}KB / 1024KB)`, 5000);
    }
  } catch (e) { console.warn('[saveUserSettings] size measure failed:', e); }
  try {
    await db.collection('users').doc(currentUser.uid).collection('data').doc('settings').set(payload);
  } catch (e) {
    console.error('saveUserSettings:', e, `(size ${(sizeBytes/1024).toFixed(0)}KB)`);
    // 動画本体の保存(saveUserData)と同様、失敗をユーザーに必ず知らせる（従来は無音で握りつぶしていた）
    showToast('⚠️ 設定/プレイリストの保存に失敗しました: ' + (e?.message || e), 6000);
  }
}

// ── カスタムビュー起動設定（小さな専用ドキュメント）──
// 起動時に表示するリスト(list)・記憶範囲(scope)・共有スコープ時の直近ビュー(lastView)を
// data/cvStartup に保存。数十バイトの軽量ドキュメントなので、共有スコープでビュー切替の
// たびに書いても安価（大きな settings ドキュメントは汚さない・肥大化させない）。
export async function saveCvStartup(cfg) {
  if (!currentUser) return;
  try {
    await db.collection('users').doc(currentUser.uid).collection('data').doc('cvStartup').set({
      list:     (cfg && cfg.list)  || 'last',
      scope:    (cfg && cfg.scope) || 'device',
      lastView: (cfg && typeof cfg.lastView === 'string') ? cfg.lastView : '',
      updatedAt: new Date().toISOString()
    });
  } catch (e) { console.warn('saveCvStartup:', e); }
}
window.saveCvStartup = saveCvStartup;

export async function loadCvStartup(uid) {
  try {
    const snap = await db.collection('users').doc(uid).collection('data').doc('cvStartup').get();
    if (snap.exists) window._applyCvStartup?.(snap.data());
  } catch (e) { console.warn('loadCvStartup:', e); }
}

// ═══ 完全に削除したカスタム列の印（v52.897）══════════════════════
// 印を settings doc（cvShared.deleted）にだけ置いていたら、消した列が戻ってきた。
// settings は、削除より前から開いたままの端末（別のタブ・アプリ・PC）も丸ごと .set で書くので、
// その端末が何か保存した瞬間に、印の無い古い中身でクラウドが上書きされる（同じ端末の別タブなら
// localStorage の印も上書きされる）。印は別の doc に arrayUnion で足すだけにする
// （cv_index と同じ形。古い端末が何を書いても印は減らない）。減らすのは「取り消し」だけ。
const _cvDelRef = (uid) => _dataDoc(uid, 'cvDeleted');
window._cvSyncDeleted = async function(add, remove) {
  if (!currentUser) return;
  const uid = currentUser.uid;
  const FV = firebase.firestore.FieldValue;
  try {
    if (Array.isArray(add) && add.length)
      await _cvDelRef(uid).set({ ids: FV.arrayUnion(...add), updatedAt: new Date().toISOString(), savedBy: _sessionId }, { merge: true });
    if (Array.isArray(remove) && remove.length)
      await _cvDelRef(uid).set({ ids: FV.arrayRemove(...remove), updatedAt: new Date().toISOString(), savedBy: _sessionId }, { merge: true });
  } catch (e) { console.error('[cvDeleted] 削除の印の保存に失敗', e); }
};
// 読めなければ null（何も適用しない。印を足すだけなので、読めないときに困るのは「戻って見える」だけ）
async function _cvLoadDeleted(uid) {
  try {
    const s = await _cvDelRef(uid).get();
    const ids = s.exists ? s.data()?.ids : null;
    return Array.isArray(ids) ? ids : [];
  } catch (e) { console.error('[cvDeleted] 読込失敗', e); return null; }
}

export async function loadUserSettings(uid) {
  try {
    // 削除の印を最初に読む（共有列の定義・リストの列より先に効かせる）
    const _delIds = await _cvLoadDeleted(uid);
    if (_delIds && _delIds.length) window._cvApplySharedRemote?.({ cols: [], deleted: _delIds });
    const snap = await db.collection('users').doc(uid).collection('data').doc('settings').get();
    if (snap.exists) {
      const data = snap.data();
      window.applyRemoteSettings?.(data);
      // 「保存した検索条件」は廃止（カスタムビューに統合）。復元しない。
      if (Array.isArray(data.filterPresets) && data.filterPresets.length) {
        window.loadFilterPresetsFromRemote?.(data.filterPresets);
      }
      if (Array.isArray(data.orgColOrder) && data.orgColOrder.length) {
        // 廃止カラム除去 + 新規カラム補完
        const _DEAD = ['prio'];
        // fav/next/drill/status の列は v52.876 で無くなった。保存済みの並びに残っていても消さない
        // （表に出さないのは organize.js の _ORG_GONE_COLS）。足りなければ足すのは今ある列だけ。
        const _REQUIRED = ['tb','action','position','technique','counter','channel','playlist','addedAt','duration','memo'];
        let cleaned = data.orgColOrder.filter(c => !_DEAD.includes(c));
        for (const r of _REQUIRED) { if (!cleaned.includes(r)) cleaned.push(r); }
        window.orgColOrder = cleaned;
        try { localStorage.setItem('wk_orgColOrder', JSON.stringify(cleaned)); } catch(e) {}
      }
      if (data.orgColVisibility && typeof data.orgColVisibility === 'object') {
        const vis = { ...data.orgColVisibility };
        delete vis.prio;
        // 新規カラムがなければデフォルトで表示
        if (vis.counter === undefined) vis.counter = true;
        window.orgColVisibility = { ...window.orgColVisibility, ...vis };
        try { localStorage.setItem('wk_orgColVisibility', JSON.stringify(window.orgColVisibility)); } catch(e) {}
      }
      // 共有列の定義はビューより先に取り込む（ビューの列が定義を参照するため）。足し合わせのみ。
      if (data.cvShared) window._cvApplySharedRemote?.(data.cvShared);
      // カスタムビュー: 新形式(プレイリスト単位ドキュメント)＋旧形式(customViews配列)を安全マージ。
      // 新経路で例外が出ても旧形式にフォールバックし、既存データを失わない（非破壊）。
      try {
        const { merged, needSeed, hadLegacy, idxExists } = await _cvLoadAndMerge(uid, data.customViews);
        window._cvApplyLoadedViews?.(merged);
        // legacy/local 由来（per-doc に未在）を per-doc へ書き戻し（移行シード。追加のみで既存を壊さない）
        if (needSeed && merged.length) {
          console.warn('[cvLoad] per-docへ移行シード:', merged.length, '件');
          await window._cvSyncRemote?.(true);  // force: ロード直後の確定状態でシード
        }
        // 移行完了フラグ: legacy を全て per-doc に写せたら以後 legacy を読まない（削除の復活防止）。
        // シード失敗（未記録が残る）なら設定しない＝次回も legacy を読んでフォールバック。
        if (!_cvMigrated && (hadLegacy || idxExists)) {
          const allSynced = merged.every(v => _cvLastSynced[v.id] !== undefined);
          if (allSynced || !needSeed) {
            try { await _cvIndexRef(uid).set({ migrated: true, updatedAt: new Date().toISOString() }, { merge: true }); _cvMigrated = true; }
            catch (e) { console.error('[cvLoad] migratedフラグ設定失敗', e); }
          }
        }
      } catch (e) {
        console.error('[cvLoad] マージ失敗、旧形式にフォールバック', e);
        const remoteCV = Array.isArray(data.customViews) ? data.customViews : [];
        if (remoteCV.length) window._cvApplyLoadedViews?.(remoteCV);
        else {
          // クラウドが空。ローカルにビューが残っていれば自己修復（空→非空の一方向のみ）
          let localCV = window._cvViews || [];
          if (!localCV.length) { try { localCV = JSON.parse(localStorage.getItem('wk_cv_views') || '[]') || []; } catch(e2) { localCV = []; } }
          if (localCV.length) { window._cvApplyLoadedViews?.(localCV); window._cvSave?.(); }
        }
      }
      // appearance はデバイスごと（localStorage管理）のため Firebase から復元しない
    }
    // ここまで来た = 読み込みが成功した（設定docが無い新規ユーザーでも例外は出ない）。
    // これ以降の saveUserSettings を許可する。読込が throw した場合は false のまま＝保存ロック。
    _settingsReady = true;
    // この端末だけが持っている削除の印を、印の doc へ足す（前の版で消した分の移し替えも兼ねる。足すだけ）
    if (_delIds) {
      const mine = (window._cvSharedRaw?.()?.deleted || []).filter(id => !_delIds.includes(id));
      if (mine.length) window._cvSyncDeleted(mine);
    }
    // 前の版で作った「リストだけの列」をカスタム列にまとめる（v52.887・1回きり・値は消さない）。
    // 動画を読めているときだけ（値を動画へ写すため）。保存が解禁された後に走らせる。
    if (_videosReady) window._cvAutoUnify?.();
  } catch (e) { console.error('loadUserSettings:', e); }
}

// ═══ タググループの一覧（段階1）══════════════════════════════
// 新規 doc: users/{uid}/data/tagRegistry。settings doc には入れない
// （settings は古いタブも丸ごと .set で書くので、知らない項目は消されてしまう）。
// 書くのは「クラウドにまだ無いと確定したとき」と「足すもの（旧テンプレート等）が出たとき」だけ。
// 読めなかったら書かない。書けなかったら（ルールで拒否など）このセッションでは以後書かずに1回知らせる。
let _regReady = false;
let _regWriteBlocked = false;
let _regUnsubscribe = null;
let _regLastWrite = '';   // この端末が最後に書いた updatedAt。これ以前の通知（書く前の古い中身）は受け取らない
const _regRef = (uid) => db.collection('users').doc(uid).collection('data').doc('tagRegistry');

export async function saveTagRegistry() {
  if (!currentUser || !_regReady || _regWriteBlocked) return false;
  const reg = window.tagRegistry?.raw?.();
  if (!reg || !window.tagRegistry._valid(reg)) return false;   // 自分より新しい形・壊れた形は書かない
  try {
    const updatedAt = new Date().toISOString();
    _regLastWrite = updatedAt;
    await _regRef(currentUser.uid).set({ reg: JSON.parse(JSON.stringify(reg)), updatedAt, savedBy: _sessionId });
    return true;
  } catch (e) {
    _regWriteBlocked = true;
    console.error('[tagRegistry] save error:', e);
    showToast('⚠️ タグの一覧をクラウドに保存できませんでした（この端末の表示には影響ありません）', 6000);
    return false;
  }
}
window.saveTagRegistry = saveTagRegistry;

export async function loadTagRegistry(uid) {
  if (!window.tagRegistry) return;
  if (!_settingsReady) return;   // 設定を読めていない＝テンプレートの状態が分からない。作らない・書かない
  let snap;
  try { snap = await _regRef(uid).get(); }
  catch (e) { console.error('[tagRegistry] load failed:', e); return; }   // 読めない＝書かない
  if (currentUser?.uid !== uid) return;
  const exists = snap.exists;
  if (exists) {
    if (!window.tagRegistry.applyRemote(snap.data()?.reg)) {
      console.warn('[tagRegistry] cloud copy has an unknown shape — left untouched');
      return;   // 読めない形のものを上書きしない
    }
  } else {
    window.tagRegistry.applyRemote(null);
  }
  _regReady = true;
  const added = window.tagRegistry.reconcile(window.getTagTemplatesRaw?.() || null);
  if (!exists || added) saveTagRegistry();   // 待たない（後のノート等の読み込みを遅らせない）。失敗は中で扱う
  if (added) window.AF?.();   // 枠が変わったとき（マークをタグ4へ 等）、カードの表示も合わせる

  // 他の端末での変更を受け取る（段階3a。一覧を画面で編集できるようになるため）。読むだけ。
  // 受け取らないもの: 自分が書いたもの／まだ送信中のもの／この端末が最後に書いたより古いもの
  // （書いた直後に、書く前の中身の通知が遅れて届くと、足したばかりのものが消えて見えるため）。
  if (_regUnsubscribe) { _regUnsubscribe(); _regUnsubscribe = null; }
  _regUnsubscribe = _regRef(uid).onSnapshot(snap => {
    if (currentUser?.uid !== uid) return;
    if (!snap.exists || snap.metadata?.hasPendingWrites) return;
    const d = snap.data();
    if (!d || d.savedBy === _sessionId) return;
    if (_regLastWrite && String(d.updatedAt || '') <= _regLastWrite) return;
    if (window.tagRegistry.applyRemote(d.reg)) window.AF?.();
  }, e => console.error('[tagRegistry] onSnapshot:', e));
}

// テスト期間中の汚染データ消去用（ブラウザコンソールから実行）
window.resetMyNotes = async function() {
  if (!currentUser) { console.warn('ログインしてください'); return; }
  await db.collection('users').doc(currentUser.uid).collection('data').doc('notes').delete();
  window._notesClear?.();
  console.log('Notesをリセットしました');
};

export async function saveFeedback({ page, type, text, images, device, os }) {
  if (!currentUser) throw new Error('ログインが必要です');
  try {
    const doc = {
      uid:       currentUser.uid,
      email:     currentUser.email || null,
      page, type, text,
      device:    device || null,
      os:        os     || null,
      createdAt: new Date().toISOString(),
      version:   '52.24'
    };
    if (images && images.length) doc.images = images;
    await db.collection('feedback').add(doc);
  } catch (e) {
    console.error('saveFeedback:', e);
    throw e;
  }
}

// ── tag_master aliases を Firestore からロードして CATEGORIES に注入 ──
async function loadTagMasterAliases(uid) {
  try {
    const snap = await db.collection('users').doc(uid).collection('data').doc('tag_master').get();
    if (!snap.exists) return;
    const aliasMap = snap.data().aliases || {};
    const cats = window.CATEGORIES;
    if (!Array.isArray(cats)) return;
    let changed = false;
    for (const cat of cats) {
      if (aliasMap[cat.id] !== undefined) {
        cat.aliases = aliasMap[cat.id];
        changed = true;
      }
    }
    if (changed) window.rebuildCategoryIndex?.();
    console.log('[tag_master] aliases loaded from Firestore');
  } catch(e) {
    console.warn('[tag_master] loadTagMasterAliases failed:', e);
  }
}

// ── tag_rules (反転ルール) を Firestore からロードして window.tagRules に注入 ──
async function loadTagRules(uid) {
  try {
    const snap = await db.collection('users').doc(uid).collection('data').doc('tag_rules').get();
    if (!snap.exists) return;
    window.tagRules = snap.data();
    console.log('[tag_rules] loaded from Firestore');
  } catch(e) {
    console.warn('[tag_rules] load failed:', e);
  }
}
