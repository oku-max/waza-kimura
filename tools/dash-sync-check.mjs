// ═══ Dashboard の同期（v53.330）: 本物の firebase.js を偽のクラウドにつないで2端末 ═══
// 使い方: node tools/dash-sync-check.mjs
// 作る・直すがもう1台に届く（開き直し・開いたまま）・見出しの下に同期の状態・保存できなければ理由を赤で出す。偽のクラウドは cv-filter-memory-check から写した
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8363;
setTimeout(() => { console.log('⏱ 打ち切り'); process.exit(3); }, 150000).unref?.();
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
  for (const [k, v] of Object.entries(d)) { const ks = k.startsWith('\u0001') ? JSON.parse(k.slice(1)) : k.split('.'); let o = out; for (const x of ks.slice(0, -1)) { if (!o[x] || typeof o[x] !== 'object') o[x] = {}; o = o[x]; } o[ks[ks.length - 1]] = v; }
  CLOUD[p] = out; return ''; });
return ctx; }

const INIT = seed => {
  const K = '__fs';
  const all = async () => JSON.parse(await window.__fsAll());
  const put = async (p, d) => { await window.__fsPut(p, d === undefined ? null : JSON.stringify(d)); };
  window.__fsLog = [];
  const doc = p => ({
    get: async () => { if (window.__cvfFail && /cvFilters$/.test(p)) throw new Error('読めない'); const d = (await all())[p]; return { exists: d !== undefined, data: () => d && JSON.parse(JSON.stringify(d)), metadata:{} }; },
    set: async (d, opt) => { const bad = (v, inArr) => v === undefined || (Array.isArray(v) ? (inArr || v.some(x => bad(x, true))) : (v && typeof v === 'object' ? Object.values(v).some(x => bad(x, false)) : false));
      if (bad(d, false)) { const e = new Error('Function set() called with invalid data. Nested arrays are not supported'); e.code = 'invalid-argument'; throw e; }
      await window.__fsSet(p, JSON.stringify(d), !!(opt && opt.merge)); },
    update: async (...a) => { let d = a[0];
      if (a.length > 1) { d = {}; for (let i = 0; i < a.length; i += 2) { const k = a[i]; d[k && k.__fp ? '\u0001' + JSON.stringify(k.__fp) : k] = a[i + 1]; } }
      window.__fsLog.push(Object.keys(d));
      // 本物の Firestore と同じく、配列の中の配列・undefined は invalid-argument で断る（v53.332 まで偽物は通していた）
      const bad = (v, inArr) => v === undefined || (Array.isArray(v) ? (inArr || v.some(x => bad(x, true))) : (v && typeof v === 'object' ? Object.values(v).some(x => bad(x, false)) : false));
      if (Object.values(d).some(v => bad(v, false))) { const e = new Error('Function update() called with invalid data. Nested arrays are not supported'); e.code = 'invalid-argument'; throw e; }
      if (window.__wFail && /dashboard$/.test(p)) { const e = new Error('denied'); e.code = 'permission-denied'; throw e; }
      const r = await window.__fsUpdate(p, JSON.stringify(d)); if (r === 'not-found') { const e = new Error('No document to update'); e.code = 'not-found'; throw e; } },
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
  fsFn.FieldPath = function (...s) { this.__fp = s; };
  fsFn.FieldValue = { increment: n => n, arrayUnion: (...a) => ({ __au: a }), arrayRemove: (...a) => ({ __ar: a }), serverTimestamp: () => 0, delete: () => null };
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
  localStorage.setItem('wk_lang','ja'); localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now()));
};



const SEED = { 'users/u1/data/settings': { customViews: [], updatedAt:'2026-09-01' },
  'users/u1/videos.json': { videos:[{id:'v1',title:'A',channel:'ChA',addedAt:'2026-01-01'},{id:'v2',title:'B',channel:'ChB',addedAt:'2026-01-02'}], updatedAt:'x' } };
