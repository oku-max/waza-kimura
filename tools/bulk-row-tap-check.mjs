// ═══ まとめて選択中に表の行を押したとき（v53.190） ═══
// 使い方: node tools/bulk-row-tap-check.mjs
// オーナー「一括編集状態でトラックをクリックするとｖパネルに移行してしまう」。
// まとめて選択中は、サムネ・タイトルを押すとその行のチェックの付け外し（動画は開かない）。ふだんは今までどおり。
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 90秒で打ち切り'); process.exit(3); }, 90000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8263;
const LOC = process.argv[2] === 'en' ? 'en' : 'ja';
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, {'Content-Type': MIME[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, locale: LOC === 'en' ? 'en-US' : 'ja-JP' });
await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => r.abort());
// Firebase は読めないと index.html の本体（module）ごと止まるので、何もしない偽物を返す（ログインしていない状態）
const FB_STUB = `(function(){ if (window.firebase) return;
  const noop=()=>{}; const p=(v)=>Promise.resolve(v);
  const doc=()=>({ get:()=>p({exists:false,data:()=>({})}), set:()=>p(), update:()=>p(),
                   delete:()=>p(), collection, onSnapshot:()=>noop });
  function collection(){ return { doc, get:()=>p({empty:true,docs:[],forEach:noop}),
                                  where(){return this}, orderBy(){return this}, limit(){return this},
                                  onSnapshot:()=>noop }; }
  const auth=()=>({ onAuthStateChanged:(cb)=>{ setTimeout(()=>cb(null),0); return noop; },
                    signInWithPopup:()=>p({user:null}), signOut:()=>p(), currentUser:null });
  auth.GoogleAuthProvider=function(){ this.addScope=noop; this.setCustomParameters=noop; };
  const firestore=()=>({ collection, doc, settings:noop, batch:()=>({set:noop,update:noop,delete:noop,commit:()=>p()}),
                         enablePersistence:()=>p(), runTransaction:()=>p() });
  firestore.FieldValue={ arrayUnion:(...a)=>a, arrayRemove:(...a)=>a, serverTimestamp:()=>new Date(), delete:()=>null };
  window.firebase={ initializeApp:()=>({}), apps:[], auth, firestore,
                    storage:()=>({ ref:()=>({ put:()=>p(), getDownloadURL:()=>p('') }) }) };
 })();`;
await ctx.route(/gstatic\.com\/firebasejs/i, r => r.fulfill({ status:200, contentType:'text/javascript', body: FB_STUB }));
await ctx.addInitScript(l => { localStorage.setItem('wk_lang', l); }, LOC);
const VIEWS = [{ id:'_a', label:'リストA', saveMode:'static', viewType:'table', videoIds:['v1','v2','v3'],
  columns:[{ id:'col201', type:'text', label:'メモX' }], rowData:{ v1:{ col201:'b' }, v2:{ col201:'c' }, v3:{ col201:'a' } } }];
await ctx.addInitScript(v => { localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now()));
  if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem('__seeded','1'); localStorage.setItem('wk_cv_views', JSON.stringify(v)); } }, VIEWS);
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.dismiss().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.waitForTimeout(2500);
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 300) : '')); if (!ok) fail++; };
const wait = ms => pg.waitForTimeout(ms);
await pg.evaluate(() => {
  window.libSbClose?.();
  window.videos.length = 0;
  [['v1','Tb','chb'],['v2','Tc','chc'],['v3','Ta','cha']].forEach(([id,t,ch]) => window.videos.push({ id, pt:'youtube', title:t, ch, tb:[], cat:[], pos:[], tags:[], memo:'' }));
  window.__vsnap = JSON.stringify(window.videos);
  window._cvSetView('table');
});
await wait(700);

// マスターの表・ふだん → 行を押すと再生の段か動画パネル（今までどおり）。まとめて選択中 → チェックだけ
await pg.evaluate(() => { window.__opened = []; const o = window.openVPanel; window.openVPanel = id => { window.__opened.push(id); };
  const d = window.wkRowDock; window.wkRowDock = id => { window.__opened.push(id); }; });
await pg.click('#org-row-v1 .org-title-text'); await wait(300);
ck('① ふだん: タイトルを押すと動画が開く（今までどおり）', (await pg.evaluate(() => window.__opened.join(','))) === 'v1');
await pg.evaluate(() => { window.__opened.length = 0; window.enterBulk('organize'); }); await wait(500);
const pre = await pg.evaluate(() => ({ bulk: !!window.bulkMode, cb: !!document.getElementById('org-cb-v2') }));
ck('② まとめて選択に入るとチェックの列が出る', pre.bulk && pre.cb, pre);
await pg.click('#org-row-v2 .org-title-text'); await wait(300);
let r = await pg.evaluate(() => ({ op: window.__opened.join(','), sel: [...window.selIds].join(','), cb: document.getElementById('org-cb-v2')?.checked, vp: document.getElementById('vpanel')?.classList.contains('open') }));
ck('③ まとめて選択中: タイトルを押すと動画は開かず、その行にチェックが入る', r.op === '' && r.sel === 'v2' && r.cb === true && !r.vp, r);
await pg.click('#org-row-v3 img.org-thumb'); await wait(300);
r = await pg.evaluate(() => ({ op: window.__opened.join(','), sel: [...window.selIds].sort().join(','), bar: document.body.textContent.includes('2本を選択中') }));
ck('④ サムネを押しても同じ（2本を選択中）', r.op === '' && r.sel === 'v2,v3' && r.bar, r);
await pg.click('#org-row-v2 .org-title-text'); await wait(300);
r = await pg.evaluate(() => ({ op: window.__opened.join(','), sel: [...window.selIds].join(','), cb: document.getElementById('org-cb-v2')?.checked }));
ck('⑤ もう一度押すと外れる', r.op === '' && r.sel === 'v3' && r.cb === false, r);
ck('⑥ 動画のデータは変わらない', (await pg.evaluate(() => JSON.stringify(window.videos) === window.__vsnap)));
ck('JSエラーなし', errs.length === 0, errs);
console.log(fail ? `\n✗ ${fail}件ずれ` : '\n✓ まとめて選択中は、行を押すとチェックの付け外し');
await b.close(); srv.close(); process.exit(fail ? 1 : 0);
