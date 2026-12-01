// ═══ WAZA KIMURA — Google Drive 取り込み ═══

const VIDEO_MIMES = new Set([
  'video/mp4','video/quicktime','video/x-msvideo','video/x-matroska',
  'video/webm','video/mpeg','video/x-ms-wmv','video/3gpp','video/x-m4v',
  'video/x-flv','video/ogg',
]);

// drive: フォルダブラウジング・ファイル操作の両方に対応（drive.readonlyではroot一覧が空になる場合あり）
const GD_SCOPE   = 'https://www.googleapis.com/auth/drive';
const TOKEN_TTL  = 55 * 60 * 1000;   // 55分（Google上限60分）
const REFRESH_AT = 50 * 60 * 1000;   // 50分経過でプロアクティブ刷新
const CACHE_KEY  = 'gd_token_v4';    // v4: driveスコープ（強制再認証）
const CLIENT_ID  = '502684957551-bal1rfuj3vanhu1j6p452bsvc6gmcp7u.apps.googleusercontent.com';

let _token        = null;
let _scannedTree  = null;
let _refreshTimer = null;
let _lastAuthError = '';   // 直近の認証失敗の理由（画面に出すため保持する）

// ── トークンキャッシュ（localStorage: ブラウザ再起動後も有効、TTL内のみ使用）──
function _loadCachedToken() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (cached && (Date.now() - cached.ts) < TOKEN_TTL) return cached.token;
  } catch(e) {}
  return null;
}

function _saveToken(token) {
  _token = token;
  _lastAuthError = '';
  try {
    sessionStorage.removeItem('gd_token'); // 旧キャッシュ削除
    localStorage.setItem(CACHE_KEY, JSON.stringify({ token, ts: Date.now() }));
  } catch(e) {}
  _scheduleRefresh();
}

// ── プロアクティブ刷新スケジューラ ──
function _scheduleRefresh() {
  if (_refreshTimer) clearTimeout(_refreshTimer);
  _refreshTimer = setTimeout(() => {
    _silentRefresh().catch(() => {/* バックグラウンド刷新失敗は無視 */});
  }, REFRESH_AT);
}

// ── GIS サイレント刷新（ポップアップなし）──
function _silentRefresh() {
  return new Promise((resolve, reject) => {
    const gis = window.google?.accounts?.oauth2;
    if (!gis) { reject(new Error('GIS not loaded')); return; }
    const client = gis.initTokenClient({
      client_id: CLIENT_ID,
      scope:     GD_SCOPE,
      prompt:    '',   // スコープ取得済みならUIなしで刷新
      callback:  (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'no token'));
        } else {
          _saveToken(resp.access_token);
          _setAuthUI(true);
          fetchMissingGdDurations();
          fetchMissingGdThumbnails();
          window.loadGdriveCardThumbs?.();
          resolve(resp.access_token);
        }
      },
    });
    client.requestAccessToken({ prompt: '' });
  });
}

// ── 認証（Firebase Google Provider経由 — waza-kimura.firebaseapp.com リダイレクトを使用）──
// GISのinitTokenClientはJS origins設定が必要だがFirebaseは不要なのでこちらを採用
//
// ポップアップがGoogle側のエラー画面（401など）で止まると signInWithPopup は
// 成功も失敗も返さない。決着させないと呼び出し側は「認証中...」のまま永久に待ち、
// 画面には理由が何も出ないため、アプリの不具合と区別がつかなくなる。
// そこで必ず時間切れで決着させ、失敗の理由を _lastAuthError に残して画面に出す。
const AUTH_TIMEOUT = 2 * 60 * 1000;   // アカウント選択と同意にかかる時間を見込んだ上限

export function getDriveAuthError() { return _lastAuthError; }

export function initDriveAuth(forceConsent = false) {
  return new Promise((resolve) => {
    const fbAuth = window.firebase?.auth?.();
    if (!fbAuth) {
      _lastAuthError = 'Firebaseが初期化されていません。ページを再読み込みしてください';
      window.toast?.('Firebase未初期化');
      resolve(false);
      return;
    }
    _lastAuthError = '';

    let done = false;
    const finish = (ok, reason) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (reason !== undefined) _lastAuthError = reason;
      resolve(ok);
    };
    const timer = setTimeout(() => {
      finish(false, '認証ウィンドウが応答しませんでした。ウィンドウにGoogleのエラーが出ている場合は、ブラウザのCookie（google.com）を削除するか、別のブラウザで開いてみてください');
    }, AUTH_TIMEOUT);

    const provider = new window.firebase.auth.GoogleAuthProvider();
    provider.addScope(GD_SCOPE);
    // 常にconsentを要求してdrive.readonlyスコープを確実に付与させる
    provider.setCustomParameters({ prompt: 'consent' });

    fbAuth.signInWithPopup(provider)
      .then(result => {
        // Firebase v8: result.credential.accessToken または _tokenResponse.oauthAccessToken
        const token = result.credential?.accessToken
                   || result._tokenResponse?.oauthAccessToken
                   || null;
        if (token) {
          _saveToken(token);
          _setAuthUI(true);
          fetchMissingGdDurations();
          fetchMissingGdThumbnails();
          window.loadGdriveCardThumbs?.();
          // 時間切れの後で完了した場合。呼び出し側はもう諦めているので、使えることだけ伝える
          if (done) { window.toast?.('✅ Drive認証が完了しました。もう一度お試しください'); return; }
          finish(true, '');
        } else if (!forceConsent) {
          // トークンなし → consent強制で再試行（以降は再試行側のタイマーが見る）
          clearTimeout(timer);
          initDriveAuth(true).then(ok => finish(ok));
        } else {
          window.toast?.('Drive認証に失敗しました（トークン取得不可）');
          finish(false, 'Driveへのアクセスが許可されませんでした。認証画面でDriveへのアクセスにチェックを入れてください');
        }
      })
      .catch(e => {
        console.error('Drive auth error:', e);
        if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') {
          finish(false, '');   // 自分で閉じた＝キャンセル。エラーとして見せない
          return;
        }
        if (e.code === 'auth/popup-blocked') {
          finish(false, 'ブラウザにポップアップをブロックされました。このサイトのポップアップを許可してから、もう一度お試しください');
          return;
        }
        if (e.code === 'auth/unauthorized-domain') {
          finish(false, 'このドメインからの認証が許可されていません（Firebaseの設定）');
          return;
        }
        window.toast?.('Drive認証エラー: ' + (e.message || e.code || ''));
        finish(false, 'Google側で認証が拒否されました。詳しい内容はブラウザのコンソールに出ています');
      });
  });
}

// ── トークン取得（再生時・スキャン時に使用）──
export async function ensureDriveToken() {
  if (_token) return _token;
  const cached = _loadCachedToken();
  if (cached) {
    _token = cached;
    _setAuthUI(true);
    _scheduleRefresh();
    return _token;
  }
  // キャッシュ切れ → GISサイレント刷新を先に試みる（ポップアップなし）
  try {
    const t = await _silentRefresh();
    if (t) return t;
  } catch(e) {
    // サイレント刷新失敗（初回 or スコープ未付与）→ Firebaseポップアップへ
  }
  const ok = await initDriveAuth();
  return ok ? _token : null;
}

// ── キャッシュのみ確認（認証ポップアップを出さない）──
export function getDriveTokenIfAvailable() {
  if (_token) return _token;
  const cached = _loadCachedToken();
  if (cached) { _token = cached; _setAuthUI(true); _scheduleRefresh(); return _token; }
  return null;
}

// ── トークンを破棄して再認証を促す ──
export function clearDriveToken() {
  _token = null;
  if (_refreshTimer) { clearTimeout(_refreshTimer); _refreshTimer = null; }
  try { localStorage.removeItem(CACHE_KEY); } catch(e) {}
  _setAuthUI(false);
}

function _setAuthUI(authed) {
  const btn    = document.getElementById('gd-auth-btn');
  const status = document.getElementById('gd-auth-status');
  if (btn)    btn.style.display    = authed ? 'none' : '';
  if (status) { status.textContent = authed ? '✅ 接続済み' : ''; }
}

