// ═══ 手で選んだリストに、あとから動画を足す・外す（v53.098）═══
// 使い方: node tools/cv-add-check.mjs
// オーナー「既存のカスタムリスト(固定型)にあとから個別で動画を追加できるようにしたい」→ 入口は全部（A・B・C）。
//   A 開いているリストの「＋ 動画」（サイドパネル・リストの窓の「編集」）→ クイック追加の窓（タイトル・チャンネルで検索・最近見た）
//   B 動画パネルの ⚙ の「リストに追加」→ 手で選んだリストを並べ、押すたびに入れる／外す
//   C まとめて選択のバーの「📋 リストに追加」→ 選んだ動画を足すだけ（外さない）
// 決まり: 書くのはそのリストの videoIds だけ・足すのは未登録の id だけ（重ならない）・条件で作ったリストは対象外・
// 取り消しは「その操作で足した／外した id」だけを逆にする（その後の変更は消さない）・動画のデータは1文字も変えない。
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8287;
setTimeout(() => { console.log('⏱ 打ち切り'); process.exit(3); }, 1500000).unref?.();
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, {'Content-Type': MIME[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const CLOUD = {};
async function mkCtx(){ const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, locale: 'ja-JP' });
await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => r.abort());
await ctx.exposeFunction('__fsAll', () => JSON.stringify(CLOUD));
await ctx.exposeFunction('__fsPut', (p, d) => { if (d === null) delete CLOUD[p]; else CLOUD[p] = JSON.parse(d); });
// 本物の Firestore と同じく、1回の書き込み（arrayUnion 等の合成も）を割り込み無しで行う
await ctx.exposeFunction('__fsSet', (p, dj, merge) => { const d = JSON.parse(dj); const cur = (merge && CLOUD[p]) || {}; const out = { ...cur };
  for (const [k, v] of Object.entries(d)) {
    if (v && v.__au) out[k] = [...new Set([...(cur[k]||[]), ...v.__au])];
    else if (v && v.__ar) out[k] = (cur[k]||[]).filter(x => !v.__ar.includes(x));
    else out[k] = v; }
  CLOUD[p] = out; });
// 本物と同じく、無い文書の update は not-found。'a.b' は入れ子の1つの欄だけを置き換える
await ctx.exposeFunction('__fsUpdate', (p, dj) => { if (!CLOUD[p]) return 'not-found'; const d = JSON.parse(dj); const out = JSON.parse(JSON.stringify(CLOUD[p]));
  for (const [k, v] of Object.entries(d)) { const ks = k.split('.'); let o = out; for (const x of ks.slice(0, -1)) { if (!o[x] || typeof o[x] !== 'object') o[x] = {}; o = o[x]; } o[ks[ks.length - 1]] = v; }
  CLOUD[p] = out; return ''; });
return ctx; }