Object.assign(CLOUD, JSON.parse(JSON.stringify(SEED)));
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (!ok && d ? '  → ' + String(d).slice(0, 300) : '')); if (!ok) fail++; };
async function newCtx() { const ctx = await mkCtx(); await ctx.addInitScript(INIT, SEED); return ctx; }
async function open(ctx) { const pg = await ctx.newPage(); pg.on('dialog', d => d.accept()); const er = []; pg.on('pageerror', e => er.push(String(e))); pg.on('console', m => { if (/dashboard/.test(m.text())) console.log('    [console]', m.text().slice(0, 200)); });
  await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(4500); pg.__er = er; return pg; }
const wait = ms => new Promise(r => setTimeout(r, ms));
const dash = () => CLOUD['users/u1/data/dashboard'] || {};
const A = await open(await newCtx());
await A.evaluate(() => window.switchTab('dashboard')); await wait(600);
ck('A: Dashboard のタブが出る', await A.evaluate(() => getComputedStyle(document.getElementById('tnav-dashboard')).display !== 'none'));
await A.click('#db-ed'); await A.click('#db-add'); await A.click('[data-new="goal"]'); await wait(300);
await A.fill('.db-w[data-k^="free:"] [data-act="itext"]', 'A で書いた目標'); await wait(1500);
await A.click('.db-w[data-k="recent"] [data-act="size"][data-v="L"]'); await wait(800);
const c1 = dash();
ck('クラウドに自由なパーツと並びが入る', c1.cards && Object.values(c1.cards).some(c => c.items?.[0]?.text === 'A で書いた目標') && c1.layout?.list?.some(x => typeof x === 'string' && x.startsWith('free:')), JSON.stringify(c1).slice(0, 300));
const B = await open(await newCtx());
await B.evaluate(() => window.switchTab('dashboard')); await wait(800);
const b1 = await B.evaluate(() => ({ ks: [...document.querySelectorAll('#dbg .db-w')].map(w => w.dataset.k), t: [...document.querySelectorAll('#dbg [data-act="itext"]')].map(x => x.value) }));
ck('B を開くと A の自由なパーツと並びが出る', b1.t.includes('A で書いた目標') && b1.ks.some(k => k.startsWith('free:')), JSON.stringify(b1));
await A.fill('.db-w[data-k^="free:"] [data-act="itext"]', 'A で直した'); await wait(2500);
const b2 = await B.evaluate(() => [...document.querySelectorAll('#dbg [data-act="itext"]')].map(x => x.value));
ck('開いたままの B に A の変更が届く', b2.includes('A で直した'), JSON.stringify(b2));
await B.click('#db-ed'); await B.click('#db-add'); await B.click('[data-new="word"]'); await wait(300);
await B.fill('.db-w[data-k^="free:"]:last-child [data-act="itext"]', 'B の一言'); await wait(2500);
const a2 = await A.evaluate(() => [...document.querySelectorAll('#dbg [data-act="itext"]')].map(x => x.value));
ck('開いたままの A に B で作ったパーツが届く', a2.includes('B の一言') && a2.includes('A で直した'), JSON.stringify(a2));
const st1 = await A.evaluate(() => document.getElementById('db-sync')?.textContent || '');
ck('A の見出しの下に「同期中 · 最後に送った」が出る', /同期中 · 最後に送った \d+:\d\d/.test(st1), st1);
await A.evaluate(() => { window.__wFail = 1; }); await A.fill('.db-w[data-k^="free:"] [data-act="itext"]', '送れない変更'); await wait(1500);
const st2 = await A.evaluate(() => document.getElementById('db-sync')?.textContent || '');
ck('クラウドに保存できなかったら、理由（permission-denied）を赤で出す', /保存できませんでした（permission-denied/.test(st2) && !!(await A.$('#db-sync .bad')), st2);
ck('JS エラーなし', !A.__er.length && !B.__er.length, JSON.stringify([...A.__er, ...B.__er]));
await b.close(); srv.close();
console.log(fail ? `✗ Dashboard の同期: ${fail}件` : '✓ Dashboard の同期: 問題なし'); process.exit(fail ? 1 : 0);