// ── Drive API ──
async function driveGet(url) {
  if (!_token) throw new Error('not authenticated');
  const res = await fetch(url, { headers: { Authorization: `Bearer ${_token}` } });
  if (res.status === 401) {
    _token = null;
    try { sessionStorage.removeItem('gd_token'); } catch(e) {}
    _setAuthUI(false);
    throw new Error('token expired');
  }
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// ページ送りをする。1回の応答は最大1000件で、以前は1ページ目しか読んでいなかったため、
// 項目の多いフォルダでは後ろのファイル（フォルダの下に並ぶ単独ファイル等）が丸ごと落ちていた。
async function listFolder(folderId) {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  const out = [];
  let pageToken = '';
  for (let page = 0; page < 20; page++) {   // 上限2万件（万一の無限ループ防止）
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}`
      + `&fields=nextPageToken,files(id,name,mimeType,videoMediaMetadata,thumbnailLink,shortcutDetails)`
      + `&orderBy=name&pageSize=1000`
      + (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const data = await driveGet(url);
    for (const f of (data.files || [])) out.push(f);
    pageToken = data.nextPageToken || '';
    if (!pageToken) break;
  }
  return out;
}

const GD_FOLDER_MIME = 'application/vnd.google-apps.folder';

// ショートカットは実体に置き換える。「共有アイテムをドライブに追加」で作られた項目は
// ショートカットになることがあり、mimeType が …apps.shortcut のため動画と認識できなかった。
function _gdResolveShortcut(f) {
  const t = f?.shortcutDetails;
  if (!t?.targetId) return f;
  return { ...f, id: t.targetId, mimeType: t.targetMimeType || f.mimeType };
}

// Drive の mimeType は当てにならないことがある（アップロード経路によっては
// application/octet-stream になる）。拡張子でも動画と認めて取りこぼさないようにする。
function _isVideoFile(f) {
  if (!f || f.mimeType === GD_FOLDER_MIME) return false;
  if (VIDEO_MIMES.has(f.mimeType)) return true;
  if (String(f.mimeType || '').startsWith('video/')) return true;
  return _VIDEO_EXT_RE.test(f.name || '');
}

async function getFolderName(folderId) {
  const data = await driveGet(`https://www.googleapis.com/drive/v3/files/${folderId}?fields=name`);
  return data.name || folderId;
}

// ── MP4 mvhd ボックスから再生時間を抽出 ──
// MP4構造: [size:4][type:4][version:1][flags:3][payload...]
// version 0: creation_time(4), modification_time(4), timescale(4), duration(4)
// version 1: creation_time(8), modification_time(8), timescale(4), duration(8)
function _parseMp4Duration(buffer) {
  const bytes = new Uint8Array(buffer);
  const view  = new DataView(buffer);
  for (let i = 0; i < bytes.length - 28; i++) {
    if (bytes[i]!==0x6d || bytes[i+1]!==0x76 || bytes[i+2]!==0x68 || bytes[i+3]!==0x64) continue;
    const version = bytes[i + 4];
    if (version === 0) {
      const timescale = view.getUint32(i + 16, false);
      const duration  = view.getUint32(i + 20, false);
      if (timescale > 0 && duration > 0) return Math.round(duration / timescale);
    } else if (version === 1) {
      const timescale = view.getUint32(i + 24, false);
      const duration  = view.getUint32(i + 32, false); // 下位32bitのみ（〜1193時間で十分）
      if (timescale > 0 && duration > 0) return Math.round(duration / timescale);
    }
  }
  return 0;
}

// ── ファイル末尾→先頭の順で 128KB を取得し MP4 duration をパース ──
// moov ボックスが末尾にある場合（多くのレコーディング系アプリ）は末尾 128KB で取得できる
// web-optimized（fast-start）なら先頭 128KB に含まれる
async function _fetchDurationFromMp4(fileId) {
  const CHUNK = 524288; // 512KB（moovボックスが大きいファイルに対応）
  const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
  const hdrs = { Authorization: `Bearer ${_token}` };
  // ① 末尾 128KB
  try {
    const res = await fetch(url, { headers: { ...hdrs, Range: `bytes=-${CHUNK}` } });
    if (res.ok || res.status === 206) {
      const dur = _parseMp4Duration(await res.arrayBuffer());
      if (dur > 0) return dur;
    }
  } catch(e) { /* fall through */ }
  // ② 先頭 128KB
  try {
    const res = await fetch(url, { headers: { ...hdrs, Range: `bytes=0-${CHUNK - 1}` } });
    if (res.ok || res.status === 206) {
      return _parseMp4Duration(await res.arrayBuffer());
    }
  } catch(e) { /* fall through */ }
  return 0;
}

// ── 既存GDrive動画のduration補完（50件ずつbatch）──
export async function fetchMissingGdDurations() {
  // キャッシュからトークンを復元。なければ再接続を促して終了
  if (!_token) {
    const cached = _loadCachedToken();
    if (cached) { _token = cached; _setAuthUI(true); _scheduleRefresh(); }
    else { return; }
  }
  const missing = (window.videos || []).filter(v =>
    v.pt === 'gdrive' && !v.duration && v.id
  );
  if (!missing.length) return;
  // IDマップ: fileId → videoオブジェクト
  const idMap = {};
  missing.forEach(v => { idMap[v.id.replace(/^gd-/, '')] = v; });
  const fileIds = Object.keys(idMap);
  // 50件ずつバッチ処理
  let updated = 0;
  for (let i = 0; i < fileIds.length; i += 50) {
    const batch = fileIds.slice(i, i + 50);
    try {
      // Drive v3 doesn't support multi-get; fetch individually but in parallel
      const results = await Promise.allSettled(
        batch.map(fileId => driveGet(
          `https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,videoMediaMetadata`
        ))
      );
      results.forEach(r => {
        if (r.status !== 'fulfilled') return;
        const data = r.value;
        const dur = data.videoMediaMetadata?.durationMillis;
        if (Number(dur) > 0 && idMap[data.id]) {
          idMap[data.id].duration = Math.round(Number(dur) / 1000);
          updated++;
        }
      });
    } catch(e) { /* batch error, continue */ }
  }
  // Drive API で取得できなかったものを MP4 バイナリ解析で補完
  const stillMissing = Object.entries(idMap).filter(([, v]) => !v.duration);
  let mp4Updated = 0;
  // 4件ずつ並列（128KB × 4 ≒ 512KB/バッチ）
  for (let i = 0; i < stillMissing.length; i += 4) {
    const batch = stillMissing.slice(i, i + 4);
    const results = await Promise.allSettled(
      batch.map(([fileId, v]) => _fetchDurationFromMp4(fileId).then(dur => ({ dur, v })))
    );
    results.forEach(r => {
      if (r.status !== 'fulfilled' || !r.value?.dur) return;
      r.value.v.duration = r.value.dur;
      mp4Updated++;
      updated++;
    });
  }

  if (updated > 0) {
    window.debounceSave?.();
    const mp4Msg = mp4Updated > 0 ? `（うちMP4解析: ${mp4Updated}本）` : '';
    window.toast?.(`✅ ${updated}本のGDrive動画の長さを取得しました${mp4Msg}`);
    window.AF?.();
  }
}
window.fetchMissingGdDurations = fetchMissingGdDurations;

// ── GDriveサムネをDOMに直接差し込む（AF()後に呼ぶ）──
// Drive API の thumbnailLink は null になるケースが多いため使わない
// drive.google.com/thumbnail?id=X&sz=w320 を /api/thumb-proxy 経由で直接取得する
let _fetchMissingDone = false; // セッション内で1回だけ永続化補完を走らせるフラグ

window.loadGdriveCardThumbs = async function() {
  if (!_token) {
    const cached = _loadCachedToken();
    if (cached) { _token = cached; }
    else { return; }
  }

  // 初回のみ: 既取り込み済みで thumb が空／デフォルトのものを一括補完（永続化）
  if (!_fetchMissingDone) {
    _fetchMissingDone = true;
    fetchMissingGdThumbnails(); // バックグラウンドで実行（awaitしない）
  }

  // naturalWidth === 0 のカードのみ対象（表示できているものはスキップ）
  const toFetch = new Map();
  const _needsThumb = img => !img || img.naturalWidth === 0 || !img.src;
  const addImg = (img, vid) => {
    const fileId = vid.replace(/^gd-/, '');
    if (!fileId) return;
    if (!toFetch.has(fileId)) toFetch.set(fileId, []);
    toFetch.get(fileId).push({ img, vid });
  };

  document.querySelectorAll('.card[data-plat="gd"]').forEach(card => {
    const img = card.querySelector('.card-thumb > img');
    if (!_needsThumb(img)) return;
    addImg(img, card.id.replace('card-', ''));
  });
  document.querySelectorAll('.org-tr[id^="org-row-gd-"] img.org-thumb').forEach(img => {
    if (!_needsThumb(img)) return;
    const row = img.closest('.org-tr');
    if (row) addImg(img, row.id.replace('org-row-', ''));
  });
  // unified-filter や任意の場所の GDrive サムネ（data-gdid 属性で識別）
  document.querySelectorAll('img[data-gdid]').forEach(img => {
    if (!_needsThumb(img)) return;
    addImg(img, 'gd-' + img.dataset.gdid);
  });

  if (!toFetch.size) return;

  await Promise.allSettled([...toFetch.entries()].map(async ([fileId, targets]) => {
    try {
      // ① Drive API で hasThumbnail + thumbnailLink を同時取得
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?fields=hasThumbnail,thumbnailLink`,
        { headers: { Authorization: `Bearer ${_token}` } }
      );
      if (!metaRes.ok) return;
      const meta = await metaRes.json();

      if (!meta.thumbnailLink) {
        if (meta.hasThumbnail) {
          // hasThumbnail=true なのに link=null → Workerプロキシでdrive.google.com/thumbnailを取得
          const directUrl = `https://drive.google.com/thumbnail?id=${fileId}&sz=w320`;
          const pr = `/api/thumb-proxy?url=${encodeURIComponent(directUrl)}&token=${encodeURIComponent(_token)}`;
          try {
            const ir = await fetch(pr);
            if (ir.ok) {
              const ct = ir.headers.get('content-type') || '';
              if (ct.startsWith('image/')) {
                const blob = await ir.blob();
                if (blob.size > 500) {
                  const objUrl = URL.createObjectURL(blob);
                  targets.forEach(({ img }) => { img.style.display = ''; img.src = objUrl; });
                  const vid = targets[0]?.vid;
                  const vObj = (window.videos||[]).find(v => v.id===vid || v.id==='gd-'+fileId);
                  if (vObj) { vObj.thumb = directUrl; window.saveUserData?.(); }
                  return;
                }
              }
            }
          } catch(e) {}
        }
        // hasThumbnail=false → Driveで直接再生が必要（vpanelの↗GDriveボタン参照）
        return;
      }

      // ② thumbnailLink (lh3.googleusercontent.com) はCORSブロックのためproxy経由で取得
      const proxyUrl = `/api/thumb-proxy?url=${encodeURIComponent(meta.thumbnailLink)}&token=${encodeURIComponent(_token)}`;
      const imgRes = await fetch(proxyUrl);
      if (!imgRes.ok) return;
      const blob = await imgRes.blob();
      if (blob.size < 500) return;

      const objUrl = URL.createObjectURL(blob);
      targets.forEach(({ img }) => { img.style.display = ''; img.src = objUrl; });
    } catch(e) {}
  }));
};