const VIEWS = [
  { id:'DT', label:'条件・表', saveMode:'dynamic', viewType:'table', videoIds:[], filterConditions:{ ch:['C1'] }, columns:[], rowData:{} },
  { id:'DC', label:'条件・カード', saveMode:'dynamic', viewType:'card', videoIds:[], filterConditions:{ pl:['P1','P2'], tech:['T1'] }, columns:[], rowData:{} },
  { id:'ST', label:'手動・表', saveMode:'static', viewType:'table', videoIds:['v1','v2','v3','v4','v6','v9','v12','v15','v24'], columns:[], rowData:{} },
  { id:'DW', label:'語で作ったリスト', saveMode:'dynamic', viewType:'table', videoIds:null, filterConditions:{}, searchQuery:'beta', columns:[], rowData:{} },
  { id:'DN', label:'条件なし', saveMode:'dynamic', viewType:'table', videoIds:null, filterConditions:null, columns:[], rowData:{} },
  { id:'DWC', label:'語・カード', saveMode:'dynamic', viewType:'card', videoIds:null, filterConditions:{ ch:['C2'] }, searchQuery:'alpha', columns:[], rowData:{} },
  { id:'SC', label:'手動・カード', saveMode:'static', viewType:'card', videoIds:['v2','v5','v8','v11','v14','v17','v20','v23'], columns:[], rowData:{} },
];
const VIDEOS = [{"id": "v1", "title": "vid1", "channel": "C2", "pl": "P2", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-02", "bookmarks": [{"time": 1, "label": "b"}]}, {"id": "v2", "title": "vid2", "channel": "C1", "pl": "P3", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-03", "memo": "m"}, {"id": "v3", "title": "alpha vid3", "channel": "C2", "pl": "P1", "tb": ["ボトム"], "tags": [], "pt": "youtube", "watched": false, "addedAt": "2026-01-04"}, {"id": "v4", "title": "beta vid4", "channel": "C1", "pl": "P2", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-05"}, {"id": "v5", "title": "vid5", "channel": "C2", "pl": "P3", "tb": [], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-06", "bookmarks": [{"time": 1, "label": "b"}]}, {"id": "v6", "title": "alpha vid6", "channel": "C1", "pl": "P1", "tb": ["トップ"], "tags": [], "pt": "youtube", "watched": true, "addedAt": "2026-01-07"}, {"id": "v7", "title": "vid7", "channel": "C2", "pl": "P2", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-08", "memo": "m"}, {"id": "v8", "title": "beta vid8", "channel": "C1", "pl": "P3", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-09"}, {"id": "v9", "title": "alpha vid9", "channel": "C2", "pl": "P1", "tb": ["ボトム"], "tags": [], "pt": "youtube", "watched": false, "addedAt": "2026-01-10", "bookmarks": [{"time": 1, "label": "b"}]}, {"id": "v10", "title": "vid10", "channel": "C1", "pl": "P2", "tb": [], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-11"}, {"id": "v11", "title": "vid11", "channel": "C2", "pl": "P3", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-12"}, {"id": "v12", "title": "alpha beta vid12", "channel": "C1", "pl": "P1", "tb": ["トップ"], "tags": [], "pt": "youtube", "watched": true, "addedAt": "2026-01-13", "memo": "m"}, {"id": "v13", "title": "vid13", "channel": "C2", "pl": "P2", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-14", "bookmarks": [{"time": 1, "label": "b"}]}, {"id": "v14", "title": "vid14", "channel": "C1", "pl": "P3", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-15"}, {"id": "v15", "title": "alpha vid15", "channel": "C2", "pl": "P1", "tb": [], "tags": [], "pt": "youtube", "watched": false, "addedAt": "2026-01-16"}, {"id": "v16", "title": "beta vid16", "channel": "C1", "pl": "P2", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-17"}, {"id": "v17", "title": "vid17", "channel": "C2", "pl": "P3", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-18", "bookmarks": [{"time": 1, "label": "b"}], "memo": "m"}, {"id": "v18", "title": "alpha vid18", "channel": "C1", "pl": "P1", "tb": ["トップ"], "tags": [], "pt": "youtube", "watched": true, "addedAt": "2026-01-19"}, {"id": "v19", "title": "vid19", "channel": "C2", "pl": "P2", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-20"}, {"id": "v20", "title": "beta vid20", "channel": "C1", "pl": "P3", "tb": [], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-21"}, {"id": "v21", "title": "alpha vid21", "channel": "C2", "pl": "P1", "tb": ["ボトム"], "tags": [], "pt": "youtube", "watched": false, "addedAt": "2026-01-22", "bookmarks": [{"time": 1, "label": "b"}]}, {"id": "v22", "title": "vid22", "channel": "C1", "pl": "P2", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-23", "memo": "m"}, {"id": "v23", "title": "vid23", "channel": "C2", "pl": "P3", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-24"}, {"id": "v24", "title": "alpha beta vid24", "channel": "C1", "pl": "P1", "tb": ["トップ"], "tags": [], "pt": "youtube", "watched": true, "addedAt": "2026-01-25", "archived": true}];
const SEED = { 'users/u1/data/settings': { customViews: VIEWS, updatedAt:'2026-09-01' },
  
  'users/u1/videos.json': { videos:[{"id": "v1", "title": "vid1", "channel": "C2", "pl": "P2", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-02", "bookmarks": [{"time": 1, "label": "b"}]}, {"id": "v2", "title": "vid2", "channel": "C1", "pl": "P3", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-03", "memo": "m"}, {"id": "v3", "title": "alpha vid3", "channel": "C2", "pl": "P1", "tb": ["ボトム"], "tags": [], "pt": "youtube", "watched": false, "addedAt": "2026-01-04"}, {"id": "v4", "title": "beta vid4", "channel": "C1", "pl": "P2", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-05"}, {"id": "v5", "title": "vid5", "channel": "C2", "pl": "P3", "tb": [], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-06", "bookmarks": [{"time": 1, "label": "b"}]}, {"id": "v6", "title": "alpha vid6", "channel": "C1", "pl": "P1", "tb": ["トップ"], "tags": [], "pt": "youtube", "watched": true, "addedAt": "2026-01-07"}, {"id": "v7", "title": "vid7", "channel": "C2", "pl": "P2", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-08", "memo": "m"}, {"id": "v8", "title": "beta vid8", "channel": "C1", "pl": "P3", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-09"}, {"id": "v9", "title": "alpha vid9", "channel": "C2", "pl": "P1", "tb": ["ボトム"], "tags": [], "pt": "youtube", "watched": false, "addedAt": "2026-01-10", "bookmarks": [{"time": 1, "label": "b"}]}, {"id": "v10", "title": "vid10", "channel": "C1", "pl": "P2", "tb": [], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-11"}, {"id": "v11", "title": "vid11", "channel": "C2", "pl": "P3", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-12"}, {"id": "v12", "title": "alpha beta vid12", "channel": "C1", "pl": "P1", "tb": ["トップ"], "tags": [], "pt": "youtube", "watched": true, "addedAt": "2026-01-13", "memo": "m"}, {"id": "v13", "title": "vid13", "channel": "C2", "pl": "P2", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-14", "bookmarks": [{"time": 1, "label": "b"}]}, {"id": "v14", "title": "vid14", "channel": "C1", "pl": "P3", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-15"}, {"id": "v15", "title": "alpha vid15", "channel": "C2", "pl": "P1", "tb": [], "tags": [], "pt": "youtube", "watched": false, "addedAt": "2026-01-16"}, {"id": "v16", "title": "beta vid16", "channel": "C1", "pl": "P2", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-17"}, {"id": "v17", "title": "vid17", "channel": "C2", "pl": "P3", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-18", "bookmarks": [{"time": 1, "label": "b"}], "memo": "m"}, {"id": "v18", "title": "alpha vid18", "channel": "C1", "pl": "P1", "tb": ["トップ"], "tags": [], "pt": "youtube", "watched": true, "addedAt": "2026-01-19"}, {"id": "v19", "title": "vid19", "channel": "C2", "pl": "P2", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-20"}, {"id": "v20", "title": "beta vid20", "channel": "C1", "pl": "P3", "tb": [], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-21"}, {"id": "v21", "title": "alpha vid21", "channel": "C2", "pl": "P1", "tb": ["ボトム"], "tags": [], "pt": "youtube", "watched": false, "addedAt": "2026-01-22", "bookmarks": [{"time": 1, "label": "b"}]}, {"id": "v22", "title": "vid22", "channel": "C1", "pl": "P2", "tb": ["トップ"], "tags": ["T1"], "pt": "youtube", "watched": true, "addedAt": "2026-01-23", "memo": "m"}, {"id": "v23", "title": "vid23", "channel": "C2", "pl": "P3", "tb": ["ボトム"], "tags": ["T2"], "pt": "youtube", "watched": false, "addedAt": "2026-01-24"}, {"id": "v24", "title": "alpha beta vid24", "channel": "C1", "pl": "P1", "tb": ["トップ"], "tags": [], "pt": "youtube", "watched": true, "addedAt": "2026-01-25", "archived": true}], updatedAt:'x' } };
