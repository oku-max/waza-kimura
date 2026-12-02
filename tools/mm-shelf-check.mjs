// ═══ マインドマップの動画の一覧（試作 v53.158・オーナー「動画のリストを出して、ドラッグドロップでノードに」「既存のUIデザインで」）═══
// 使い方: node tools/mm-shelf-check.mjs   （SHOT=ディレクトリ で画面を撮る）
// 一覧はフィルターの窓の「該当動画」の列と同じ部品・絞り込みは今のフィルターの窓・リストは今のリストの窓。
// 本物の index.html で、マウスと指（長押し）で本物のドラッグを踏む。
// 決まり: 書くのはマップだけ（動画・リスト・ループのデータは1文字も変えない）・1回のドロップは ↶ 1回で戻る・フィルターの窓を閉じるとライブラリの絞り込みは元のまま。
// オーナー「これじゃあなんだかわかんねーじゃん。既存のパーツでやらせろよ」（v53.112 は文字だけの自作の一覧だった）。
//   カスタムリスト → ライブラリと同じリストの窓（.cv-picker-modal）で選ぶ → そのリストの動画だけのフィルターの窓（ライブラリから選ぶときと同じ・サムネつき）
//   ドリル → Drill タブと同じフィルターの窓（uniOpen(…,'drill')・該当ドリルの列・サムネつき）
// 決まり: 開いているリスト・リスト・動画・ドリルのデータを1文字も変えない。窓を閉じたら選ぶ状態は残らない（ふだんの窓に戻る）。
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8297;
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
const SHOT = process.env.SHOT;
const views0 = JSON.stringify(await views(A));
await A.evaluate(() => { const now = Date.now();
  localStorage.setItem('wk_drills', JSON.stringify({ uid: 'u1', items: { dX: { id: 'dX', vid: 'v4', title: 'ベータのドリル', a: 12, b: 34, created: now, at: now }, dY: { id: 'dY', vid: 'v3', title: 'アルファのドリル', a: 5, b: 9, created: now, at: now } }, menus: {} })); });
await reload(A);
const vbefore = JSON.stringify(await A.evaluate(() => window.videos));
const dBefore = JSON.stringify(await A.evaluate(() => window.wkDrills.list()));
const openMap = (layout) => A.evaluate(l => { document.getElementById('ob-start')?.remove(); window.__mmSaved = null; window.mmOpenEditor({ mode: 'mind', name: 'M', layout: l, abState: {}, nodes: [{ id: 'n1', x: 0, y: 0, name: '中心' }, { id: 'n2', x: 0, y: 0, name: 'スイープ' }, { id: 'n3', x: 0, y: 0, name: 'パス' }],
  edges: [{ id: 'e1', from: 'n1', to: 'n2', label: '' }, { id: 'e2', from: 'n1', to: 'n3', label: '' }] }, d => { window.__mmSaved = JSON.parse(JSON.stringify(d)); }); }, layout || 'right');
await openMap(); await A.waitForTimeout(500);
await A.evaluate(() => localStorage.removeItem('wk_mmShelf'));
ck('ボタン: オーナーには「🎬 動画の取込み」が出る（試作）', await A.evaluate(() => getComputedStyle(document.getElementById('mm-shelf-btn')).display !== 'none'));
await A.click('#mm-shelf-btn'); await A.waitForTimeout(300);
const rows = () => A.evaluate(() => [...document.querySelectorAll('#mm-shelf .mm-shr')].map(r => r.dataset.vid || r.dataset.drill));
const allIds = await A.evaluate(() => window.videos.filter(v => !v.archived).map(v => v.id).sort().join());
let rs = await rows();
ck('一覧: 右に出て、全部の動画（アーカイブなし）が並ぶ', rs.slice().sort().join() === allIds && await A.evaluate(() => document.getElementById('mm-shelf').getBoundingClientRect().left > 900), rs.join());
ck('一覧: フィルターの窓の「該当動画」の列と同じ部品（.uni-col-hdr / .uni-vc-row・サムネ・同じ文字の大きさ）', await A.evaluate(() => {
  const r = document.querySelector('#mm-shelf .uni-vc-row .uni-vc-title'); return !!document.querySelector('#mm-shelf .uni-col-hdr') && !!document.querySelector('#mm-shelf .uni-vc-row .uni-vc-thumb') && getComputedStyle(r).fontSize === '11px' && getComputedStyle(r).fontWeight === '600'; }));
if (SHOT) await A.screenshot({ path: SHOT + '/shelf-pc.png' });
await A.fill('#mm-shelf .mm-sf-q', 'alpha'); await A.waitForTimeout(200);
rs = await rows();
ck('検索: ライブラリと同じ検索で絞れる（alpha）', rs.length > 0 && await A.evaluate(ids => ids.every(id => window.videos.find(v => v.id === id).title.includes('alpha')), rs), rs.join());
ck('検索: 打っている間も入力欄から外れない', await A.evaluate(() => document.activeElement?.classList.contains('mm-sf-q')));
await A.fill('#mm-shelf .mm-sf-q', ''); await A.waitForTimeout(200);
// マウスでドラッグ
const center = async sel => { const b = await A.locator(sel).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const dragTo = async (vid, to, drill) => { await A.evaluate(([v, d]) => document.querySelector(`#mm-shelf .mm-shr[data-${d ? 'drill' : 'vid'}="${v}"]`)?.scrollIntoView({ block: 'center' }), [vid, drill]); const p = await center(`#mm-shelf .mm-shr[data-${drill ? 'drill' : 'vid'}="${vid}"] .uni-vc-info`);
  await A.mouse.move(p.x, p.y); await A.mouse.down(); await A.mouse.move(p.x - 20, p.y, { steps: 3 }); await A.mouse.move(to.x, to.y, { steps: 8 });
  await A.waitForTimeout(80); const tip = await A.evaluate(() => { const t = document.getElementById('mm-drop-tip'); return t && t.style.display !== 'none' ? t.textContent : ''; });
  const ghost = await A.evaluate(() => !!document.getElementById('mm-shg'));
  await A.mouse.up(); await A.waitForTimeout(300); return { tip, ghost }; };
const nodes = () => A.evaluate(() => { const m = {}; document.querySelectorAll('.mm-node').forEach(e => { m[e.dataset.id] = e.querySelector('.mm-lbl')?.innerText; }); return m; });
// Library → リストの窓のマスター → フィルターの窓が開く → 閉じる（v53.175）
const libMaster = async (keepOpen) => { await A.click('#mm-shelf [data-shsrc="lib"]'); await A.waitForTimeout(400);
  await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('マスター')).click()); await A.waitForTimeout(500);
  if (!keepOpen){ await A.evaluate(() => window.uniClose?.()); await A.waitForTimeout(300); } };