async function scanFolder(folderId, folderName, depth) {
  const files   = await listFolder(folderId);
  const videos  = [];
  const folders = [];
  for (const raw of files) {
    const f = _gdResolveShortcut(raw);
    if (f.mimeType === GD_FOLDER_MIME) {
      if (depth < 3) folders.push(await scanFolder(f.id, f.name, depth + 1));
    } else if (_isVideoFile(f)) {
      const dur = f.videoMediaMetadata?.durationMillis;
      videos.push({ id: f.id, name: f.name, duration: dur ? Math.round(Number(dur) / 1000) : 0, thumbnailLink: f.thumbnailLink || '' });
    }
  }
  return { id: folderId, name: folderName, videos, folders };
}

// ── ユーティリティ ──
// 既知の動画/メディア拡張子のみ除去する。以前は /\.[^.]+$/ で「最後のドット以降」を
// 一律に切っていたため、"03.バタフライガードに対するスマッシュパス" のように
// 番号のあとにドット区切りの日本語タイトルが続き拡張子が無いファイルで、タイトル本体を
// 拡張子と誤認して丸ごと削除し「03」だけになる不具合があった。拡張子の白名簿方式に変更。
const _VIDEO_EXT_RE = /\.(mp4|m4v|mov|avi|mkv|webm|wmv|flv|mpe?g|3gp|3g2|ts|m2ts|mts|ogv|qt|vob)$/i;
function _stripVideoExt(name) { return String(name == null ? '' : name).replace(_VIDEO_EXT_RE, ''); }

function cleanTitle(filename, stripSuffix) {
  let t = _stripVideoExt(filename);   // 既知の動画拡張子のみ除去（先頭番号・ドット区切りタイトルは保持）
  const s = stripSuffix?.trim();
  if (s) {
    const idx = t.indexOf(s);
    if (idx === 0) {
      // 先頭にある共通文字列（DVDリップの通し番号など）は、それだけを取り除く。
      // 後ろは題名そのものなので残す。区切り記号が頭に残るのでそれも落とす。
      const rest = t.slice(s.length).replace(/^[\s_.\-–—:：]+/, '');
      if (rest) t = rest;   // 題名が丸ごと消える指定は無視する（無題を作らない）
    } else if (idx > 0) {
      // 途中〜末尾にある共通文字列は、そこから後ろをまとめて落とす
      //（「技名 - シリーズ名」の後半を捨てる従来の使い方）
      t = t.slice(0, idx);
    }
  }
  return t.trim();
}

function isQRFile(filename) {
  return filename.includes('クイックレビュー') || filename.toLowerCase().includes('quick review');
}

function detectCommonSuffix(names) {
  const titles = names.map(n => _stripVideoExt(n).replace(/^\d+\.\s*/, ''));
  if (titles.length < 3) return '';
  const ref = titles[0];
  for (let len = Math.min(ref.length, 100); len >= 8; len--) {
    for (let s = Math.max(0, ref.length - len); s < ref.length - len + 1; s++) {
      const sub = ref.slice(s, s + len).trim();
      if (sub && titles.every(t => t.includes(sub))) return sub;
    }
  }
  return '';
}

// 全ファイルの頭に付いている共通文字列（DVDリップの通し番号など）を探す。
// 上の detectCommonSuffix は末尾しか見ないため、
// 「4497857413218-05-25-Shoulder Walk」のような接頭辞は拾えなかった。
// 判定は cleanTitle が見る文字列（拡張子だけ落としたもの）と揃える。
// 揃えないと、返した文字列が題名の先頭に無く「途中一致＝以降を全部落とす」と
// 誤って扱われ、題名が消えてしまう。
function detectCommonPrefix(names) {
  const titles = names.map(n => _stripVideoExt(n));
  if (titles.length < 3) return '';
  const ref = titles[0];
  let len = 0;
  for (let i = 0; i < ref.length; i++) {
    if (!titles.every(t => t[i] === ref[i])) break;
    len = i + 1;
  }
  // 数字や単語の途中で切らない。共通部分の最後の区切り記号までに丸める。
  //（丸めないと「…3218-05」と「…3218-06」の共通部分が「…3218-0」になり、
  //   題名が「5-25-Shoulder Walk」のように数字の途中から始まってしまう）
  const m = ref.slice(0, len).match(/^.*[\s_.\-–—:：]/);
  len = m ? m[0].length : len;
  if (len < 8) return '';
  // 取り除いたあとに題名が残らない・短すぎるものは自動では出さない
  const ok = titles.every(t => t.slice(len).replace(/^[\s_.\-–—:：]+/, '').trim().length >= 3);
  return ok ? ref.slice(0, len) : '';
}

function flattenTree(tree, stripSuffix) {
  const result = [];
  function walk(node) {
    for (const v of node.videos) {
      result.push({
        id:         v.id,
        rawName:    v.name,
        title:      cleanTitle(v.name, stripSuffix),
        folderName: node.name,
        isQR:       isQRFile(v.name),
        duration:   v.duration || 0,
        thumbnailLink: v.thumbnailLink || '',
      });
    }
    for (const sub of node.folders) walk(sub);
  }
  walk(tree);
  return result;
}

