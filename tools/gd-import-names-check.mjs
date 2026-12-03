#!/usr/bin/env node
// ═══ Drive 取り込み: チャンネル名・プレイリスト名の欄（v53.172）═══
// 使い方: node tools/gd-import-names-check.mjs   （SHOT=ディレクトリ で画面を撮る）
//
// なぜ要るか（2026-12-01 オーナー「サジェストもないし、プレイリスト名を手入力しても無視されてフォルダ名にされる」）:
//   取り込みは pl: フォルダ名 || 入力した名前 だった。フォルダ名は必ず入っているので、欄に何を打っても無視され、
//   空欄にしても「プレイリストなし」にならなかった。
//   本物の index.html を偽の Drive につないで実際に取り込み、動画に入った pl / ch を見る。
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 150秒で打ち切り'); process.exit(3); }, 150000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8263;
const SHOT = process.env.SHOT || '';
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  if (p.startsWith('/api/')) { r.writeHead(200, {'Content-Type':'application/json'}); return r.end('{}'); }
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, {'Content-Type': MIME[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));

// ── 偽の Drive ──
const FOLDER = 'application/vnd.google-apps.folder';
const vid = (id, name) => ({ id, name, mimeType: 'video/mp4', videoMediaMetadata: { durationMillis: '300000' }, thumbnailLink: '' });
const DRIVE = {
  root: [{ id: 'fA', name: 'Triforce', mimeType: FOLDER }, { id: 'fB', name: '教則DL', mimeType: FOLDER }, { id: 'fC', name: '番号つき', mimeType: FOLDER }],
  fC:   [vid('c1', '1.00 Intro.mp4'), vid('c2', '1.01_Grips.mp4'), vid('c3', '2.04.5　Finish.mp4')],
  fA:   [{ id: 'fA1', name: 'ガード基礎', mimeType: FOLDER }, { id: 'fA2', name: 'パス', mimeType: FOLDER }],
  fA1:  [vid('a1', '01_クローズドガードの姿勢.mp4'), vid('a2', '02_ヒップバンプ.mp4')],
  fA2:  [vid('a3', '01_トレアンドパス.mp4'), vid('a4', '02_ニースライス.mp4')],
  fB:   [vid('b1', 'マイケ大浦_パスガードのエッセンス.mp4'), vid('b2', '宇原浩一_トップコントロール.mp4'), vid('b3', 'フットロック大全.mp4')],
};

const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const FB_STUB = `(function(){ if (window.firebase) return;
  const noop=()=>{}; const p=(v)=>Promise.resolve(v);
  const doc=()=>({ get:()=>p({exists:false,data:()=>({})}), set:()=>p(), update:()=>p(), delete:()=>p(), collection, onSnapshot:()=>noop });
  function collection(){ return { doc, get:()=>p({empty:true,docs:[],forEach:noop}), where(){return this}, orderBy(){return this}, limit(){return this}, onSnapshot:()=>noop }; }
  const auth=()=>({ onAuthStateChanged:(cb)=>{ setTimeout(()=>cb(null),0); return noop; }, signInWithPopup:()=>p({user:null}), signOut:()=>p(), currentUser:null });
  auth.GoogleAuthProvider=function(){ this.addScope=noop; this.setCustomParameters=noop; };
  const firestore=()=>({ collection, doc, settings:noop, batch:()=>({set:noop,update:noop,delete:noop,commit:()=>p()}), enablePersistence:()=>p(), runTransaction:()=>p() });
  firestore.FieldValue={ arrayUnion:(...a)=>a, arrayRemove:(...a)=>a, serverTimestamp:()=>new Date(), delete:()=>null };
  window.firebase={ initializeApp:()=>({}), apps:[], auth, firestore, storage:()=>({ ref:()=>({ put:()=>p(), getDownloadURL:()=>p('') }) }) };
 })();`;
const CACHE_KEY = (fs.readFileSync(path.join(ROOT, 'js/gdrive.js'), 'utf8').match(/CACHE_KEY\s*=\s*'([^']+)'/) || [])[1];
if (!CACHE_KEY) { console.log('✗ gdrive.js から CACHE_KEY を読めませんでした'); process.exit(1); }

let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 500) : '')); if (!ok) fail++; };

async function open(vp) {
  const ctx = await b.newContext({ viewport: vp, locale: 'ja-JP', hasTouch: vp.width < 600 });
  await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => r.abort());
  await ctx.route(/gstatic\.com\/firebasejs/i, r => r.fulfill({ status:200, contentType:'text/javascript', body: FB_STUB }));
  await ctx.route(/googleapis\.com\/drive\/v3\/files/, r => {
    const u = decodeURIComponent(r.request().url());
    const m = u.match(/'([^']+)' in parents/);
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ files: m ? (DRIVE[m[1]] || []) : [] }) });
  });
  await ctx.addInitScript((k) => { localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now()));
    localStorage.setItem(k, JSON.stringify({ token: 'fake', ts: Date.now() })); }, CACHE_KEY);
  await ctx.addInitScript(() => {
    const iv = setInterval(() => {
      if (!Array.isArray(window.videos) || typeof window.switchTab !== 'function') return;
      clearInterval(iv);
      if (window.videos.length) return;
      const mk = (i, ch, pl) => ({ id: 'v' + i, title: '動画' + i, pt: 'youtube', ytId: 'AAAAAAAAA' + (i % 10) + 'x', ch, channel: ch, pl, tb: [], cat: [], pos: [], tags: [], bookmarks: [] });
      [['Triforce','ガード基礎'],['Triforce','Triforce 2024'],['マイケ大浦','パスガード'],['宇原浩一','フットロック'],['Carpe Diem','']]
        .forEach(([ch, pl], i) => window.videos.push(mk(i, ch, pl)));
      window.AF?.();
    }, 50);
  });
  const pg = await ctx.newPage();
  pg.on('dialog', d => d.dismiss().catch(() => {}));
  pg.errs = [];
  pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not|YT\b/i.test(s)) pg.errs.push(s.split('\n')[0]); });
  await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await pg.waitForFunction(() => typeof window.switchImportTab === 'function' && (window.videos || []).length >= 5, null, { timeout: 15000 });
  await pg.waitForTimeout(1200);
  return { ctx, pg };
}
const hub = async (pg) => {
  await pg.evaluate(() => { window.saveUserData = async () => { window.__saved = (window.__saved || 0) + 1; }; openImportHub(); switchImportTab('gd'); });
  await pg.waitForSelector('#gd-browser-list .gdp-row', { timeout: 8000 });
  await pg.waitForTimeout(300);
};
const enter = async (pg, name) => { await pg.locator('#gd-browser-list .gdp-row[data-kind="folder"] .nm', { hasText: name }).first().click(); await pg.waitForTimeout(400); };
const pickFolder = async (pg, name) => { await pg.locator('#gd-browser-list .gdp-row[data-kind="folder"]', { hasText: name }).first().locator('.gdp-cb').click(); await pg.waitForTimeout(600); };
const got = (pg) => pg.evaluate(() => window.videos.filter(v => v.pt === 'gdrive').map(v => ({ id: v.id, pl: v.pl, ch: v.ch, channel: v.channel })));
const shot = async (pg, n) => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await pg.screenshot({ path: path.join(SHOT, n + '.png') }); } };

const run = (await import(path.join(ROOT, 'tools/gd-import-names-steps.mjs'))).default;
await run({ open, hub, enter, pickFolder, got, shot, ck });
await b.close(); srv.close();
console.log(fail ? `\n✗ ${fail} 件 失敗` : '\n✓ gd-import-names-check 通過');
process.exit(fail ? 1 : 0);