const saved = async () => { await A.evaluate(() => window.mmOpenEditor && document.getElementById('mm-back') && 0); return null; };
const state = () => A.evaluate(() => { const nn = window.__mmPeek?.(); return nn; });
let r = await dragTo('v3', await center('.mm-node[data-id="n2"]'));
ck('ドラッグ中: 手元に動画の札・行き先の一言（「スイープ」に動画を付ける）', r.ghost && r.tip === '「スイープ」に動画を付ける', JSON.stringify(r));
ck('動画の無いノードに落とすと、そのノードに付く', await A.evaluate(() => !!document.querySelector('.mm-node[data-id="n2"] .mm-vrow') && document.querySelector('.mm-node[data-id="n2"] .mm-lbl').innerText === 'スイープ'));
r = await dragTo('v6', await center('.mm-node[data-id="n2"]'));
let nn = await nodes();
ck('動画の付いたノードに落とすと、子として足す（既定）', r.tip === '「スイープ」の子として作る' && Object.values(nn).includes('alpha vid6'), JSON.stringify({ r, nn }));
await A.keyboard.press('Control+z'); await A.waitForTimeout(200); nn = await nodes();
ck('↶ 1回で、いま作ったノードが消える', !Object.values(nn).includes('alpha vid6') && Object.keys(nn).length === 3, JSON.stringify(nn));
// 設定: 差し替える・中心の子
await A.click('#mm-shelf [data-shact="opt"]'); await A.waitForTimeout(100);
await A.click('#mm-shelf [data-f="shOnVid"][data-v="replace"]'); await A.click('#mm-shelf [data-f="shEmpty"][data-v="root"]'); await A.waitForTimeout(100);
if (SHOT) await A.screenshot({ path: SHOT + '/shelf-opt.png' });
r = await dragTo('v9', await center('.mm-node[data-id="n2"]'));
ck('設定「動画を差し替える」: 動画だけ替わり、名前はそのまま', r.tip === '「スイープ」の動画を差し替える' && await A.evaluate(() => document.querySelector('.mm-node[data-id="n2"] .mm-lbl').innerText === 'スイープ' && document.querySelector('.mm-node[data-id="n2"] .mm-vrow').innerText.includes('alpha vid9')), JSON.stringify(r));
const wrapEmpty = await A.evaluate(() => { const r = document.getElementById('mm-wrap').getBoundingClientRect(); return { x: r.left + 120, y: r.bottom - 140 }; });
r = await dragTo('v12', wrapEmpty);
ck('設定「中心のテーマの子」: 空いた所に落とすと中心の子', r.tip === '「中心」の子として作る' && Object.values(await nodes()).includes('alpha beta vid12'), JSON.stringify(r));
await A.click('#mm-shelf [data-f="shEmpty"][data-v="float"]'); await A.click('#mm-shelf [data-f="shOnVid"][data-v="child"]'); await A.waitForTimeout(100);
r = await dragTo('v15', wrapEmpty);
ck('既定「独立したノード」: 空いた所に落とすと「ここに新しいノードを作る」', r.tip === 'ここに新しいノードを作る' && Object.values(await nodes()).includes('alpha vid15'), JSON.stringify(r));
// マップの外（一覧の上）で離すと何もしない
const before5 = Object.keys(await nodes()).length;
r = await dragTo('v18', await center('#mm-shelf .uni-col-hdr'));
ck('一覧の上で離すと何も作らない', Object.keys(await nodes()).length === before5 && !r.tip, JSON.stringify(r));
// ＋ は選んでいるノードへ
await A.click('.mm-node[data-id="n3"] .mm-lbl'); await A.waitForTimeout(100);
await A.click('#mm-shelf .mm-shr[data-vid="v20"] .mm-shr-add'); await A.waitForTimeout(200);
ck('＋: 選んでいるノード（動画なし）に付く', await A.evaluate(() => document.querySelector('.mm-node[data-id="n3"] .mm-vrow')?.innerText.includes('beta vid20')));
// ループ
await A.click('#mm-shelf [data-shsrc="drill"]'); await A.waitForTimeout(200);
ck('ループ: 今のループが同じ行の形で並ぶ（名前・動画・区間）', await A.evaluate(() => { const r = document.querySelector('#mm-shelf .mm-shr[data-drill="dX"]'); return !!r && r.innerText.includes('ベータのドリル') && r.innerText.includes('0:12–0:34'); }));
r = await dragTo('dX', wrapEmpty, true);
// リスト
ck('入口は上のタブと同じ「□ Library」「★ Picks」の2つ（v53.175・オーナー「表記を統一」「デザインもおなじ」）', await A.evaluate(() => { const b = [...document.querySelectorAll('#mm-shelf [data-shsrc]')];
  return b.map(x => x.textContent.trim()).join('|') === '□ Library|★ Picks' && b.every(x => x.classList.contains('tn-i')) && !document.querySelector('#mm-shelf [data-shsrc="list"]'); }));