// ── UI: タブ切り替え ──
export function switchImportTab(tab) {
  const tabs = ['yt', 'gd', 'url', 'up'];
  const bodies = { yt: 'yt-import-body', gd: 'gd-import-body', url: 'url-import-body', up: 'up-import-body' };
  tabs.forEach(t => {
    const body = document.getElementById(bodies[t]);
    if (body) body.style.display = t === tab ? '' : 'none';
    const btn = document.getElementById('tab-' + t);
    if (btn) {
      btn.style.background = t === tab ? 'var(--accent)' : 'var(--surface2)';
      btn.style.color      = t === tab ? 'var(--bg)' : 'var(--text2)';
      btn.style.borderColor = t === tab ? 'var(--accent)' : 'var(--border)';
    }
  });
  if (tab === 'gd') gdOpenBrowser();
  // 端末アップロードのタブ。gd-upload.js が window に生やす（読み込み前でも落ちないように任意呼び出し）
  if (tab === 'up') window.gduOpen?.();
  // YouTubeタブ選択時のみ認証→プレイリスト取得
  if (tab === 'yt') {
    const body = document.getElementById('yt-import-body');
    if (!body) return;
    // 未ログインならログイン案内を表示
    if (!window._firebaseCurrentUser?.()) {
      const stage1 = document.getElementById('yt-stage1');
      if (stage1) stage1.innerHTML = `
        <div style="text-align:center;padding:30px 10px">
          <div style="font-size:32px;margin-bottom:12px">🔒</div>
          <div style="font-size:14px;font-weight:700;margin-bottom:6px">Googleアカウントが必要です</div>
          <div style="font-size:12px;color:var(--text3);margin-bottom:16px">YouTubeプレイリストの取り込みにはGoogleログインが必要です</div>
          <button onclick="document.getElementById('auth-btn')?.click()" style="padding:10px 24px;border-radius:8px;border:none;background:var(--accent);color:var(--bg);font-size:13px;font-weight:700;cursor:pointer">Googleでログイン</button>
        </div>`;
    } else if (window.importYouTubePlaylists) {
      // トークンが既にある場合のみ自動取得。無い場合はユーザー操作で再認証させる（ポップアップブロッカー回避）
      if (window._ytToken) {
        window.importYouTubePlaylists();
      } else {
        const list = document.getElementById('yt-pl-list');
        if (list) list.innerHTML = `<div style="text-align:center;padding:24px 12px">
          <div style="font-size:28px;margin-bottom:10px">📺</div>
          <div style="font-size:13px;font-weight:700;margin-bottom:4px">YouTubeに接続</div>
          <div style="font-size:11px;color:var(--text3);margin-bottom:14px">プレイリストを取得するには認証が必要です</div>
          <button onclick="ytReauth()" style="padding:9px 22px;border-radius:8px;border:none;background:var(--accent);color:var(--bg);font-size:13px;font-weight:700;cursor:pointer">YouTubeに接続</button>
        </div>`;
      }
    }
  }
}

// ── カスタムフォルダブラウザ ──
let _browserStack = [];
let _browserCurrentId   = 'root';
let _browserCurrentName = 'My Drive';

