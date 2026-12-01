// ═══ マインドマップに動画を付ける: カスタムリスト・ドリルは既存の窓で選ぶ（v53.114）═══
// 使い方: node tools/mm-pick-check.mjs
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
const PORT = 8293;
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
const vbefore = JSON.stringify(await A.evaluate(() => window.videos));
const viewsBefore = JSON.stringify(await views(A));
const hasDrillApi = await A.evaluate(() => typeof window.wkDrills?.list === 'function');
ck('前提: ドリルの窓口がある', hasDrillApi);
await A.evaluate(() => {
  const now = Date.now();
  const st = { uid: 'u1', items: { dX: { id: 'dX', vid: 'v4', title: 'ベータのドリル', a: 12, b: 34, created: now, at: now } }, menus: {} };
  localStorage.setItem('wk_drills', JSON.stringify(st));
});
await reload(A);
const drillCnt = await A.evaluate(() => (window.wkDrills.list() || []).length);
ck('前提: ドリルが読める', drillCnt >= 1, drillCnt);
const dBefore = JSON.stringify(await A.evaluate(() => window.wkDrills.list()));
const openMap = () => A.evaluate(() => { document.getElementById('ob-start')?.remove(); window.__mmSaved = null; window.mmOpenEditor({ mode: 'mind', name: 'M', abState: {}, nodes: [{ id: 'n1', x: 0, y: 0, name: '中心' }, { id: 'n2', x: 0, y: 0, name: '' }, { id: 'n3', x: 0, y: 0, name: '' }],
  edges: [{ id: 'e1', from: 'n1', to: 'n2', label: '' }, { id: 'e2', from: 'n1', to: 'n3', label: '' }] }, d => { window.__mmSaved = JSON.parse(JSON.stringify(d)); }); });
await openMap(); await A.waitForTimeout(500);
const attach = async nid => { await A.click(`.mm-node[data-id="${nid}"]`); await A.waitForTimeout(100); await A.click('#mm-k-att'); await A.waitForTimeout(100); };
// ── カスタムリスト ──
await attach('n2'); await A.click('#mm-menu >> text=カスタムリストから'); await A.waitForTimeout(400);
const SHOT = process.env.SHOT; if (SHOT) await A.screenshot({ path: SHOT + '/mm-pick-list.png' });
ck('リスト: ライブラリと同じリストの窓（.cv-picker-modal）が開く', await vis('#cv-picker-overlay .cv-picker-modal'));
ck('リスト: 選ぶだけの窓（マスター・新しく作る・編集・整理は出さない）', await A.evaluate(() => { const t = document.getElementById('cv-picker-overlay').innerText;
  return !t.includes('マスター') && !document.querySelector('#cv-picker-overlay .cv-picker-new') && !document.querySelector('#cv-picker-overlay .cv-picker-edit-btn') && !document.querySelector('#cv-picker-overlay .cv-picker-organize-btn') && t.includes('手動・表'); }));