await A.click('#mm-shelf [data-shsrc="lib"]'); await A.waitForTimeout(400);
ck('Library: 押すとリストの窓（先頭にマスター・その下にカスタムビュー）', await A.evaluate(() => { const its = [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')];
  return !!document.querySelector('#cv-picker-overlay .cv-picker-modal') && its[0]?.innerText.includes('マスター') && its.some(r => r.innerText.includes('手動・表')); }));
await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('手動・表')).click()); await A.waitForTimeout(400);
rs = await rows();
ck('リスト: 選んだリストの動画だけ（アーカイブなし）', rs.slice().sort().join() === ['v1','v2','v3','v4','v6','v9','v12','v15'].sort().join() && await A.evaluate(() => document.getElementById('mm-shelf').innerText.includes('手動・表')), rs.join());
// 語で作ったリスト・条件＋語のリスト: 中身はリストの窓の本数と同じ（v53.160 まで語を見ず全部の動画が出ていた）
for (const [label, want] of [['語で作ったリスト', v => v.title.includes('beta')], ['語・カード', v => v.channel === 'C2' && v.title.includes('alpha')]]) {
  await A.click('#mm-shelf [data-shact="list"]'); await A.waitForTimeout(400);
  const pick = await A.evaluate(l => { const r = [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes(l)); const n = (r.innerText.match(/(\d+)本/) || [])[1]; r.click(); return +n; }, label); await A.waitForTimeout(400);
  const got = await rows(); const exp = await A.evaluate(src => { const f = eval(src); return window.videos.filter(v => !v.archived && f(v)).map(v => v.id).sort().join(); }, want.toString());
  ck(`リスト「${label}」: 一覧はリストの中身だけ（リストの窓の本数 ${pick} 本と同じ）`, got.slice().sort().join() === exp && got.length === pick, JSON.stringify({ got, exp, pick }));
}
await A.click('#mm-shelf [data-shact="list"]'); await A.waitForTimeout(400);
await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('手動・表')).click()); await A.waitForTimeout(400);
// 絞り込み: 今のフィルターの窓
const libState = () => A.evaluate(() => ({ ch: [...(window.filters?.channel || [])].join(), pl: [...(window.filters?.playlist || [])].join(), q: window.wkSearchWord?.() }));
const lib0 = await libState();
await A.click('#mm-shelf [data-shact="flt"]'); await A.waitForTimeout(500);
ck('絞り込み: 今のフィルターの窓が開く（リストの動画だけが数えられる）', await A.evaluate(() => document.getElementById('uni-popup').classList.contains('open') && document.querySelectorAll('#uni-popup .uni-vc-row').length === 8));
if (SHOT) await A.screenshot({ path: SHOT + '/shelf-filter.png' });
await A.evaluate(() => document.querySelector('#uni-popup .uni-row[data-k="channel"][data-n="C1"]')?.click()); await A.waitForTimeout(300);
const inWin = await A.evaluate(() => document.querySelectorAll('#uni-popup .uni-vc-row').length);
const liveRows = await rows();
ck('絞り込み: 窓を開いたまま、選んだそばから一覧が窓の該当動画と同じになる（閉じるのを待たない）', liveRows.length === inWin && await A.evaluate(ids => ids.every(id => window.videos.find(v => v.id === id).channel === "C1"), liveRows), JSON.stringify({ inWin, liveRows }));
await A.evaluate(() => window.uniClose()); await A.waitForTimeout(400);
rs = await rows();
ck('絞り込み: 窓でチャンネル C1 を選んで閉じると、一覧はリストの中の C1 だけ・「絞り込み中」', inWin === 4 && rs.length === 4 && await A.evaluate(ids => ids.every(id => window.videos.find(v => v.id === id).channel === 'C1'), rs) && await A.evaluate(() => document.querySelector('#mm-shelf [data-shact="flt"]').innerText.includes('絞り込み中')), JSON.stringify({ inWin, rs }));
ck('絞り込み: 閉じるとライブラリの絞り込みは元のまま', JSON.stringify(await libState()) === JSON.stringify(lib0), JSON.stringify(await libState()));
await A.click('#mm-shelf [data-shact="flt"]'); await A.waitForTimeout(500);
ck('絞り込み: もう一度開くと前に選んだ C1 から始まる', await A.evaluate(() => document.querySelectorAll('#uni-popup .uni-vc-row').length === 4));
await A.evaluate(() => window.uniClose()); await A.waitForTimeout(300);
await A.click('#mm-shelf [data-shact="unflt"]'); await A.waitForTimeout(200);
ck('絞り込み: ✕ で外すとリストの全部に戻る', (await rows()).length === 8);
// 条件で作ったリスト（条件・表＝チャンネル C1）: ライブラリと同じく「保存した絞り込み」。窓で条件を足せる（v53.162・オーナー「マインドマップ上からだと固定したものでしか表示されない」）
await A.click('#mm-shelf [data-shact="list"]'); await A.waitForTimeout(400);
await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('条件・表')).click()); await A.waitForTimeout(400);
let dr = await rows();
ck('条件のリスト: 最初はリストの中身（C1 だけ）', dr.length > 0 && await A.evaluate(ids => ids.every(id => window.videos.find(v => v.id === id).channel === 'C1'), dr), dr.join());
await A.click('#mm-shelf [data-shact="flt"]'); await A.waitForTimeout(500);
ck('条件のリスト: 窓は全部の動画から・リストの条件（C1）が選ばれた状態で開く', await A.evaluate(() => !!document.querySelector('#uni-popup .uni-row.on[data-k="channel"][data-n="C1"]') && !!document.querySelector('#uni-popup .uni-row[data-k="channel"][data-n="C2"]')));
await A.evaluate(() => document.querySelector('#uni-popup .uni-row[data-k="channel"][data-n="C2"]').click()); await A.waitForTimeout(300);
dr = await rows();
ck('条件のリスト: 窓で C2 を足すと一覧に C2 の動画も出る（固定されない）', await A.evaluate(ids => ids.some(id => window.videos.find(v => v.id === id).channel === 'C2') && ids.some(id => window.videos.find(v => v.id === id).channel === 'C1'), dr), dr.join());
await A.evaluate(() => window.uniClose()); await A.waitForTimeout(300);
ck('条件のリスト: リストの条件は書き換えない', JSON.stringify(await views(A)) === views0);
// 語で作ったリスト: 窓の該当動画も語で絞られている
await A.click('#mm-shelf [data-shact="list"]'); await A.waitForTimeout(400);
await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('語で作ったリスト')).click()); await A.waitForTimeout(400);
await A.click('#mm-shelf [data-shact="flt"]'); await A.waitForTimeout(500);
const winRows = await A.evaluate(() => [...document.querySelectorAll('#uni-popup .uni-vc-row')].map(r => (r.getAttribute('onclick') || '').match(/'(v\d+)'/)?.[1]).filter(Boolean));
ck('語のリスト: 窓の該当動画も語（beta）に当たるものだけ', winRows.length === 5 && await A.evaluate(ids => ids.every(id => window.videos.find(v => v.id === id).title.includes('beta')), winRows), winRows.join());
await A.evaluate(() => window.uniClose()); await A.waitForTimeout(300);
// ループの絞り込み（v53.162・オーナー「ループでも絞り込みできるようにするべき」）
await A.click('#mm-shelf [data-shsrc="drill"]'); await A.waitForTimeout(200);
const loopF0 = await A.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(window._drillUni.f).map(([k, v]) => [k, [...v]]))));
ck('ループ: 絞り込みのボタンがある', await A.evaluate(() => !!document.querySelector('#mm-shelf [data-shact="flt"]')));
await A.click('#mm-shelf [data-shact="flt"]'); await A.waitForTimeout(500);
ck('ループ: Loop タブと同じフィルターの窓が開く（該当ループ）', await A.evaluate(() => document.getElementById('uni-popup').classList.contains('open') && document.getElementById('uni-popup').innerText.includes('該当')));
await A.evaluate(() => document.querySelector('#uni-popup .uni-row[data-k="channel"][data-n="C1"]')?.click()); await A.waitForTimeout(300);
const lr = await rows();
ck('ループ: 窓でチャンネル C1 を選ぶとその場で一覧も C1 の動画のループだけ', lr.join() === 'dX', lr.join());
await A.evaluate(() => window.uniClose()); await A.waitForTimeout(300);
ck('ループ: 閉じても一覧は絞ったまま・「絞り込み中」', (await rows()).join() === 'dX' && await A.evaluate(() => document.querySelector('#mm-shelf [data-shact="flt"]').innerText.includes('絞り込み中')));
ck('ループ: Loop タブの絞り込みは元のまま（窓で選んだ C1 が残らない）', await A.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(window._drillUni.f).map(([k, v]) => [k, [...v]])))) === loopF0);
await A.click('#mm-shelf [data-shact="flt"]'); await A.waitForTimeout(500);
ck('ループ: もう一度開くと前に選んだ C1 から', await A.evaluate(() => !!document.querySelector('#uni-popup .uni-row.on[data-k="channel"][data-n="C1"]')));
await A.evaluate(() => window.uniClose()); await A.waitForTimeout(300);
await A.click('#mm-shelf [data-shact="unflt"]'); await A.waitForTimeout(200);
ck('ループ: ✕ で全部のループに戻る', (await rows()).length === 2);
await A.click('#mm-shelf [data-shsrc="lib"]'); await A.waitForTimeout(400);
await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('マスター')).click()); await A.waitForTimeout(500);
ck('Library: マスターを選ぶとそのままフィルターの窓が開く（3000本から絞る・v53.175）', await A.evaluate(() => document.getElementById('uni-popup')?.classList.contains('open') && document.getElementById('cv-picker-overlay')?.style.display === 'none'));
await A.evaluate(() => window.uniClose?.()); await A.waitForTimeout(300);
ck('Library: 一覧に「リスト：マスター」', await A.evaluate(() => document.querySelector('#mm-shelf .mm-sf-chip')?.innerText.includes('マスター')));
// 一覧から見る（v53.167・オーナー「タイトルだけじゃ中身がわからない。リストは見えたまま、マップ上の再生画面が立ち上がってサクサクプレビュー」）
await libMaster();
const nodes0 = Object.keys(await nodes()).length;
await A.evaluate(() => document.querySelector('#mm-shelf .mm-shr[data-vid="v7"]').scrollIntoView({ block: 'center' }));
// プレーヤーが本当にできるか（v53.168・オーナー「真っ黒で再生できない」。見るだけのノードが動画の部品の一覧に無く、プレーヤーを作っていなかった）
await A.evaluate(() => { window.__yt = []; window.YT = { PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 }, Player: function (el, opts) {
  const api = { el, vid: opts?.videoId, getCurrentTime: () => 0, seekTo: () => {}, playVideo: () => {}, pauseVideo: () => {}, getDuration: () => 600, getPlayerState: () => 2, destroy: () => {} };
  const px = new Proxy(api, { get: (o, k) => k in o ? o[k] : (() => undefined) }); window.__yt.push(px); setTimeout(() => opts?.events?.onReady?.({ target: px }), 30); return px; } }; });