// ── お気に入りフォルダ (localStorage) ──
const FAV_KEY = 'gd_fav_folders';
function _loadFavs() {
  try { return JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch(e) { return []; }
}
function _saveFavs(favs) {
  try { localStorage.setItem(FAV_KEY, JSON.stringify(favs)); } catch(e) {}
}
export function gdFavToggle(folderId, folderName) {
  let favs = _loadFavs();
  const idx = favs.findIndex(f => f.id === folderId);
  if (idx >= 0) favs.splice(idx, 1);
  else favs.unshift({ id: folderId, name: folderName });
  _saveFavs(favs);
  _browserRender();
}

export async function gdOpenBrowser() {
  if (!getDriveTokenIfAvailable()) {
    const listEl = document.getElementById('gd-browser-list');
    if (listEl) listEl.innerHTML = '<div class="gdp-empty">Google ドライブに接続中...</div>';
    const ok = await initDriveAuth();
    if (!ok) {
      // 黙って戻ると一覧が空白のまま残り、理由も再試行の手段も無くなる
      if (listEl) {
        listEl.innerHTML = `<div class="gdp-empty">Google ドライブに接続できませんでした<br>
          <span style="color:#e74c3c">${_gdEsc(getDriveAuthError() || '')}</span><br>
          <button class="gdp-link" id="gd-auth-retry" style="margin-top:10px">Google で認証し直す</button></div>`;
        listEl.querySelector('#gd-auth-retry')?.addEventListener('click', gdOpenBrowser);
      }
      return;
    }
  }
  _browserStack       = [];
  _browserCurrentId   = 'root';
  _browserCurrentName = 'My Drive';
  _pick.clear();
  _stripTouched = false;
  _setChPer(false);
  _plMode = 'folder';
  const p = document.getElementById('gd-picker');
  if (p) p.style.display = '';
  window.itagMount?.('gdTagMount', { perVideo: false });
  await _browserRender();
}

// ── 選択状態（フォルダを移動しても保持する）──
// 移動のたびに消すと「単独ファイル数本＋フォルダ1つ」のような選び方ができない。
// key はDriveのfileId、値は取り込みに必要なぶんだけ。
const _pick = new Map();
const _folderCount = new Map();   // 走査済みフォルダの本数（分かったものだけ出す）
const _folderScan  = new Map();   // 走査済みフォルダの中身 [{id, folderName}]

// フォルダのチェック状態。走査していないフォルダは中身が分からないので 'none' 扱い。
// （一覧の描画で毎回走査すると、フォルダの数だけDriveを叩くことになり重すぎる）
function _folderState(id) {
  const list = _folderScan.get(id);
  if (list && list.length) {
    const n = list.filter(x => _pick.has(x.id)).length;
    return n === 0 ? 'none' : n === list.length ? 'all' : 'part';
  }
  // 走査していなくても、そのフォルダの下で選んだ動画があれば「半端」と分かる。
  // 選んだ時点の階層を覚えているので、Driveを叩き直さずに判定できる。
  for (const v of _pick.values()) if (v.ancestors?.includes(id)) return 'part';
  return 'none';
}
let   _stripTouched = false;      // 除去文字列を手で触ったか（触っていれば自動検出で上書きしない）

// 選んだ動画から共通文字列を検出して除去欄に入れる。
// 手で入れた値は尊重する（勝手に書き換えると、直したそばから戻されて操作不能になる）。
function _autoDetectStrip() {
  const el = document.getElementById('gd-strip-suffix');
  if (!el || _stripTouched) return;
  const names = [..._pick.values()].map(v => v.name);
  el.value = names.length >= 3
    ? (detectCommonSuffix(names) || detectCommonPrefix(names))
    : '';
}

function _gdEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

function _folderItemHtml(f, isFav, state, count) {
  const star = isFav ? '★' : '☆';
  const starColor = isFav ? 'var(--gold)' : 'var(--text3)';
  const bg = isFav ? 'background:var(--gold-soft)' : '';
  return `<div class="gdp-row" data-kind="folder" data-id="${_gdEsc(f.id)}" tabindex="0" style="${bg}">
    <input type="checkbox" class="gdp-cb" data-kind="folder" data-id="${_gdEsc(f.id)}"
      ${state === 'all' ? 'checked' : ''}>
    <span class="ico">📁</span>
    <span class="nm">${_gdEsc(f.name)}</span>
    <span class="meta">${count != null ? count + '本' : ''}</span>
    <button class="gdp-x" data-fav="${_gdEsc(f.id)}" title="${isFav ? 'お気に入りから外す' : 'お気に入りに追加'}"
      style="color:${starColor};font-size:15px">${star}</button>
    <span class="chev">›</span>
  </div>`;
}

function _videoItemHtml(v) {
  const done = (window.videos || []).some(x => x.id === 'gd-' + v.id);
  const mins = v.duration ? `${Math.round(v.duration / 60)}分` : '';
  // 除去する文字列を反映した「取り込まれる名前」を出す。
  // ここが生のファイル名のままだと、除去欄に入れても効いていないように見える。
  const strip = document.getElementById('gd-strip-suffix')?.value || '';
  const shown = cleanTitle(v.name, strip);
  return `<div class="gdp-row${done ? ' done' : ''}" data-kind="video" data-id="${_gdEsc(v.id)}"
      tabindex="${done ? -1 : 0}">
    <input type="checkbox" class="gdp-cb" data-kind="video" data-id="${_gdEsc(v.id)}"
      ${done ? 'disabled' : ''} ${_pick.has(v.id) ? 'checked' : ''}>
    <span class="ico">🎬</span>
    <span class="nm" title="${_gdEsc(v.name)}">${_gdEsc(shown)}</span>
    <span class="meta">${done ? '取込済' : mins}</span>
    <span class="chev"></span>
  </div>`;
}

// ── 選択の操作 ───────────────────────────────────────────
function _pickAdd(v, folderName, ancestors, extraPath) {
  if ((window.videos || []).some(x => x.id === 'gd-' + v.id)) return;   // 取込済は入れない
  _pick.set(v.id, { id: v.id, name: v.name, duration: v.duration || 0,
                    thumbnailLink: v.thumbnailLink || '', folderName,
                    ancestors: ancestors || _curAncestors(),
                    // 名前の候補を出すための、選んだ時点の道のり（フォルダ名）
                    path: [..._browserStack.map(x => x.name), _browserCurrentName].concat(extraPath || []) });
}

// 今いる場所の祖先フォルダid（ルートから現在地まで）
function _curAncestors() {
  return [..._browserStack.map(x => x.id), _browserCurrentId];
}

export function gdClearPick() {
  _pick.clear();
  _refresh();
  window.toast?.('選択を解除しました');
}

export function gdToggleDrawer() {
  const d = document.getElementById('gd-drawer');
  if (!d) return;
  const open = d.style.display === 'none';
  d.style.display = open ? '' : 'none';
  const b = document.getElementById('gd-drawer-btn');
  if (b) b.textContent = open ? '閉じる' : '内訳';
  if (open) gdRenderDrawer();
}

// 手入力を尊重するため、除去欄は「触ったら自動検出しない」に切り替える
export function gdStripTouched() { _stripTouched = true; _paintList(); gdRenderDrawer(); gdOptsSummary(); }

export function gdOptsSummary() {
  const any = ['gd-channel', 'gd-strip-suffix']
    .some(id => (document.getElementById(id)?.value || '').trim()) || _plMode !== 'folder' || _chPer;
  const el = document.getElementById('gd-optsum');
  if (el) el.textContent = any ? '変更あり' : '既定のまま';
  _renderNames();      // 欄に打つ・「▼ 既存」で選ぶたびにここを通るので、候補の印と結果も合わせる
}

// ════════════════════════════════════════════════════════════
// チャンネル名の候補 / プレイリストの決め方（v53.171・mock-gd-import-names.html）
// ════════════════════════════════════════════════════════════
// 前は pl: フォルダ名 || 入力した名前 だった。フォルダ名は必ず入っているので、欄に打った名前が
// 必ず負け、空欄でも「プレイリストなし」にならなかった。決め方を先に選ぶ形にして、
// 動画に入る値は _plFor / _chFor の1か所で決める（画面の「結果」も同じ関数から出す）。
// 候補は押すまで入れない（推測で埋めない）。
let _plMode  = 'folder';   // folder＝フォルダ名 / name＝欄の名前に全部まとめる / none＝入れない
let _chPer   = false;      // チャンネル名をファイルごとに別々に入れる
let _chSaved = '';         // 「ファイルごとに別々」の間、欄に打ってあった名前を預かる

const _GD_ROOT_NAME = 'My Drive';
const _gdVal = id => (document.getElementById(id)?.value || '').trim();

function _countBy(pick) {
  const m = new Map();
  for (const v of (window.videos || [])) {
    const n = String(pick(v) || '').trim();
    if (n) m.set(n, (m.get(n) || 0) + 1);
  }
  return m;
}
// 既存の名前を、大文字小文字を気にせず引く（返すのは既存の書き方）
function _existIndex(counts) {
  const idx = new Map();
  for (const n of counts.keys()) if (!idx.has(n.toLowerCase())) idx.set(n.toLowerCase(), n);
  return s => idx.get(String(s || '').trim().toLowerCase()) || '';
}
function _gdBase(name) {
  return _stripVideoExt(name).replace(/\s*[(（]\d{3,4}p[)）]\s*/gi, ' ').trim();
}
// ファイル名を区切りで割って、先頭・末尾の「名前らしい語」と、既存チャンネルと同じ語を拾う
function _nameTokens(name, exist) {
  const base  = _gdBase(name);
  const parts = base.split(/[_＿\s　]+/).map(x => x.trim()).filter(Boolean);
  const looks = x => !!x && x.length >= 2 && x.length <= 12 && !/^\d+$/.test(x) && !/^(part|vol|ep|no)\.?\d*$/i.test(x);
  const out = [];
  const add = x => { const n = exist(x) || x; if (n && !out.includes(n)) out.push(n); };
  if (/[_＿]/.test(base)) { const first = base.split(/[_＿]/)[0].trim(); if (looks(first)) add(first); }
  if (/　/.test(base))    { const after = base.split('　').pop().trim().split(/\s+/)[0]; if (looks(after)) add(after); }
  for (const x of parts) if (exist(x)) add(x);
  return out;
}
function _perFileCh(name, exist) {
  const t = _nameTokens(name, exist);
  return t.find(x => exist(x)) || t[0] || '';
}
function _chCandidates() {
  const counts = _countBy(v => v.ch || v.channel);
  const exist  = _existIndex(counts);
  const picks  = [..._pick.values()];
  const cands  = new Map();
  const add = (name, src) => {
    if (!name) return;
    const c = cands.get(name) || { name, srcs: [], hits: 0 };
    if (!c.srcs.includes(src)) c.srcs.push(src);
    c.hits++; cands.set(name, c);
  };
  for (const v of picks) for (const t of _nameTokens(v.name, exist)) add(t, 'ファイル名から');
  const folders = new Set();
  for (const v of picks) for (const n of [...(v.path || []), v.folderName]) if (n && n !== _GD_ROOT_NAME) folders.add(n);
  for (const f of folders) {
    add(exist(f), 'フォルダ名から');
    for (const t of f.split(/[\s　_＿]+/)) add(exist(t), 'フォルダ名から');
  }
  const list = [...cands.values()]
    .map(c => ({ ...c, n: counts.get(c.name) || 0 }))
    .sort((a, b) => ((b.n ? 100 : 0) + b.hits * 10) - ((a.n ? 100 : 0) + a.hits * 10))
    .slice(0, 4);
  const per = picks.map(v => _perFileCh(v.name, exist));
  const distinct = [...new Set(per.filter(Boolean))];
  const multi = picks.length >= 2 && distinct.length >= 2 && per.every(Boolean) ? distinct : null;
  return { list, multi, exist };
}
// 動画に入るチャンネル名・プレイリスト名。取り込みと画面の両方がここを読む。
function _chFor(rawName, exist) {
  if (!_chPer) return _gdVal('gd-channel');
  return _perFileCh(rawName, exist || _existIndex(_countBy(v => v.ch || v.channel)));
}
function _plFor(folderName) {
  if (_plMode === 'name') return _gdVal('gd-playlist');
  if (_plMode === 'none') return '';
  return folderName || '';
}

export function gdPlMode(mode) {
  if (!['folder', 'name', 'none'].includes(mode)) return;
  _plMode = mode;
  gdOptsSummary();
  if (mode === 'name' && !window.matchMedia?.('(pointer: coarse)').matches) document.getElementById('gd-playlist')?.focus();
}

function _setChPer(on) {
  const inp = document.getElementById('gd-channel');
  if (on === _chPer || !inp) return;
  _chPer = on;
  if (on) { _chSaved = inp.value; inp.value = ''; inp.disabled = true; inp.dataset.ph = inp.placeholder; inp.placeholder = 'ファイルごとに別々'; }
  else    { inp.disabled = false; inp.value = _chSaved; _chSaved = ''; if (inp.dataset.ph) inp.placeholder = inp.dataset.ph; }
}

function _sgHtml(attr, name, on, subs, cls) {
  return `<button type="button" class="gdp-sg${cls ? ' ' + cls : ''}" ${attr}="${_gdEsc(name)}" aria-pressed="${on ? 'true' : 'false'}">`
    + `<b data-user-text>${_gdEsc(name)}</b><small>${subs.map(x => `<span>${_gdEsc(x)}</span>`).join('・')}</small></button>`;
}

function _renderNames() {
  const chS = document.getElementById('gd-ch-sugg');
  const res = document.getElementById('gd-pl-result');
  if (!chS || !res) return;
  const picks = [..._pick.values()];
  if (!picks.length && _chPer) _setChPer(false);

  // ── チャンネル名の候補 ──
  const { list, multi } = picks.length ? _chCandidates() : { list: [], multi: null };
  if (!multi && _chPer) _setChPer(false);
  const chVal = _gdVal('gd-channel');
  let html = '';
  if (multi) html += `<button type="button" class="gdp-sg multi" data-chmulti="1" aria-pressed="${_chPer ? 'true' : 'false'}">`
    + `<b>ファイルごとに別々（${multi.length}人）</b><small data-user-text>${_gdEsc(multi.join('・'))}</small></button>`;
  html += list.map(c => _sgHtml('data-ch', c.name, !_chPer && chVal === c.name,
    [...c.srcs, c.n ? `既存 ${c.n}本` : '新規'])).join('');
  chS.innerHTML = html;
  const hint = document.getElementById('gd-ch-hint');
  if (hint) hint.textContent = _chPer ? '1本ずつ違うチャンネル名が入ります。「内訳」で確認できます。もう一度押すと解除。'
    : (html ? '候補を押すと入ります。空欄のままでも登録できます。' : '');
  if (!chS.dataset.bound) {
    chS.dataset.bound = '1';
    chS.addEventListener('click', e => {
      const b = e.target.closest('.gdp-sg'); if (!b) return;
      const inp = document.getElementById('gd-channel');
      if (b.dataset.chmulti) _setChPer(!_chPer);
      else { _setChPer(false); inp.value = inp.value.trim() === b.dataset.ch ? '' : b.dataset.ch; }
      gdOptsSummary();
    });
  }

  // ── プレイリスト ──
  document.querySelectorAll('#gd-pl-seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pl === _plMode)));
  const box = document.getElementById('gd-pl-namebox');
  if (box) box.style.display = _plMode === 'name' ? '' : 'none';
  const plCounts = _countBy(v => v.pl);
  const byFolder = new Map();
  for (const v of picks) byFolder.set(v.folderName, (byFolder.get(v.folderName) || 0) + 1);
  const pill = n => plCounts.has(n) ? '<span class="gdp-pill">既存に追加</span>' : '<span class="gdp-pill">新規</span>';
  const plS = document.getElementById('gd-pl-sugg');
  if (plS && _plMode === 'name') {
    const cur = _gdVal('gd-playlist');
    const folders = [...new Set([...byFolder.keys(), _browserCurrentName])].filter(n => n && n !== _GD_ROOT_NAME);
    const words = folders.join(' ').split(/[\s　_＿]+/).filter(w => w.length >= 2);
    const more = [...plCounts.keys()].filter(p => !folders.includes(p) && words.some(w => p.includes(w) || w.includes(p)));
    plS.innerHTML = [...folders.map(n => [n, 'フォルダ名']), ...more.map(n => [n, '既存プレイリスト'])].slice(0, 6)
      .map(([n, src]) => _sgHtml('data-plname', n, cur === n, plCounts.has(n) && src === 'フォルダ名' ? [src, '既存に追加'] : [src])).join('');
    if (!plS.dataset.bound) {
      plS.dataset.bound = '1';
      plS.addEventListener('click', e => {
        const b = e.target.closest('.gdp-sg'); if (!b) return;
        document.getElementById('gd-playlist').value = b.dataset.plname;
        gdOptsSummary();
      });
    }
  }
  if (_plMode === 'none') {
    res.innerHTML = '<span class="mute">プレイリストには入れません（あとから追加できます）</span>';
  } else if (_plMode === 'name') {
    const name = _gdVal('gd-playlist');
    res.innerHTML = !name ? '<span class="mute">名前を入れるか、候補を選んでください</span>'
      : `<div class="pl"><span>→</span><b data-user-text>${_gdEsc(name)}</b>${pill(name)}`
        + (picks.length ? `<span class="ct">${picks.length}本</span>` : '') + '</div>'
        + '<span class="mute">選んだ動画をすべてこの1つにまとめます</span>';
  } else if (!picks.length) {
    res.innerHTML = '<span class="mute">動画が入っているフォルダの名前が、そのままプレイリスト名になります</span>';
  } else {
    const rows = [...byFolder];
    res.innerHTML = (rows.length > 1 ? `<span class="mute">${rows.length}つのプレイリストに分かれます</span>` : '')
      + rows.slice(0, 8).map(([n, c]) =>
        `<div class="pl"><span>→</span><b data-user-text>${_gdEsc(n)}</b>${pill(n)}<span class="ct">${c}本</span></div>`).join('')
      + (rows.length > 8 ? `<span class="mute">ほか ${rows.length - 8}件</span>` : '');
  }
  gdRenderDrawer();
}

// 内訳。取り込まれる「実際のタイトル」を出すので、除去文字列の効きもここで確認できる。
export function gdRenderDrawer() {
  const d = document.getElementById('gd-drawer');
  if (!d || d.style.display === 'none') return;
  const strip = document.getElementById('gd-strip-suffix')?.value || '';
  if (!_pick.size) { d.innerHTML = ''; return; }
  // 📁 は実際に入るプレイリスト名（決め方で変わる）。チャンネル名が入るなら後ろに出す。
  const exist = _chPer ? _existIndex(_countBy(x => x.ch || x.channel)) : null;
  d.innerHTML = [..._pick.values()].map(v => {
    const pl = _plFor(v.folderName), ch = _chFor(v.name, exist);
    return `
    <div class="gdp-drow">
      ${pl ? `<span data-user-text style="color:var(--text3);flex-shrink:0;max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">📁 ${_gdEsc(pl)} /</span>` : ''}
      <span class="n">${_gdEsc(cleanTitle(v.name, strip))}</span>
      ${ch ? `<span class="gdp-pill" data-user-text style="max-width:30%;overflow:hidden;text-overflow:ellipsis">${_gdEsc(ch)}</span>` : ''}
      <button class="gdp-x" data-unpick="${_gdEsc(v.id)}" title="選択から外す">×</button>
    </div>`; }).join('');
  d.querySelectorAll('[data-unpick]').forEach(b =>
    b.addEventListener('click', () => { _pick.delete(b.dataset.unpick); _refresh(); }));
}

function _renderSelBar() {
  const n = _pick.size;
  const bar = document.getElementById('gd-selbar');
  const btn = document.getElementById('gd-import-btn');
  if (bar) bar.style.display = n ? '' : 'none';
  if (!n) {
    const d = document.getElementById('gd-drawer');
    if (d) d.style.display = 'none';
    const db = document.getElementById('gd-drawer-btn');
    if (db) db.textContent = '内訳';
    if (btn) { btn.disabled = true; btn.textContent = '取り込む'; }
    _renderNames();
    return;
  }
  _autoDetectStrip();
  const mins = Math.round([..._pick.values()].reduce((s, v) => s + (v.duration || 0), 0) / 60);
  const cnt = document.getElementById('gd-selcount');
  const sub = document.getElementById('gd-selsub');
  if (cnt) cnt.textContent = `選択中 ${n}本`;
  if (sub) sub.textContent = mins >= 60 ? `合計 ${Math.floor(mins / 60)}時間${mins % 60}分` : `合計 ${mins}分`;
  if (btn) { btn.disabled = false; btn.textContent = `${n}本を取り込む`; }
  _renderNames();      // 候補と結果（中で内訳も描き直す）
}

// フォルダ丸ごとの選択。中身はここで初めて走査する（一覧の描画では走査しない）。
async function _togglePickFolder(f) {
  const cb = document.querySelector(`.gdp-cb[data-kind="folder"][data-id="${CSS.escape(f.id)}"]`);
  if (cb) { cb.disabled = true; }
  try {
    const tree = await scanFolder(f.id, f.name, 0);
    const list = [];
    (function walk(node) {
      node.videos.forEach(v => list.push({ v, folderName: node.name }));
      node.folders.forEach(walk);
    })(tree);
    _folderCount.set(f.id, list.length);
    const usable = list.filter(x => !(window.videos || []).some(y => y.id === 'gd-' + x.v.id));
    // 取り込み可能なものだけ覚える。取込済みを含めると永遠に'all'にならない
    _folderScan.set(f.id, usable.map(x => ({ id: x.v.id, folderName: x.folderName })));
    const allOn = usable.length > 0 && usable.every(x => _pick.has(x.v.id));
    if (allOn) usable.forEach(x => _pick.delete(x.v.id));
    else       usable.forEach(x => _pickAdd(x.v, x.folderName, _curAncestors().concat(f.id), [f.name]));
    if (!usable.length) window.toast?.('このフォルダに取り込める動画がありません');
  } catch (e) {
    console.error('folder pick error:', e);
    window.toast?.('フォルダの読み込みに失敗しました');
  } finally {
    if (cb) cb.disabled = false;
    _refresh();
  }
}

// 今表示しているフォルダの中身。チェックのたびにDriveを叩き直さないよう持っておく。
let _curFolders = [], _curVideos = [];

// 取得せずに描き直す。チェック操作・除去文字列の変更はこれで足りる。
function _paintList() {
  const listEl = document.getElementById('gd-browser-list');
  if (!listEl) return;
  const favs   = _loadFavs();
  const favIds = new Set(favs.map(f => f.id));
  let html = '';

  if (_browserStack.length === 0 && favs.length > 0) {
    html += `<div class="gdp-grouphd" style="color:var(--gold)">★ お気に入り</div>`;
    html += favs.map(f => _folderItemHtml(f, true, _folderState(f.id), _folderCount.get(f.id))).join('');
    html += `<div class="gdp-grouphd">全フォルダ</div>`;
  }

  if (!_curFolders.length && !_curVideos.length) {
    html += '<div class="gdp-empty">このフォルダは空です</div>';
  } else {
    html += _curFolders.map(f =>
      _folderItemHtml(f, favIds.has(f.id), _folderState(f.id), _folderCount.get(f.id))).join('');
    if (_curVideos.length) {
      const usable = _curVideos.filter(v => !(window.videos || []).some(x => x.id === 'gd-' + v.id));
      const allOn  = usable.length > 0 && usable.every(v => _pick.has(v.id));
      html += `<div class="gdp-grouphd" style="display:flex;align-items:center;gap:8px">
        <span>このフォルダの動画</span>
        ${usable.length ? `<button class="gdp-link" id="gd-allhere" style="margin-left:auto;text-transform:none"
          >${allOn ? 'すべてのチェックを外す' : 'すべてにチェックを入れる'}</button>` : ''}
      </div>`;
      html += _curVideos.map(_videoItemHtml).join('');
    }
  }
  listEl.innerHTML = html;
  // 一部だけ選んだフォルダは「半端な状態」で見せる（属性では表現できない）
  listEl.querySelectorAll('.gdp-cb[data-kind="folder"]').forEach(cb => {
    if (_folderState(cb.dataset.id) === 'part') cb.indeterminate = true;
  });
  listEl.querySelector('#gd-allhere')?.addEventListener('click', () => {
    const usable = _curVideos.filter(v => !(window.videos || []).some(x => x.id === 'gd-' + v.id));
    const allOn  = usable.length > 0 && usable.every(v => _pick.has(v.id));
    if (allOn) usable.forEach(v => _pick.delete(v.id));
    else       usable.forEach(v => _pickAdd(v, _browserCurrentName));
    _refresh();
  });
  _bindRows(listEl, _curFolders, _curVideos);
}

// 選択まわりと一覧をまとめて描き直す（Driveは叩かない）
function _refresh() { _renderSelBar(); _paintList(); }

async function _browserRender() {
  const crumbEl = document.getElementById('gd-crumbs');
  const upBtn   = document.getElementById('gd-up');
  const listEl  = document.getElementById('gd-browser-list');

  // パンくず（ルート → 現在地）
  if (crumbEl) {
    const crumbs = [..._browserStack, { id: _browserCurrentId, name: _browserCurrentName }];
    crumbEl.innerHTML = crumbs.map((c, i) =>
      `${i ? '<span class="gdp-sep">›</span>' : ''}<button class="gdp-crumb" data-jump="${i}"
        ${i === crumbs.length - 1 ? 'aria-current="page"' : ''}>${_gdEsc(c.name)}</button>`).join('');
    crumbEl.querySelectorAll('[data-jump]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.jump);
      if (i >= _browserStack.length) return;          // 現在地は押しても何もしない
      gdBrowserJump(i);
    }));
  }
  if (upBtn) upBtn.disabled = _browserStack.length === 0;

  if (listEl) listEl.innerHTML = '<div class="gdp-empty">読み込み中...</div>';
  _renderSelBar();

  try {
    // ショートカットを実体に直してから振り分ける。スキャンと同じ判定にしておかないと、
    // 一覧に出ないのに取り込まれる（逆も）といった食い違いが起きる。
    const files = (await listFolder(_browserCurrentId)).map(_gdResolveShortcut);
    _curFolders = files.filter(f => f.mimeType === GD_FOLDER_MIME);
    _curVideos  = files.filter(_isVideoFile).map(f => ({
      id: f.id, name: f.name,
      duration: f.videoMediaMetadata?.durationMillis
        ? Math.round(Number(f.videoMediaMetadata.durationMillis) / 1000) : 0,
      thumbnailLink: f.thumbnailLink || '',
    }));
    _refresh();
  } catch(e) {
    console.error('browse error:', e);
    if (listEl) listEl.innerHTML = '<div class="gdp-empty" style="color:#e74c3c">読み込みに失敗しました</div>';
  }
}