const INIT = seed => {
  const K = '__fs';
  const all = async () => JSON.parse(await window.__fsAll());
  const put = async (p, d) => { await window.__fsPut(p, d === undefined ? null : JSON.stringify(d)); };
  window.__fsLog = [];
  const doc = p => ({
    get: async () => { if (window.__cvfFail && /cvFilters$/.test(p)) throw new Error('読めない'); const d = (await all())[p]; return { exists: d !== undefined, data: () => d && JSON.parse(JSON.stringify(d)), metadata:{} }; },
    set: async (d, opt) => { await window.__fsSet(p, JSON.stringify(d), !!(opt && opt.merge)); },
    update: async d => { const r = await window.__fsUpdate(p, JSON.stringify(d)); if (r === 'not-found') { const e = new Error('No document to update'); e.code = 'not-found'; throw e; } },
    delete: async () => { await put(p, undefined); },
    onSnapshot: (cb) => { let last, on = true;
      const tick = async () => { if (!on) return; const d = (await all())[p]; const j = JSON.stringify(d);
        if (j !== last) { last = j; try { cb({ exists: d !== undefined, data: () => d && JSON.parse(j), metadata: { hasPendingWrites: false } }); } catch (e) {} }
        setTimeout(tick, 300); };
      tick(); return () => { on = false; }; },
    collection: c => col(p + '/' + c),
  });
  const col = p => ({ doc: id => doc(p + '/' + id), get: async () => ({ docs: [], empty: true, forEach(){} }), where: () => col(p), orderBy: () => col(p), limit: () => col(p) });
  const fsFn = () => ({ settings: () => {}, collection: c => col(c), doc: p => doc(p), enablePersistence: async () => {} });
  fsFn.FieldValue = { arrayUnion: (...a) => ({ __au: a }), arrayRemove: (...a) => ({ __ar: a }), serverTimestamp: () => 0, delete: () => null };
  const user = { uid:'u1', email:'okujournal@gmail.com', displayName:'H', getIdToken: async () => 't' };
  const authFn = () => ({ onAuthStateChanged: cb => { setTimeout(() => cb(user), 50); return () => {}; }, currentUser: user, setPersistence: async () => {},
    getRedirectResult: async () => ({}), signOut: async () => {} });
  authFn.GoogleAuthProvider = function () { this.addScope = () => {}; this.setCustomParameters = () => {}; };
  authFn.Auth = { Persistence: { LOCAL: 'local' } };
  const sref = p => ({ child: c => sref(p + '/' + c),
    getDownloadURL: async () => { const d = (await all())[p]; if (!d) { const e = new Error('nf'); e.code = 'storage/object-not-found'; throw e; } return 'data:application/json,' + encodeURIComponent(JSON.stringify(d)); },
    getMetadata: async () => ({ size: 1, customMetadata: {} }),
    put: async blob => { await put(p, JSON.parse(await blob.text())); return {}; } });
  window.firebase = { initializeApp: () => {}, auth: authFn, firestore: fsFn, storage: () => ({ ref: p => sref(p || '') }), apps: [] };
  localStorage.setItem('wk_lang','ja');
};