await A.click('#mm-shelf .mm-shr[data-vid="v7"] .uni-vc-info'); await A.waitForTimeout(700);
ck('見る: 段の中にプレーヤーができる（真っ黒にならない）', await A.evaluate(() => (window.__yt || []).some(p => String(p.el).includes('__mm_preview') && document.querySelector('#mm-dock-body #fc-vid-__mm_preview, #mm-dock-body [id="fc-vid-__mm_preview"]'))),
  await A.evaluate(() => JSON.stringify({ n: (window.__yt || []).length, els: (window.__yt || []).map(p => String(p.el)), dom: !!document.querySelector('#mm-dock-body [id^="fc-vid-"]') })));
const vidSz = () => A.evaluate(() => { const w = document.querySelector('#mm-dock-body .node-yt-div'), d = document.getElementById('mm-dock').getBoundingClientRect(), sh = document.getElementById('mm-shelf').getBoundingClientRect();
  const r = w ? w.getBoundingClientRect() : null; return r && { w: Math.round(r.width), h: Math.round(r.height), dw: Math.round(d.width), dt: Math.round(d.top), db: Math.round(d.bottom), dl: Math.round(d.left), dr: Math.round(d.right), st: Math.round(sh.top), sl: Math.round(sh.left) }; });
const pvPos = () => A.evaluate(() => { const d = document.getElementById('mm-dock').getBoundingClientRect(), sh = document.getElementById('mm-shelf').getBoundingClientRect();
  return { dock: document.getElementById('mm-overlay').classList.contains('mm-docked'), shelf: document.getElementById('mm-overlay').classList.contains('mm-shelved'),
    ttl: document.getElementById('mm-dock-ttl').textContent, dl: d.left, dr: d.right, dt: d.top, db: d.bottom, sl: sh.left, st: sh.top, on: !!document.querySelector('#mm-shelf .mm-shr-on[data-vid="v7"]') }; });