function _bindRows(listEl, folders, videos) {
  const byId = new Map([...folders, ...videos].map(x => [x.id, x]));

  listEl.querySelectorAll('.gdp-row').forEach(row => {
    const kind = row.dataset.kind, id = row.dataset.id;
    const item = byId.get(id) || { id, name: row.querySelector('.nm')?.textContent || '' };
    const cb   = row.querySelector('.gdp-cb');

    if (kind === 'folder') {
      // 行＝中に入る、チェック＝中身を丸ごと選ぶ
      const enter = () => gdBrowserEnter(item.id, item.name);
      row.addEventListener('click', e => {
        if (e.target.closest('.gdp-cb') || e.target.closest('[data-fav]')) return;
        enter();
      });
      row.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); enter(); }
      });
      cb?.addEventListener('click', e => { e.stopPropagation(); _togglePickFolder(item); });
      row.querySelector('[data-fav]')?.addEventListener('click', e => {
        e.stopPropagation();
        gdFavToggle(item.id, item.name);
      });
    } else {
      if (cb?.disabled) return;                       // 取込済
      const flip = () => {
        if (_pick.has(id)) _pick.delete(id);
        else _pickAdd(item, _browserCurrentName);
        _refresh();
      };
      row.addEventListener('click', e => { if (!e.target.closest('.gdp-cb')) flip(); });
      cb?.addEventListener('click', e => { e.stopPropagation(); flip(); });
      row.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); }
      });
    }
  });
}