ck('リスト: 本数は一覧と同じ（アーカイブを数えない）', await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('手動・表'))?.innerText.includes('8本')));
await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('手動・表')).click()); await A.waitForTimeout(600);
ck('リスト: リストを押すと、ライブラリから選ぶときと同じフィルターの窓が開く', await A.evaluate(() => document.getElementById('uni-popup')?.classList.contains('open')));
const uniVids = () => A.evaluate(() => [...document.querySelectorAll('#uni-popup .uni-vc-row')].map(r => r.getAttribute('onclick') || '').map(s => (s.match(/'(v\d+)'/) || [])[1]).filter(Boolean));
if (SHOT) await A.screenshot({ path: SHOT + '/mm-pick-list-videos.png' });
const uv = await uniVids();
ck('リスト: 窓の動画はそのリストの動画だけ（アーカイブなし）', uv.length === 8 && uv.every(id => ['v1','v2','v3','v4','v6','v9','v12','v15'].includes(id)), JSON.stringify(uv));
ck('リスト: サムネイルつき', await A.evaluate(() => !!document.querySelector('#uni-popup .uni-vc-row .uni-vc-thumb')));
ck('リスト: 開いているリスト（ライブラリ）は変えない', await A.evaluate(() => !window._cvCurId?.() ));
await A.evaluate(() => [...document.querySelectorAll('#uni-popup .uni-vc-row')].find(r => (r.getAttribute('onclick') || '').includes("'v6'")).click()); await A.waitForTimeout(600);
ck('リスト: 押した動画がノードに付き、窓が閉じる', await A.evaluate(() => !!document.querySelector('.mm-node[data-id="n2"] .mm-vrow') && !document.getElementById('uni-popup').classList.contains('open')));
// ── ドリル ──
await attach('n3'); await A.click('#mm-menu >> text=LOOP ループ'); await A.waitForTimeout(600);
ck('ドリル: Drill タブと同じフィルターの窓が開き、ドリルがサムネつきで並ぶ', await A.evaluate(() => document.getElementById('uni-popup').classList.contains('open') && [...document.querySelectorAll('#uni-popup .uni-vc-row')].some(r => r.innerText.includes('ベータのドリル')) && !!document.querySelector('#uni-popup .uni-vc-row .uni-vc-thumb')));
if (SHOT) await A.screenshot({ path: SHOT + '/mm-pick-drill.png' });
ck('ドリル: 列の見出しが「押したドリルを付けます」', await A.evaluate(() => document.getElementById('uni-popup').innerText.includes('押したループを付けます')));
await A.evaluate(() => [...document.querySelectorAll('#uni-popup .uni-vc-row')].find(r => r.innerText.includes('ベータのドリル')).click()); await A.waitForTimeout(600);
ck('ドリル: 押すと窓が閉じ、ドリルの回す画面は開かない', await A.evaluate(() => !document.getElementById('uni-popup').classList.contains('open') && !document.querySelector('#drr-ov, .drr-ov, #drill-run')?.offsetParent));
// 保存して中身を見る
await A.evaluate(() => document.getElementById('mm-back')?.click()); await A.waitForTimeout(500);
const sv = await A.evaluate(() => window.__mmSaved);
const nd = id => sv?.nodes?.find(x => x.id === id);
ck('保存: リストから付けた動画（ライブラリから付けたのと同じ形）', nd('n2')?.content?.videoId === 'v6' && nd('n2')?.content?.type === 'video', JSON.stringify(nd('n2')));
ck('保存: ドリルの動画・区間がループ・名前は空ならドリル名', nd('n3')?.content?.videoId === 'v4' && sv.abState?.n3?.a === 12 && sv.abState?.n3?.b === 34 && sv.abState?.n3?.looping === true && nd('n3')?.name === 'ベータのドリル', JSON.stringify({ n: nd('n3'), ab: sv?.abState?.n3 }));
// 選ぶ状態が残らない: ふだんの窓に戻る
await A.evaluate(() => window.uniOpen('src', 'drill')); await A.waitForTimeout(400);
ck('後: Drill の窓をふだんどおり開くと「該当ドリル」（選ぶ状態は残らない）', await A.evaluate(() => document.getElementById('uni-popup').innerText.includes('該当') && !document.getElementById('uni-popup').innerText.includes('押したループ') && !window._drillUni.pick));
await A.evaluate(() => window.uniClose()); await A.evaluate(() => window.cvOpenViewPicker()); await A.waitForTimeout(300);
ck('後: リストの窓をふだんどおり開くとマスター・新しく作るが出る', await A.evaluate(() => document.getElementById('cv-picker-overlay').innerText.includes('マスター') && !!document.querySelector('#cv-picker-overlay .cv-picker-new')));
await A.evaluate(() => window._closePicker());
ck('動画・リスト・ドリルのデータを1文字も変えない', JSON.stringify(await A.evaluate(() => window.videos)) === vbefore && JSON.stringify(await views(A)) === viewsBefore && JSON.stringify(await A.evaluate(() => window.wkDrills.list())) === dBefore);
// ── 何も絞っていないライブラリ／選んだリストの中身だけから選ぶ（v53.146・オーナー「直近の表示されているリストが表示されるのがおかしい」「ラッソーを選んでいるのに今のリストでフィルターされた状態」）──
await A.evaluate(() => window.mmClose?.()); await A.evaluate(() => document.getElementById('mm-back')?.click()); await A.waitForTimeout(300);
await A.evaluate(() => window._cvPickerSelect('DT')); await A.waitForTimeout(1500);
await A.evaluate(() => window.wkSetSearchWord?.('vid')); await A.evaluate(() => window.AF?.()); await A.waitForTimeout(1200);
const libState = () => A.evaluate(() => ({ cur: window._cvCurId?.(), ch: [...(window.filters?.channel || [])].join(), q: window.wkSearchWord?.() }));
const before = await libState();
const cvfBefore = JSON.stringify(CLOUD['users/u1/data/cvFilters'] || null);
ck('前提: ライブラリで条件で作ったリスト（チャンネル C1）を開き、検索語も入っている', before.cur === 'DT' && before.ch.includes('C1') && before.q === 'vid', JSON.stringify(before));
await openMap(); await A.waitForTimeout(500);
await attach('n2'); await A.click('#mm-menu >> text=ライブラリから'); await A.waitForTimeout(700);
const pickState = () => A.evaluate(() => ({ pills: document.getElementById('uni-pills')?.children.length || 0, pillText: document.getElementById('uni-pills')?.innerText, rows: [...document.querySelectorAll('#uni-popup .uni-vc-row')].map(r => (r.getAttribute('onclick') || '').match(/'(v\d+)'/)?.[1]).filter(Boolean) }));
let ps = await pickState(); const allIds = await A.evaluate(() => window.videos.filter(v => !v.archived).map(v => v.id).sort().join());
ck('ライブラリから: 何も絞っていない（選択中なし）・全部の動画（アーカイブなし）が並ぶ', (ps.pills === 0 || ps.pillText.trim() === 'なし') && ps.rows.slice().sort().join() === allIds, JSON.stringify(ps));
await A.evaluate(() => window.uniClose()); await A.waitForTimeout(400);
ck('ライブラリから: 閉じるとライブラリは元のリスト・絞り込み・検索語のまま', JSON.stringify(await libState()) === JSON.stringify(before), JSON.stringify(await libState()));
await attach('n2'); await A.click('#mm-menu >> text=カスタムリストから'); await A.waitForTimeout(400);
await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('条件・カード')).click()); await A.waitForTimeout(700);
ps = await pickState(); const dcIds = await A.evaluate(() => window._cvViewVideos((window._cvGetViews() || []).find(v => v.id === 'DC')).map(v => v.id).sort().join());
ck('カスタムリストから: 選んだリスト（条件・カード）の中身だけ・選択中はそのリストの条件（P1・P2・T1）だけで、ライブラリの絞り込み（C1）を持ち込まない（v53.162 から条件のリストは条件を選んだ状態で開く）', ps.pillText.includes('P1') && ps.pillText.includes('P2') && ps.pillText.includes('T1') && !ps.pillText.includes('C1') && dcIds.length > 0 && ps.rows.slice().sort().join() === dcIds, JSON.stringify({ ps, dcIds }));
await A.evaluate(() => window.uniClose()); await A.waitForTimeout(1600);
await attach('n2'); await A.click('#mm-menu >> text=カスタムリストから'); await A.waitForTimeout(400);
await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('語で作ったリスト')).click()); await A.waitForTimeout(700);
ps = await pickState(); const dwIds = await A.evaluate(() => window.videos.filter(v => !v.archived && v.title.includes('beta')).map(v => v.id).sort().join());
ck('カスタムリストから: 語で作ったリスト（beta）は語に当たる動画だけ（v53.160 まで全部の動画が出ていた）', ps.rows.slice().sort().join() === dwIds, JSON.stringify({ ps, dwIds }));
await A.evaluate(() => window.uniClose()); await A.waitForTimeout(1600);
await attach('n2'); await A.click('#mm-menu >> text=カスタムリストから'); await A.waitForTimeout(400);
await A.evaluate(() => [...document.querySelectorAll('#cv-picker-overlay .cv-picker-item')].find(r => r.innerText.includes('条件・表')).click()); await A.waitForTimeout(700);
ck('カスタムリストから: 条件で作ったリストは条件（C1）が選ばれた状態の窓・ほかのチャンネルも選べる（v53.162）', await A.evaluate(() => !!document.querySelector('#uni-popup .uni-row.on[data-k="channel"][data-n="C1"]') && !!document.querySelector('#uni-popup .uni-row[data-k="channel"][data-n="C2"]')));
await A.evaluate(() => window.uniClose()); await A.waitForTimeout(1600);
ck('カスタムリストから: 閉じるとライブラリは元のまま', JSON.stringify(await libState()) === JSON.stringify(before), JSON.stringify(await libState()));
ck('選ぶ窓を開いて閉じても、開いているリストの「前回の絞り込み」をクラウドに書かない', JSON.stringify(CLOUD['users/u1/data/cvFilters'] || null) === cvfBefore);
console.log(fail ? `\n✗ ${fail} 件` : '\n✓ 全部OK'); await b.close(); srv.close(); process.exit(fail ? 1 : 0);