let pv = await pvPos();
if (SHOT) await A.screenshot({ path: SHOT + '/preview-pc.png' });
ck('見る: 行を押すと再生の段が開き、一覧は開いたまま・段は一覧のすぐ左・押した行に印', pv.dock && pv.shelf && pv.ttl === 'vid7' && Math.abs(pv.dr - pv.sl) <= 2 && pv.dl > 300 && pv.on, JSON.stringify(pv));
ck('見る: ノードは作らない', Object.keys(await nodes()).length === nodes0);
const sc0 = await A.evaluate(() => document.querySelector('#mm-shelf .uni-col-body').scrollTop);
await A.click('#mm-shelf .mm-shr[data-vid="v9"] .uni-vc-info'); await A.waitForTimeout(600);
ck('見る: 押しても一覧のスクロール位置は変わらない', await A.evaluate(s0 => Math.abs(document.querySelector('#mm-shelf .uni-col-body').scrollTop - s0) < 2, sc0));
ck('見る: 別の行を押すとその動画に替わる（サクサク）', (await pvPos()).ttl === 'alpha vid9');
await A.click('#mm-shelf .mm-shr[data-vid="v9"] .uni-vc-info'); await A.waitForTimeout(400);
ck('見る: 同じ行をもう一度押すと閉じる・一覧は開いたまま', !(await pvPos()).dock && (await pvPos()).shelf);
await A.click('#mm-shelf .mm-shr[data-vid="v7"] .uni-vc-info'); await A.waitForTimeout(500);
const n1 = Object.keys(await nodes()).length;
r = await dragTo('v12', await A.evaluate(() => { const d = document.getElementById('mm-dock').getBoundingClientRect(); return { x: Math.max(80, d.left - 120), y: d.bottom - 120 }; }));
ck('見る: 段を開いたままでも、見えている地図へドラッグで置ける', !!r.tip && Object.keys(await nodes()).length === n1 + 1 && (await pvPos()).dock, JSON.stringify(r));
// 保存の中身
await A.click('#mm-back'); await A.waitForTimeout(400);
const sv = await A.evaluate(() => window.__mmSaved);
const by = n => sv.nodes.find(x => x.name === n), par = id => sv.edges.find(e => e.to === id && !e.rel)?.from;
ck('見る: 見ていた動画は保存しない（abState に入らない）', !JSON.stringify(sv).includes('__mm_preview'));
ck('保存: 付けた動画はライブラリから付けたのと同じ形（n2＝差し替えた v9・n3＝＋の v20）', sv.nodes.find(x => x.id === 'n2')?.content?.videoId === 'v9' && sv.nodes.find(x => x.id === 'n3')?.content?.videoId === 'v20', JSON.stringify(sv.nodes));
ck('保存: 「中心の子」で作ったノードは中心の子・「独立」で作ったノードは親なし', par(by('alpha beta vid12')?.id) === 'n1' && par(by('alpha vid15')?.id) == null, JSON.stringify(sv.edges));
ck('保存: ループから作ったノードは名前がループ名・区間がループ', by('ベータのドリル')?.content?.videoId === 'v4' && sv.abState[by('ベータのドリル')?.id]?.a === 12 && sv.abState[by('ベータのドリル')?.id]?.looping === true, JSON.stringify(sv.abState));
ck('動画・リスト・ループのデータを1文字も変えない', JSON.stringify(await A.evaluate(() => window.videos)) === vbefore && JSON.stringify(await views(A)) === views0 && JSON.stringify(await A.evaluate(() => window.wkDrills.list())) === dBefore);
// スマホ: 下に出る・長押しでドラッグ・長押し前に動かせばスクロール
await A.setViewportSize({ width: 390, height: 800 }); await A.waitForTimeout(300);
await openMap(); await A.waitForTimeout(500);
await A.click('#mm-shelf-btn'); await A.waitForTimeout(300);
await libMaster();
if (await A.evaluate(() => !!document.querySelector('#mm-shelf .mm-sf-opt'))) await A.click('#mm-shelf [data-shact="opt"]');
await A.waitForTimeout(150);
ck('スマホ: 一覧は画面の下（横にはみ出さない）', await A.evaluate(() => { const r = document.getElementById('mm-shelf').getBoundingClientRect(); return r.top > 300 && r.left === 0 && r.right <= 390 && document.documentElement.scrollWidth <= 390; }));
if (SHOT) await A.screenshot({ path: SHOT + '/shelf-sp.png' });
const cdp = await A.context().newCDPSession(A);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(p => ({ x: p.x, y: p.y })) });
const body = await A.evaluate(() => { const b = document.querySelector('#mm-shelf .uni-col-body'); return { st: b.scrollTop }; });
let p = await center('#mm-shelf .mm-shr[data-vid="v2"] .uni-vc-info');
await touch('touchStart', [p]); for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: p.x, y: p.y - i * 25 }]); await touch('touchEnd', []); await A.waitForTimeout(300);
ck('スマホ: 長押しせずに指を動かすと一覧のスクロール（ノードを作らない）', Object.keys(await nodes()).length === 3 && await A.evaluate(s => document.querySelector('#mm-shelf .uni-col-body').scrollTop > s, body.st), await A.evaluate(() => document.querySelector('#mm-shelf .uni-col-body').scrollTop));
await A.evaluate(() => document.querySelector('#mm-shelf .mm-shr[data-vid="v5"]').scrollIntoView({ block: 'center' })); await A.waitForTimeout(150);
await A.waitForTimeout(400); // 一覧を開いたときの「全体を表示」と一覧のスクロールが落ち着くまで
await A.waitForFunction(() => { const w = document.getElementById('mm-world'), n = document.querySelector('.mm-node[data-id="n3"]'); if (!w || !n) return false;
  const k = getComputedStyle(w).transform + '|' + JSON.stringify(n.getBoundingClientRect()); const ok = window.__mmStill === k; window.__mmStill = k; return ok; }, null, { polling: 250, timeout: 5000 }).catch(() => {}); // 地図が動き終わるまで