export function gdBrowserEnter(folderId, folderName) {
  _browserStack.push({ id: _browserCurrentId, name: _browserCurrentName });
  _browserCurrentId   = folderId;
  _browserCurrentName = folderName;
  _browserRender();
}

export function gdUp() {
  if (!_browserStack.length) return;
  const prev = _browserStack.pop();
  _browserCurrentId   = prev.id;
  _browserCurrentName = prev.name;
  _browserRender();
}

export function gdBrowserJump(index) {
  const target = _browserStack[index];
  if (!target) return;
  _browserStack       = _browserStack.slice(0, index);
  _browserCurrentId   = target.id;
  _browserCurrentName = target.name;
  _browserRender();
}

// 選んだものを取り込む。ここから先は従来と同じ経路を通す
// （選択の見た目だけ変えて、登録処理そのものは作り変えない）。
export function gdDoImport() {
  if (!_pick.size) return;
  // 「名前を指定」なのに名前が無いまま取り込むと、黙ってプレイリストなしになる。止めて知らせる。
  if (_plMode === 'name' && !_gdVal('gd-playlist')) {
    window.toast?.('プレイリスト名を入れるか、「フォルダ名」「入れない」を選んでください');
    document.getElementById('gd-playlist')?.focus();
    return;
  }
  // 隠し領域にはフォルダごとに展開する。実際に入るプレイリスト名は gdImport が _plFor で決める
  const byFolder = new Map();
  for (const v of _pick.values()) {
    if (!byFolder.has(v.folderName)) byFolder.set(v.folderName, []);
    byFolder.get(v.folderName).push(v);
  }
  _scannedTree = {
    id: 'picked', name: _browserCurrentName, videos: [],
    folders: [...byFolder].map(([name, vids]) => ({ id: 'g-' + name, name, videos: vids, folders: [] })),
  };
  gdRenderFileList();          // 隠し領域に従来どおりのチェックボックスを展開する
  gdImport();                  // 実際の登録は既存の処理をそのまま使う
  _pick.clear();
}

// ── UI: ファイルリスト描画 ──
export function gdRenderFileList() {
  if (!_scannedTree) return;
  const stripSuffix = document.getElementById('gd-strip-suffix')?.value || '';
  const hideQR      = document.getElementById('gd-hide-qr')?.checked;
  const flat        = flattenTree(_scannedTree, stripSuffix);

  // フォルダごとにグループ化
  const groups = new Map();
  for (const item of flat) {
    if (hideQR && item.isQR) continue;
    if (!groups.has(item.folderName)) groups.set(item.folderName, []);
    groups.get(item.folderName).push(item);
  }

  let html = '';
  const isRootOnly = _scannedTree.folders.length === 0;
  for (const [folder, items] of groups) {
    html += `<div style="margin-bottom:10px">`;
    if (!isRootOnly) {
      html += `<div style="font-size:10px;font-weight:700;color:var(--text3);padding:4px 0 3px;letter-spacing:.04em">📁 ${folder}</div>`;
    }
    for (const item of items) {
      const newId = 'gd-' + item.id;
      const done  = (window.videos || []).some(v => v.id === newId);
      html += `<label style="display:flex;align-items:center;gap:8px;padding:5px 4px;border-radius:6px;cursor:pointer;${done ? 'opacity:.45' : ''}">
        <input type="checkbox" class="gd-vid-cb"
          data-id="${item.id}"
          data-title="${item.title.replace(/"/g, '&quot;')}"
          data-raw="${_gdEsc(item.rawName || '')}"
          data-folder="${item.folderName.replace(/"/g, '&quot;')}"
          data-isqr="${item.isQR}"
          data-duration="${item.duration || 0}"
          data-thumb="${(item.thumbnailLink || '').replace(/"/g, '&quot;')}"
          ${done ? 'disabled checked' : 'checked'}
          style="accent-color:var(--accent);width:14px;height:14px;flex-shrink:0"
          onchange="gdUpdateCount()">
        ${item.isQR ? '<span style="font-size:9px;background:#f0ad4e22;color:#f0ad4e;border:1px solid #f0ad4e55;border-radius:4px;padding:1px 4px;flex-shrink:0">QR</span>' : ''}
        <span style="font-size:12px;color:var(--text);line-height:1.3">${item.title}</span>
        ${done ? '<span style="font-size:9px;color:var(--text3);margin-left:auto;flex-shrink:0">取込済</span>' : ''}
      </label>`;
    }
    html += `</div>`;
  }
  const container = document.getElementById('gd-file-list');
  if (container) container.innerHTML = html || '<div style="font-size:12px;color:var(--text3);padding:12px">動画ファイルが見つかりませんでした</div>';
  gdUpdateCount();
}