Object.assign(CLOUD, JSON.parse(JSON.stringify(SEED)));
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (!ok && d ? '  → ' + String(d).slice(0, 300) : '')); if (!ok) fail++; };
async function newCtx() { const ctx = await mkCtx(); await ctx.addInitScript(INIT, SEED); return ctx; }
async function open(ctx) { const pg = await ctx.newPage(); pg.on('dialog', d => d.accept());
  await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(4500); return pg; }
const reload = async pg => { await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(4500); };
const views = pg => pg.evaluate(() => (window._cvViews || []).map(v => ({ id: v.id, label: v.label, ids: v.videoIds, fc: v.filterConditions, vt: v.viewType })));
const get = (arr, id) => arr.find(v => v.id === id);
const wait = ms => new Promise(r => setTimeout(r, ms));
// 書いた後、相手の端末が見張り（onSnapshot）で拾うまで待つ。再読み込みはしない
const live = async (pg, fn, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn(await views(pg))) return true; await wait(250); } return false; };


const cx = await newCtx(); await cx.addInitScript(v => { if (!localStorage.getItem('wk_cv_views')) localStorage.setItem('wk_cv_views', v); }, JSON.stringify(VIEWS));
const A = await open(cx);
const shownIds = () => A.evaluate(() => { const m = window._libViewMode;
  return m === 'org' ? [...document.querySelectorAll('tr.org-tr[id^="org-row-"]')].map(r => r.id.replace('org-row-','')) : [...document.querySelectorAll('#cardList .card[id^="card-"]')].map(c => c.id.replace('card-','')); });
const vids = JSON.stringify(await A.evaluate(() => window.videos));
const idsOf = async id => get(await views(A), id).ids || [];
const vis = sel => A.evaluate(s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && e.offsetParent !== null; }, sel);
const otherBefore = JSON.stringify((await views(A)).filter(v => !['ST','SC'].includes(v.id)));