p = await center('#mm-shelf .mm-shr[data-vid="v5"] .uni-vc-info'); // 落ち着いてから測る（スクロールの途中で測ると別の行をつかむ）
await touch('touchStart', [p]); await A.waitForTimeout(450);
const tgt = await center('.mm-node[data-id="n3"]'); // 長押しの後に測る（地図が「全体を表示」で動き終わってから）
const steps = 10; for (let i = 1; i <= steps; i++) await touch('touchMove', [{ x: p.x + (tgt.x - p.x) * i / steps, y: p.y + (tgt.y - p.y) * i / steps }]);
const tipSp = await A.evaluate(() => document.getElementById('mm-drop-tip')?.textContent);
if (SHOT) await A.screenshot({ path: SHOT + '/shelf-sp-drag.png' });
await touch('touchEnd', []); await A.waitForTimeout(300);
await A.waitForFunction(() => document.querySelector('.mm-node[data-id="n3"] .mm-vrow')?.innerText.includes('vid5'), null, { timeout: 5000 }).catch(() => {});
ck('スマホ: 長押ししてから動かすとドラッグになり、ノードに付く', tipSp === '「パス」に動画を付ける' && await A.evaluate(() => document.querySelector('.mm-node[data-id="n3"] .mm-vrow')?.innerText.includes('vid5')), tipSp);
await A.click('#mm-back'); await A.waitForTimeout(300);
// スマホの横向き（背の低い画面）: 一覧は右側・マップが見える（v53.162・オーナー「横長だとちょっと無理あるな」）
await A.setViewportSize({ width: 915, height: 412 }); await A.waitForTimeout(300);
await openMap(); await A.waitForTimeout(500);
// スマホのレイアウト A（v53.167・オーナー決定 mock-mm-landscape.html）: 上は1行・下は浮かぶ列・並べ方は1つのボタン・全体を表示/表で見る/設定は ⋯
if (SHOT) await A.screenshot({ path: SHOT + '/land-closed.png' });
ck('スマホ横向き: 上のバーは1行（高さ 50px 以下）・並べ方は1つのボタン・3つのボタンは ⋯ の中', await A.evaluate(() => { const t = document.getElementById('mm-top').getBoundingClientRect();
  const vis = id => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none' && e.offsetParent !== null; };
  return t.height <= 50 && vis('mm-ly-btn') && vis('mm-more') && !vis('mm-fit') && !vis('mm-tbl-btn') && !vis('mm-set-btn') && !vis('mm-ly-right'); }));
ck('スマホ横向き: 下のボタンは地図の上に浮かぶ列（画面の端に付かない・幅は画面より狭い）・操作の説明は出さない', await A.evaluate(() => { const b = document.getElementById('mm-bar').getBoundingClientRect();
  return b.bottom < 412 - 4 && b.width < 915 * 0.8 && getComputedStyle(document.getElementById('mm-hint')).display === 'none'; }));
await A.click('#mm-ly-btn'); await A.waitForTimeout(150); await A.click('#mm-menu >> text=左右へ'); await A.waitForTimeout(250);
ck('スマホ横向き: 並べ方のボタンで選べる（左右へ）', await A.evaluate(() => document.getElementById('mm-ly-btn').textContent.includes('左右へ') && document.getElementById('mm-ly-both').classList.contains('on')));
await A.click('#mm-more'); await A.waitForTimeout(150);
ck('スマホ横向き: ⋯ に 全体を表示・表で見る・設定', await A.evaluate(() => { const t = document.getElementById('mm-menu').innerText; return t.includes('全体を表示') && t.includes('表で見る') && t.includes('設定'); }));
await A.click('#mm-menu >> text=設定'); await A.waitForTimeout(150);
ck('スマホ横向き: ⋯ の 設定 で設定のパネルが開く（今までのボタンと同じ）', await A.evaluate(() => document.getElementById('mm-set').classList.contains('open')));
await A.evaluate(() => document.getElementById('mm-set-btn').click()); await A.waitForTimeout(100);
await A.click('#mm-shelf-btn'); await A.waitForTimeout(500);
if (SHOT) await A.screenshot({ path: SHOT + '/shelf-land.png' });
ck('スマホ横向き: 一覧は右側で画面の上から下まで（v53.167）・幅は半分より狭い、中心のテーマは一覧の外に見える', await A.evaluate(() => { const r = document.getElementById('mm-shelf').getBoundingClientRect(); const n = document.querySelector('.mm-node.root').getBoundingClientRect();
  return r.left > 915 / 2 && r.right <= 915 && r.top === 0 && r.bottom >= 411 && n.right <= r.left && n.top >= 0 && n.bottom <= 412; }));
