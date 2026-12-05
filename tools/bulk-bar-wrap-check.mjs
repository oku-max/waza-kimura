// ═══ まとめて選択のバーが狭い画面で全部見えること（v53.194） ═══
// 使い方: node tools/bulk-bar-wrap-check.mjs
// オーナー「スマホの狭い画面だと一括編集のボタンが全部表示されない」。バーが1行のままで画面の右へはみ出していた。
// 狭い画面ではボタンを折り返して2行にする。カード・テーブルの両方、390px・360px・PC で見る。
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 90秒で打ち切り'); process.exit(3); }, 90000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8271;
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
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 300) : '')); if (!ok) fail++; };
const wait = ms => pg.waitForTimeout(ms);
await pg.evaluate(() => {
  window.libSbClose?.();
  window.videos.length = 0;
  for (let i = 1; i <= 6; i++) window.videos.push({ id:'v'+i, pt:'youtube', title:'動画'+i, ch:'ch', tb:[], cat:[], pos:[], tags:[], memo:'' });
  window.AF?.();
});
await wait(500);
const measure = (host) => pg.evaluate((host) => {
  const bar = document.querySelector(host + ' .bulk-inline.active');
  if (!bar) return { none: true };
  const W = document.documentElement.clientWidth;
  const out = [...bar.children].filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim().slice(0, 8), l: Math.round(r.left), r: Math.round(r.right) }; })
    .filter(x => x.l < -1 || x.r > W + 1);
  const tops = [...bar.children].filter(e => e.tagName === 'BUTTON').map(e => e.getBoundingClientRect().top).sort((a, b) => a - b);
  const rows = tops.reduce((n, t, i) => n + (i && t - tops[i - 1] > 8 ? 1 : 0), 1);
  return { W, out, rows, pageX: document.documentElement.scrollWidth > W + 1 ? document.documentElement.scrollWidth : 0 };
}, host);
for (const [w, h] of [[390, 844], [360, 740], [1300, 850]]) {
  await pg.setViewportSize({ width: w, height: h }); await wait(300);
  for (const view of ['card', 'table']) {
    await pg.evaluate(v => { window.exitBulk?.(); window._cvSetView(v); }, view); await wait(500);
    await pg.evaluate(v => window.enterBulk(v === 'table' ? 'organize' : undefined), view); await wait(500);
    if (process.env.SHOT) await pg.screenshot({ path: `${process.env.SHOT}/bulk-${w}-${view}.png`, clip: { x: 0, y: 0, width: w, height: 260 } });
    const m = await measure(view === 'table' ? '#lib-org-host' : '#lib-card-host');
    ck(`${w}px ${view === 'table' ? 'テーブル' : 'カード'}: バーのボタンが全部画面の中` + (w >= 1000 ? '・1行' : ''),
      !m.none && m.out.length === 0 && !m.pageX && (w < 1000 || m.rows === 1), m);
  }
}
await pg.evaluate(() => window.exitBulk?.());
ck('エラーなし', errs.length === 0, errs);
await b.close(); srv.close();
console.log(fail ? `✗ ${fail}件` : '✓ すべて通過');
process.exit(fail ? 1 : 0);