// ── A: 開いているリストの「＋ 動画」──
await A.evaluate(() => window._cvPickerSelect('DT')); await A.waitForTimeout(1200);
ck('A: 条件で作ったリストでは「＋ 動画」を出さない', !(await A.evaluate(() => { const b = document.getElementById('cv-list-add'); return b && b.style.display !== 'none'; })));
await A.evaluate(() => window._cvPickerSelect('ST')); await A.waitForTimeout(1500);
ck('A: 手で選んだリストを開くと「＋ 動画」が出る', await A.evaluate(() => { const b = document.getElementById('cv-list-add'); return !!b && b.style.display !== 'none'; }));
await A.evaluate(() => document.getElementById('cv-list-add').click()); await A.waitForTimeout(400);
ck('A: 押すとクイック追加の窓が開き、題にリストの名前', await A.evaluate(() => document.getElementById('cv-quick-add-modal').style.display === 'flex' && document.getElementById('cv-quick-add-title').textContent.includes('手動・表')));
const typeQ = async q => { await A.fill('#cv-quick-add-q', q); await A.waitForTimeout(300); };
const qaRows = () => A.evaluate(() => [...document.querySelectorAll('#cv-quick-add-list .cv-qa-row')].map(r => ({ id: r.dataset.vid, on: r.querySelector('.cv-qa-btn').textContent === '✓' })));
await typeQ('ＶＩＤ５');
ck('A: 全角で打っても当たる（検索と同じ正規化）', (await qaRows()).some(r => r.id === 'v5'), JSON.stringify(await qaRows()));
await typeQ('C2 vid1');
ck('A: チャンネル名と語の組み合わせでも当たる（C2 の vid1x）', (await qaRows()).every(r => ['v1','v11','v13','v15','v17','v19'].includes(r.id)) && (await qaRows()).some(r => r.id === 'v11'), JSON.stringify(await qaRows()));
await typeQ('vid24');
ck('A: アーカイブした動画は候補に出さない', !(await qaRows()).some(r => r.id === 'v24'), JSON.stringify(await qaRows()));
await typeQ('vid5');
const before5 = await idsOf('ST');
await A.evaluate(() => [...document.querySelectorAll('#cv-quick-add-list .cv-qa-row')].find(r => r.dataset.vid === 'v5').querySelector('.cv-qa-btn').click()); await A.waitForTimeout(500);
const after5 = await idsOf('ST');
ck('A: ＋ で足すと videoIds の最後に v5 が増え、前からの分はそのまま', JSON.stringify(after5) === JSON.stringify([...before5, 'v5']), JSON.stringify(after5));
ck('A: 行の印が ✓ になる', (await qaRows()).find(r => r.id === 'v5')?.on);
await A.evaluate(() => [...document.querySelectorAll('#cv-quick-add-list .cv-qa-row')].find(r => r.dataset.vid === 'v5').querySelector('.cv-qa-btn').click()); await A.waitForTimeout(400);
ck('A: ✓ をもう一度押すと外れる', JSON.stringify(await idsOf('ST')) === JSON.stringify(before5));
ck('A: 外したときは取り消しのトーストが出る', await A.evaluate(() => !!document.querySelector('#toast.show .toast-undo-btn')));
await A.evaluate(() => document.querySelector('#toast .toast-undo-btn').click()); await A.waitForTimeout(400);
ck('A: 取り消しで戻る', (await idsOf('ST')).includes('v5'));
await A.evaluate(() => window.cvCloseQuickAdd()); await A.waitForTimeout(1200);
ck('A: 開いている表のリストに、足した動画がその場で出る', (await shownIds()).includes('v5'), JSON.stringify(await shownIds()));
// リストの窓の「編集」からも開ける（手で選んだリストだけ）
await A.evaluate(() => window.cvOpenViewPicker()); await A.waitForTimeout(400);
const menuActs = id => A.evaluate(id => { const b = [...document.querySelectorAll('.cv-picker-edit-btn')].find(b => (b.getAttribute('onclick') || '').includes(`'${id}'`));
  if (!b) return null; b.click(); const m = document.getElementById('cv-picker-edit-menu'); const a = m ? [...m.querySelectorAll('button')].map(x => x.dataset.act) : null; return a; }, id);