await libMaster(true);
if (SHOT) await A.screenshot({ path: SHOT + '/uni-land.png' });
ck('スマホ横向き: フィルターの窓は画面の高さをほぼ使う（上下の余白 10px 以下・v53.164）', await A.evaluate(() => { const r = document.getElementById('uni-popup').getBoundingClientRect(); return r.top <= 10 && r.bottom >= 412 - 10; }));
await A.evaluate(() => window.uniClose()); await A.waitForTimeout(300);
await A.setViewportSize({ width: 800, height: 340 }); await A.waitForTimeout(400);
await A.evaluate(() => document.querySelector('#mm-shelf .mm-shr').scrollIntoView({ block: 'center' }));
await A.click('#mm-shelf .mm-shr .uni-vc-info'); await A.waitForTimeout(700);
if (SHOT) await A.screenshot({ path: SHOT + '/preview-land.png' });
pv = await pvPos();
ck('スマホ横向き: 見るときも一覧は右に開いたまま・段は一覧の横（重ならない）', pv.dock && pv.shelf && pv.dr <= pv.sl + 2 && pv.db <= 412 + 1, JSON.stringify(pv));
let vz = await vidSz();
ck('スマホ横向き: 見る動画は段の幅いっぱい（v53.173・オーナー「プレビュー画面がスマホだと小さすぎる」。前は 174×98）', vz && vz.w >= vz.dw - 4, JSON.stringify(vz));
await A.click('#mm-shelf [data-shact="x"]'); await A.waitForTimeout(300);
ck('スマホ横向き: 一覧を閉じると見ていた段も閉じる', !(await pvPos()).dock);
await A.click('#mm-shelf-btn'); await A.waitForTimeout(400);
ck('スマホ横向き（800×340）でも右側・横にはみ出さない', await A.evaluate(() => { const r = document.getElementById('mm-shelf').getBoundingClientRect(); return r.left > 400 && r.right <= 800 && document.documentElement.scrollWidth <= 800; }));
await A.click('#mm-back'); await A.waitForTimeout(300);
// スマホ縦向き（390）: 上は1行・一覧を開くと浮かぶ列は隠れる／PC（1300）は今までどおり
await A.setViewportSize({ width: 390, height: 800 }); await A.waitForTimeout(300);
await openMap(); await A.waitForTimeout(500);
if (SHOT) await A.screenshot({ path: SHOT + '/sp-closed.png' });
ck('スマホ縦向き: 上のバーは1行・横にはみ出さない', await A.evaluate(() => document.getElementById('mm-top').getBoundingClientRect().height <= 50 && document.documentElement.scrollWidth <= 390));
ck('スマホ縦向き: 浮かぶ列は画面の中に収まる', await A.evaluate(() => { const b = document.getElementById('mm-bar').getBoundingClientRect(); return b.left >= 0 && b.right <= 390 && b.bottom < 800; }));
await A.click('#mm-shelf-btn'); await A.waitForTimeout(400);
ck('スマホ縦向き: 一覧を開くと浮かぶ列は隠れ、一覧は画面のいちばん下まで', await A.evaluate(() => getComputedStyle(document.getElementById('mm-bar')).display === 'none' && document.getElementById('mm-shelf').getBoundingClientRect().bottom >= 799));
await A.evaluate(() => document.querySelector('#mm-shelf .mm-shr').scrollIntoView({ block: 'center' }));
await A.click('#mm-shelf .mm-shr .uni-vc-info'); await A.waitForTimeout(700);
if (SHOT) await A.screenshot({ path: SHOT + '/preview-sp.png' });
pv = await pvPos();
ck('スマホ縦向き: 見るときは段が一覧の上（重ならない）・一覧は開いたまま', pv.dock && pv.shelf && pv.db <= pv.st + 2 && pv.dt >= 40, JSON.stringify(pv));
vz = await vidSz();
ck('スマホ縦向き: 見る動画は段の幅いっぱい・上のバーのすぐ下から（前は 209×118）', vz && vz.w >= vz.dw - 4 && vz.dt <= 60, JSON.stringify(vz));

await A.click('#mm-back'); await A.waitForTimeout(300);
await A.setViewportSize({ width: 1300, height: 860 }); await A.waitForTimeout(300);
await openMap(); await A.waitForTimeout(400);
ck('PC: 今までどおり（並べ方の3つ・全体を表示・表で見る・設定のボタン・下のバーは画面の端）', await A.evaluate(() => { const vis = id => { const e = document.getElementById(id); return getComputedStyle(e).display !== 'none'; };
  const b = document.getElementById('mm-bar').getBoundingClientRect();
  return vis('mm-ly-right') && vis('mm-fit') && vis('mm-tbl-btn') && vis('mm-set-btn') && !vis('mm-ly-btn') && !vis('mm-more') && b.bottom >= 859 && b.width >= 1299; }));
// 開いた折りたたみ（幅 884・高さ 800 の横向き）: 段と一覧が重ならない（v53.173・オーナーの画面で段が一覧に重なっていた）
await A.click('#mm-back'); await A.waitForTimeout(300);
await A.setViewportSize({ width: 884, height: 800 }); await A.waitForTimeout(300);
await openMap(); await A.waitForTimeout(400);
await A.click('#mm-shelf-btn'); await A.waitForTimeout(400);
await libMaster();
await A.evaluate(() => document.querySelector('#mm-shelf .mm-shr[data-vid="v7"]').scrollIntoView({ block: 'center' }));
await A.click('#mm-shelf .mm-shr[data-vid="v7"] .uni-vc-info'); await A.waitForTimeout(700);
if (SHOT) await A.screenshot({ path: SHOT + '/preview-fold.png' });
vz = await vidSz();
ck('開いた折りたたみ（横長）: 一覧は右・段はその左で上から下まで・見る動画は段の幅いっぱい（v53.174・オーナー「動画サイズ小さいな」。前は一覧の上の細い帯で 140px ほど）', vz && vz.sl > 884 / 2 && Math.abs(vz.dr - vz.sl) <= 2 && vz.dt <= 60 && vz.w >= vz.dw - 4 && vz.w >= 380, JSON.stringify(vz));
// 動画の本当の縦横比で枠を作る（v53.174。Drive は 4:3 と決め打ちしていたので 16:9 の動画の上下が黒く小さく見えた）
const ar = await A.evaluate(async () => { const w = document.querySelector('#mm-dock-body .node-yt-div'); w.dataset.platform = 'gdrive';
  const v = document.createElement('video'); Object.defineProperty(v, 'videoWidth', { value: 1920 }); Object.defineProperty(v, 'videoHeight', { value: 1080 });
  w.appendChild(v); v.dispatchEvent(new Event('loadedmetadata')); await new Promise(r => setTimeout(r, 50)); const r = w.getBoundingClientRect(); v.remove(); return r.width / r.height; });