export function gdUpdateCount() {
  const all     = document.querySelectorAll('#gd-file-list .gd-vid-cb:not([disabled])');
  const checked = document.querySelectorAll('#gd-file-list .gd-vid-cb:not([disabled]):checked');
  const el = document.getElementById('gd-sel-count');
  if (el) el.textContent = `${checked.length} / ${all.length} 本選択`;
}



// ── サムネイルを Firebase Storage にアップロード ──
async function _uploadThumbToStorage(fileId, thumbnailLink) {
  if (!thumbnailLink || !firebase?.storage) return '';
  try {
    // lh3はCORSブロックするのでVercel APIプロキシ経由で取得
    const token = _token || '';
    const proxyUrl = `/api/thumb-proxy?url=${encodeURIComponent(thumbnailLink)}&token=${encodeURIComponent(token)}`;
    const res = await fetch(proxyUrl);
    if (!res.ok) return '';
    const blob = await res.blob();
    const uid = firebase.auth().currentUser?.uid;
    if (!uid) return '';
    const path = `thumbnails/${uid}/gd-${fileId}.jpg`;
    const ref = firebase.storage().ref(path);
    await ref.put(blob, { contentType: blob.type || 'image/jpeg' });
    return await ref.getDownloadURL();
  } catch (e) {
    console.warn('Thumb upload failed:', fileId, e);
    return '';
  }
}

// ── 取り込み実行 ──
export async function gdImport() {
  const checks = document.querySelectorAll('#gd-file-list .gd-vid-cb:not([disabled]):checked');
  if (!checks.length) { window.toast?.('動画を選択してください'); return; }

  // チャンネル名・プレイリスト名は、画面の「結果」「内訳」と同じ関数で決める（v53.171）
  const exist = _chPer ? _existIndex(_countBy(v => v.ch || v.channel)) : null;

  document.getElementById('yt-import-ov')?.classList.remove('open');

  let added = 0;
  const newIds = [];
  const thumbJobs = []; // { video, fileId, thumbnailLink }
  checks.forEach(cb => {
    const fileId = cb.dataset.id;
    const newId  = 'gd-' + fileId;
    if ((window.videos || []).find(v => v.id === newId)) return;
    window.videos = window.videos || [];
    const channel  = _chFor(cb.dataset.raw || cb.dataset.title, exist);
    const playlist = _plFor(cb.dataset.folder);
    const v = {
      id:       newId,
      pt:       'gdrive',
      title:    cb.dataset.title,
      channel:  channel,
      ch:       channel,
      pl:       playlist,
      thumb:    '',
      addedAt:  new Date().toISOString().slice(0, 10),
      watched:  false,
      prio:     'そのうち', shared: 0, archived: false, memo: '', ai: '',
      isQR:     cb.dataset.isqr === 'true',
      duration: parseInt(cb.dataset.duration) || 0,
      // 取り込み画面で選んだタグ。選んでいなければ空（推測しない・v52.814）
      ...(window.itagGetTagsFor
        ? window.itagGetTagsFor(newId, cb.dataset.title, playlist, channel)
        : { tb: [], cat: [], pos: [], tags: [] }),
    };
    window.videos.push(v);
    newIds.push(newId);
    added++;
    const tl = cb.dataset.thumb;
    if (tl) v.thumb = tl; // thumbnailLinkを直接保存（Firebase不要）
    else thumbJobs.push({ video: v, fileId }); // null→後でトリガー
  });

  if (window.AF) window.AF();
  await window.saveUserData?.();
  window.toast?.(`✅ ${added}本の動画を追加しました`);


  // サムネイルをバックグラウンドでFirebase Storageにアップロード
  if (thumbJobs.length) {
    _uploadThumbsBatch(thumbJobs);
  }
}

async function _uploadThumbsBatch(jobs) {
  let done = 0;
  // 5件ずつ並列処理
  for (let i = 0; i < jobs.length; i += 5) {
    const batch = jobs.slice(i, i + 5);
    await Promise.allSettled(batch.map(async ({ video, fileId, thumbnailLink }) => {
      const url = await _uploadThumbToStorage(fileId, thumbnailLink);
      if (url) {
        video.thumb = url;
        done++;
      }
    }));
  }
  if (done > 0) {
    await window.saveUserData?.();
    window.AF?.();
    window.toast?.(`🖼 ${done}本のサムネイルを保存しました`);
  }
}


// ── 既存GDrive動画のサムネイル補完（Firebase不要・thumbnailLink直接保存）──
export async function fetchMissingGdThumbnails() {
  if (!_token) {
    const cached = _loadCachedToken();
    if (cached) { _token = cached; } else { return; }
  }
  // v.thumbが空・firebasestorage・lh3（期限切れ）のものが対象
  const missing = (window.videos || []).filter(v =>
    v.pt === 'gdrive' && v.id &&
    (!v.thumb || v.thumb.includes('firebasestorage') || v.thumb.includes('lh3.googleusercontent.com'))
  );
  if (!missing.length) return;

  let done = 0;

  for (let i = 0; i < missing.length; i += 10) {
    const batch = missing.slice(i, i + 10);
    await Promise.allSettled(batch.map(async (v) => {
      const fileId = v.id.replace(/^gd-/, '');
      try {
        const data = await driveGet(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=thumbnailLink`);
        if (data.thumbnailLink) {
          v.thumb = `https://drive.google.com/thumbnail?id=${fileId}&sz=w320`;
          done++;
        }
      } catch(e) { /* skip */ }
    }));
  }

  if (done > 0) {
    await window.saveUserData?.();
    window.AF?.();
  }

  // thumbnailLink=null → Googleにサムネなし。できることはない
}
window.fetchMissingGdThumbnails = fetchMissingGdThumbnails;

// ── 取込ハブの出口 ──────────────────────────────────────
// シートは画面をほぼ覆う（margin 12px）ので、外側を押して閉じる余白がほとんど無い。
// 小さい端末では各タブ下部のキャンセルも画面外に出てしまい、逃げ場が無くなる。
// 出口は1か所にまとめる（× / 外側 / Escape / 各タブのキャンセル）。
export function closeImportHub() {
  const ov = document.getElementById('yt-import-ov');
  if (!ov || !ov.classList.contains('open')) return;
  ov.classList.remove('open');
  // 端末アップロードは閉じても裏で続く。黙って消えると止まったと思われる。
  if (window.gduIsRunning?.()) {
    window.toast?.('取り込みは続いています。もう一度開くと進み具合が見られます', 6000);
  }
}
window.closeImportHub = closeImportHub;

// Escape でも出られる。開いている絞り込みがあればそちらを先に閉じる。
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const ov = document.getElementById('yt-import-ov');
  if (!ov || !ov.classList.contains('open')) return;
  const dd = [...ov.querySelectorAll('.vp-dd')].find(d => d.style.display !== 'none');
  if (dd) { dd.style.display = 'none'; return; }
  closeImportHub();
});

// ── Google Drive ファイルのタイトルを変更 ──
export async function renameGdFile(fileId, newName) {
  const token = await ensureDriveToken();
  if (!token) throw new Error('Drive token unavailable');
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify({ name: newName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Drive API error ${res.status}`);
  }
  return res.json();
}

// ── GDrive のチャンネル名／プレイリスト名の「▼ 既存」──
// 中身は gd-upload.js の DD に一本化した（'gdch' / 'gdpl'）。
// 同じ仕掛けを2か所に書いていたせいで、引用符入りの名前で壊れる直しが
// 片方にしか当たっていなかった。index.html からは gduDdOpen/gduDdFilter を直接呼ぶ。