const actsSC = await menuActs('SC');
ck('A: リストの窓の「編集」に「動画を追加」がある（手で選んだリスト）', (actsSC || []).includes('add'), JSON.stringify(actsSC));
await A.evaluate(() => document.querySelector('#cv-picker-edit-menu button[data-act="add"]').click()); await A.waitForTimeout(400);
ck('A: 押すとそのリストのクイック追加の窓', await A.evaluate(() => document.getElementById('cv-quick-add-modal').style.display === 'flex' && document.getElementById('cv-quick-add-title').textContent.includes('手動・カード')));
await A.evaluate(() => window.cvCloseQuickAdd()); await A.waitForTimeout(300);
const actsDT = await menuActs('DT');
ck('A: 条件で作ったリストの「編集」には出さない', actsDT && !actsDT.includes('add'), JSON.stringify(actsDT));
await A.evaluate(() => window._closePicker?.()); await A.waitForTimeout(300);

// ── B: 動画パネルの「リストに追加」（今までのリストの窓を使う・v53.149 オーナー「すでにあるやんそれつかえよ」）──
await A.evaluate(() => window.openVPanel('v7')); await A.waitForTimeout(1500);
ck('B: 引き出しの「リストに追加」が押せる（ライブラリにある動画）', await A.evaluate(() => !window._vpActKit.state('list', 'v7').off));
await A.evaluate(() => window._vpActKit.run('list', 'v7', document.body)); await A.waitForTimeout(500);
const rowsOf = () => A.evaluate(() => { const ov = document.getElementById('cv-picker-overlay'); if (!ov || ov.style.display === 'none') return null;
  return [...ov.querySelectorAll('.cv-picker-item')].map(r => ({ id: (/'([^']+)'\)/.exec(r.getAttribute('onclick') || '') || [])[1], on: r.classList.contains('active'), meta: r.querySelector('.cv-picker-meta')?.textContent || '' })); });
const lp1 = (await rowsOf() || []).filter(r => r.id);
ck('B: 開くのは今までのリストの窓（#cv-picker-overlay・.cv-picker-modal）で、自作の窓は無い', !!lp1 && await A.evaluate(() => !!document.querySelector('#cv-picker-overlay .cv-picker-modal.cv-picker-addmode') && !document.getElementById('cv-listpick')));
ck('B: 窓の題は「リストに追加」', await A.evaluate(() => document.querySelector('#cv-picker-overlay .cv-picker-header').textContent.includes('リストに追加')));
ck('B: 並ぶのは手で選んだリストだけ（ST・SC。マスター・条件のリスト・新しく作る・編集は無い）', JSON.stringify((lp1 || []).map(r => r.id).sort()) === JSON.stringify(['SC','ST'])
  && await A.evaluate(() => !document.querySelector('#cv-picker-overlay .cv-picker-edit-btn, #cv-picker-overlay .cv-picker-new:not(.cv-picker-addnew)')), JSON.stringify(lp1));
ck('B: 並べ替え（手動の並び・リスト名…）は今までどおり出る', await A.evaluate(() => !!document.querySelector('#cv-picker-overlay .cv-picker-sort')));
const clickLp = id => A.evaluate(id => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => (r.getAttribute('onclick') || '').includes(`'${id}'`)).click(), id);
const scBefore = await idsOf('SC');
const curBefore = await A.evaluate(() => window._cvCurId?.() ?? null);
await clickLp('SC'); await A.waitForTimeout(400);
ck('B: 押すと v7 が入り、行に ✓（窓は閉じない・リストを開かない）', (await idsOf('SC')).includes('v7') && (await rowsOf())?.find(r => r.id === 'SC')?.on
  && (await A.evaluate(() => window._cvCurId?.() ?? null)) === curBefore);
await clickLp('SC'); await A.waitForTimeout(400);
ck('B: もう一度押すと外れる（前からの分はそのまま）', JSON.stringify(await idsOf('SC')) === JSON.stringify(scBefore), JSON.stringify(await idsOf('SC')));
await A.evaluate(() => document.querySelector('#toast .toast-undo-btn').click()); await A.waitForTimeout(400);
ck('B: 取り消しで戻る', (await idsOf('SC')).includes('v7'));
await A.evaluate(() => window._closePicker()); await A.waitForTimeout(200);
await A.evaluate(() => window.cvOpenViewPicker()); await A.waitForTimeout(300);
const normal = await rowsOf();
ck('B: 閉じた後にふつうに開くと、今までのリストの窓（マスター・条件のリストもある）', (normal || []).some(r => r.id === 'DT') && await A.evaluate(() => !document.querySelector('#cv-picker-overlay .cv-picker-addmode')), JSON.stringify(normal));
await A.evaluate(() => window._closePicker()); await A.evaluate(() => window.closeVPanel?.()); await A.waitForTimeout(600);

// ── C: まとめて選択のバーの「📋 リストに追加」──
await A.evaluate(() => window._cvClearSelection()); await A.waitForTimeout(1200);
await A.evaluate(() => window.enterBulk(window._libViewMode === 'org' ? 'organize' : 'home')); await A.waitForTimeout(400);
await A.evaluate(() => { window.selIds.clear(); ['v1','v10','v2'].forEach(id => window.selIds.add(id)); });
ck('C: まとめて選択のバーに「📋 リストに追加」が見える', await A.evaluate(() => [...document.querySelectorAll('.bulk-inline-tolist')].some(b => b.offsetParent !== null)));
const scB = await idsOf('SC');
await A.evaluate(() => [...document.querySelectorAll('.bulk-inline-tolist')].find(b => b.offsetParent !== null).click()); await A.waitForTimeout(400);
ck('C: 今までのリストの窓で、題に本数', await A.evaluate(() => document.querySelector('#cv-picker-overlay .cv-picker-header').textContent.includes('3本')));
ck('C: 一部だけ入っているリストは「N本は入っています」', ((await rowsOf()).find(r => r.id === 'SC')?.meta || '').includes('1本は入っています'), JSON.stringify(await rowsOf()));
await clickLp('SC'); await A.waitForTimeout(400);
const scA = await idsOf('SC');
ck('C: 入っていない2本（v1・v10）だけ足す・v2 は重ねない・前からの分はそのまま', JSON.stringify(scA) === JSON.stringify([...scB, 'v1', 'v10']), JSON.stringify(scA));
await clickLp('SC'); await A.waitForTimeout(400);
ck('C: 全部入っているリストをもう一度押しても外さない', JSON.stringify(await idsOf('SC')) === JSON.stringify(scA));
await A.evaluate(() => { window._closePicker(); window.exitBulk?.(); });

// ── 新しいリストを作って追加（v53.150・オーナー「新しいビューを新規に作成して、そこに追加」）──
// 今までの「新しいビューを作成」の窓（名前 → テンプレート）を使う。動画の追加方法は聞かない・作ったら開かずに追加の窓へ戻る。
const nBefore = (await views(A)).length;
const curB = await A.evaluate(() => window._cvCurId?.() ?? null);
await A.evaluate(() => window.cvPickListFor(['v13', 'v14', 'nope', 'v13']));  await A.waitForTimeout(400);
ck('新規: 窓の題の本数はライブラリにある動画だけ・重ねない（2本）', await A.evaluate(() => document.querySelector('#cv-picker-overlay .cv-picker-header').textContent.includes('2本')));
ck('新規: 追加の窓の最後に「新しいリストを作って追加」', await A.evaluate(() => !!document.querySelector('#cv-picker-overlay .cv-picker-addnew')));
await A.evaluate(() => document.querySelector('#cv-picker-overlay .cv-picker-addnew').click()); await A.waitForTimeout(300);
ck('新規: 今までの「新しいビューを作成」の窓が追加の窓の上に出る', await A.evaluate(() => { const m = document.getElementById('cv-new-modal'), ov = document.getElementById('cv-picker-overlay');
  return m.style.display === 'flex' && document.getElementById('cv-step1').style.display !== 'none' && +getComputedStyle(m).zIndex > +getComputedStyle(ov).zIndex; }));
ck('新規: 「動画の追加方法」は聞かない', await A.evaluate(() => document.getElementById('cv-sel-manual-lbl').offsetParent === null));
await A.fill('#cv-new-name', '新しく作ったリスト');
await A.evaluate(() => window.cvGoStep2()); await A.waitForTimeout(300);
ck('新規: 次はテンプレートを選ぶ（今までと同じ）', await A.evaluate(() => document.getElementById('cv-step3').style.display !== 'none'));
await A.evaluate(() => window.cvConfirm()); await A.waitForTimeout(600);
const made = (await views(A)).find(v => v.label === '新しく作ったリスト');
ck('新規: 手動リストが1つ増え、選んだ動画が入る（ライブラリに無い id は入れない）', (await views(A)).length === nBefore + 1 && !!made && JSON.stringify(made.ids) === JSON.stringify(['v13','v14'])
  && await A.evaluate(id => window._cvViews.find(v => v.id === id).saveMode === 'static', made && made.id), JSON.stringify(made));
ck('新規: 作ってもそのリストは開かず、条件の編集画面も出ない', (await A.evaluate(() => window._cvCurId?.() ?? null)) === curB && await A.evaluate(() => !document.querySelector('#uni-popup.open, #uni-popup[style*="flex"]')));
ck('新規: 窓は閉じて、追加の窓に ✓ 付きで並ぶ', await A.evaluate(() => document.getElementById('cv-new-modal').style.display === 'none') && (await rowsOf())?.find(r => r.id === made?.id)?.on, JSON.stringify(await rowsOf()));
await A.evaluate(() => window._closePicker()); await A.waitForTimeout(200);
await A.evaluate(() => window.cvOpenNewModal()); await A.waitForTimeout(200);
ck('新規: ふつうに「新しいビューを作成」を開くと「動画の追加方法」は今までどおり出る', await A.evaluate(() => document.getElementById('cv-sel-manual-lbl').offsetParent !== null && document.getElementById('cv-new-modal').style.zIndex === '10000'));
await A.evaluate(() => window.cvCloseModal()); await A.waitForTimeout(200);

// ── 取り消しは、その後の変更を消さない ──
const base = await idsOf('ST');
const r = await A.evaluate(() => window._cvChangeIds('ST', ['v13', 'v14'], []));
await A.evaluate(() => window._cvChangeIds('ST', ['v16'], ['v13']));    // その後に別の変更（v13 を外し v16 を足す）
await A.evaluate(r => window._cvChangeIds('ST', r.removed, r.added), r);   // 取り消し（v13・v14 を外す）
ck('取り消し: 足した v14 だけ外れ、その後に足した v16 は残る', JSON.stringify(await idsOf('ST')) === JSON.stringify([...base, 'v16']), JSON.stringify(await idsOf('ST')));
ck('条件で作ったリストには書かない', JSON.stringify(await A.evaluate(() => window._cvChangeIds('DT', ['v1'], []))) === '{"added":[],"removed":[]}');
ck('ライブラリに無い id は足さない', (await A.evaluate(() => window._cvChangeIds('ST', ['nope'], []))).added.length === 0);

// ── 保存される・ほかのリストと動画は変えない ──
const stNow = await idsOf('ST'), scNow = await idsOf('SC');
await wait(2500); await reload(A);
ck('再読み込みしても足した分が残る（ST・SC）', JSON.stringify(await idsOf('ST')) === JSON.stringify(stNow) && JSON.stringify(await idsOf('SC')) === JSON.stringify(scNow), JSON.stringify([await idsOf('ST'), await idsOf('SC')]));
ck('ほかのリストを1文字も変えない', JSON.stringify((await views(A)).filter(v => !['ST','SC'].includes(v.id) && v.label !== '新しく作ったリスト')) === otherBefore);
{ const now = await A.evaluate(() => window.videos); const was = JSON.parse(vids);
  const diff = now.map((v, i) => { const o = was[i] || {}; return Object.keys({ ...v, ...o }).filter(k => JSON.stringify(v[k]) !== JSON.stringify(o[k])).map(k => v.id + '.' + k); }).flat()
    .filter(k => !['v7.lastPlayed', 'v7.playCount'].includes(k));   // 検査で動画パネルを開いた記録（もとからある動き）
  ck('動画のデータを1文字も変えない', !diff.length, diff.join(', ')); }
console.log(fail ? `✗ ${fail}件` : '✓ 全部通過');
await A.context().close(); await b.close(); srv.close(); process.exit(fail ? 1 : 0);