ck('Drive の動画は読み込めたら本当の縦横比（16:9）の枠になる', Math.abs(ar - 16 / 9) < 0.05, ar);
// 再生できないとき黙らない（v53.173・オーナー「YouTube は押しても再生されない」「ドライブ動画は再生されない」）
await A.evaluate(() => { window.YT.Player = function (el, opts) { setTimeout(() => opts?.events?.onError?.({ data: 150 }), 30); return new Proxy({ destroy: () => {} }, { get: (o, k) => k in o ? o[k] : (() => undefined) }); }; });
await A.click('#mm-shelf .mm-shr[data-vid="v7"] .uni-vc-info'); await A.waitForTimeout(300);
await A.click('#mm-shelf .mm-shr[data-vid="v9"] .uni-vc-info'); await A.waitForTimeout(700);
ck('YouTube が再生できないと返したら、段の中に理由と「YouTubeで開く」', await A.evaluate(() => { const t = document.getElementById('mm-dock-body').innerText; return t.includes('再生できません') && t.includes('ほかのサイトでの再生が許可されていません') && !!document.querySelector('#mm-dock-body a[href*="youtube.com/watch?v=v9"]'); }),
  await A.evaluate(() => document.getElementById('mm-dock-body').innerText.slice(0, 200)));
await A.evaluate(() => { window.getDriveTokenIfAvailable = () => 'tok'; window.__ensure = 0; window.ensureDriveToken = async () => { window.__ensure++; return null; }; window.getDriveAuthError = () => ''; });
// Picks は Picks タブと同じ（ループと ★ のブックマーク・v53.175）
await A.evaluate(() => { const v = window.videos.find(x => x.id === 'v13'); window.__v13 = JSON.stringify(v); v.bookmarks[0].star = 2; });
await A.click('#mm-shelf [data-shsrc="drill"]'); await A.waitForTimeout(300);
ck('Picks: ループと ★ のブックマークが並ぶ（★★ と名前）', await A.evaluate(() => { const r = document.querySelector('#mm-shelf .mm-shr[data-drill^="bm|v13|"]'); return !!r && r.innerText.includes('★★') && document.querySelectorAll('#mm-shelf .mm-shr[data-drill]').length === 3; }));
const nPk = Object.keys(await nodes()).length;
await A.evaluate(() => document.querySelector('#mm-shelf .mm-shr[data-drill^="bm|v13|"] .mm-shr-add').click()); await A.waitForTimeout(300);
ck('Picks: ★ も＋でマップに付けられる', Object.keys(await nodes()).length >= nPk && await A.evaluate(() => [...document.querySelectorAll('.mm-node .mm-vrow')].some(r => r.innerText.includes('vid13'))));
await A.keyboard.press('Control+z'); await A.waitForTimeout(200);
await A.evaluate(() => { const v = window.videos.find(x => x.id === 'v13'); const o = JSON.parse(window.__v13); Object.keys(v).forEach(k => delete v[k]); Object.assign(v, o); });
await A.click('#mm-shelf [data-shsrc="lib"]'); await A.waitForTimeout(400);
await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('マスター')).click()); await A.waitForTimeout(500);
await A.evaluate(() => window.uniClose?.()); await A.waitForTimeout(300);
await A.evaluate(() => { const v = window.videos.find(x => x.id === 'v11'); window.__v11 = JSON.stringify(v); v.pt = 'gdrive'; });
await A.click('#mm-shelf .mm-shr[data-vid="v11"] .uni-vc-info'); await A.waitForTimeout(1500);
ck('Drive の動画が読めなかったら、段の中に「再生に失敗しました」と「再認証して再生」（前は黒いまま）', await A.evaluate(() => { const t = document.getElementById('mm-dock-body').innerText; return t.includes('再生に失敗しました') && !!document.querySelector('#mm-dock-body .fc-vf-retry'); }),
  await A.evaluate(() => document.getElementById('mm-dock-body').innerText.slice(0, 200)));
await A.click('#mm-dock-body .fc-vf-retry'); await A.waitForTimeout(400);
ck('「再認証して再生」は認証をやり直す（できなければ再試行のボタン）', await A.evaluate(() => window.__ensure === 1 && /再試行/.test(document.querySelector('#mm-dock-body .fc-vf-retry')?.textContent || '')));
await A.evaluate(() => { const v = window.videos.find(x => x.id === 'v11'); Object.keys(v).forEach(k => delete v[k]); Object.assign(v, JSON.parse(window.__v11)); });
await A.click('#mm-back'); await A.waitForTimeout(300);
// 開いた Galaxy Fold（指で触る・幅 884）もスマホと同じすっきりした形（v53.175・オーナー「スマホみたいにスッキリ表示してよ」）
{ const cf = await b.newContext({ viewport: { width: 884, height: 800 }, hasTouch: true, locale: 'ja-JP' }); await cf.addInitScript(INIT, SEED);
  await cf.addInitScript(v => { if (!localStorage.getItem('wk_cv_views')) localStorage.setItem('wk_cv_views', v); }, JSON.stringify(VIEWS));
  const F = await open(cf);
  await F.evaluate(() => { document.getElementById('ob-start')?.remove(); window.mmOpenEditor({ mode: 'mind', name: 'M', layout: 'right', abState: {}, nodes: [{ id: 'n1', x: 0, y: 0, name: '中心' }], edges: [] }, () => {}); });
  await F.waitForTimeout(600);
  if (SHOT) await F.screenshot({ path: SHOT + '/fold.png' });
  const fl = await F.evaluate(() => { const vis = id => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none' && e.offsetWidth > 0; };
    const t = document.getElementById('mm-top').getBoundingClientRect(), bar = document.getElementById('mm-bar').getBoundingClientRect();
    return { top: Math.round(t.height), ly: vis('mm-ly-btn'), more: vis('mm-more'), right: vis('mm-ly-right'), barW: Math.round(bar.width), barB: Math.round(bar.bottom), lbl: document.getElementById('mm-shelf-btn')?.innerText }; });
  ck('開いた Fold: 上のバーは1行（並べ方は1つのボタン・⋯）・下のボタンは地図の上に浮かぶ列', fl.top <= 52 && fl.ly && fl.more && !fl.right && fl.barW < 884 && fl.barB < 800, JSON.stringify(fl));
  await cf.close(); }
ck('ボタンの名前は「動画の取込み」（v53.175・オーナー「動画の一覧というよりは動画の取込み」）', await A.evaluate(() => document.getElementById('mm-shelf-btn').textContent.includes('動画の取込み')));
console.log(fail ? `\n✗ ${fail} 件` : '\n✓ 全部OK'); await b.close(); srv.close(); process.exit(fail ? 1 : 0);
