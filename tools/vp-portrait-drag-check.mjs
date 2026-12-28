// ═══ 縦向きの動画パネル: 動画の下の線を上下に引いて、動画と下の欄の割合を変える（v53.354・js/vpanel.js） ═══
// 使い方: node tools/vp-portrait-drag-check.mjs（SHOT=ディレクトリ で撮る）。本物の index.html を開き、指のドラッグを送って:
//   ① 縦向きは動画の下につまみ ② 上へ引くと動画が低くなり下の欄が広がる ③ 下へ引き切ると元の大きさ・覚えを消す
//   ④ いちばん低くても120 ⑤ 閉じて開き直しても同じ高さ ⑥ 題名の段を畳んでいても効く ⑦ 横向きはつまみ無し・高さの上限なし
//   ⑧ 表示の大きさ1.25でも指の動きどおり ⑨ 動画のデータを変えない
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 打ち切り'); process.exit(3); }, 120000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8473;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (!ok && d !== undefined ? '  → ' + JSON.stringify(d).slice(0, 400) : '')); if (!ok) fail++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
// SHOT=ディレクトリ を付けると、途中の画面を撮る（目で確かめる用）
const shot = async (pg, name) => { if (process.env.SHOT) await pg.screenshot({ path: path.join(process.env.SHOT, name + '.png'), fullPage: false }); };

// 偽の YouTube: 時刻だけ進む。window.__yt に作ったプレーヤーを並べる
const FAKE_YT = () => {
  window.__yt = [];
  function Player(el, opts) {
    const st = { t: Number(opts?.playerVars?.start) || 0, playing: false, rate: 1, vid: opts?.videoId, dead: false, el };
    const node = typeof el === 'string' ? document.getElementById(el) : el;
    if (node) { const f = document.createElement('iframe'); f.dataset.fakeYt = '1'; node.replaceWith ? node.appendChild(f) : 0; }
    let last = performance.now();
    const iv = setInterval(() => { const n = performance.now(); if (st.playing && !st.dead) st.t += (n - last) / 1000 * st.rate; last = n; }, 50);
    const api = {
      __st: st,
      getCurrentTime: () => st.t, seekTo: (t) => { st.t = t; }, playVideo: () => { st.playing = true; opts?.events?.onStateChange?.({ data: 1 }); },
      pauseVideo: () => { st.playing = false; opts?.events?.onStateChange?.({ data: 2 }); },
      getPlayerState: () => st.playing ? 1 : 2, setPlaybackRate: r => { st.rate = r; }, getPlaybackRate: () => st.rate,
      getAvailablePlaybackRates: () => [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2], getDuration: () => Number((window.videos || []).find(v => v.id === st.vid)?.duration) || 1800,
      getVideoData: () => ({ video_id: st.vid }), destroy: () => { st.dead = true; clearInterval(iv); },
      loadVideoById: o => { st.vid = o.videoId || o; st.t = o.startSeconds || 0; },
    };
    const px = new Proxy(api, { get: (o, k) => k in o ? o[k] : (() => undefined) });
    window.__yt.push(px);
    setTimeout(() => { opts?.events?.onReady?.({ target: px }); if (opts?.playerVars?.autoplay) px.playVideo(); }, 30);
    return px;
  }
  window.YT = { Player, PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 } };
};



const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, locale: 'ja-JP', hasTouch: true, isMobile: true });
await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => r.abort());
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
await ctx.route(/gstatic\.com\/firebasejs/i, r => r.fulfill({ status: 200, contentType: 'text/javascript', body: FB_STUB }));
await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done', '1'); localStorage.setItem('wk_hint_ts', String(Date.now())); localStorage.setItem('wk_vpTabs', JSON.stringify({ l: 'bm', r: 'memo', p: 'memo' })); });   // 長いメモをスクロールする（v53.349 からタブ）
await ctx.addInitScript(FAKE_YT);
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.accept().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.waitForFunction(() => window.openVPanel && window.wkHeadHide && window.wkVpDrawerToggle && window.videos);
const ID = 'AAAAAAAAAAA';
await pg.evaluate(ID => {
  window.videos.length = 0;
  const memo = Array.from({ length: 60 }, (_, i) => '<div>メモの行 ' + i + ' 襟は鎖骨の真上を持つ。鎖骨の下だと、体重をかけられた時にフレームが効かない。</div>').join('');
  window.videos.push({ id: ID, ytId: ID, pt: 'youtube', title: 'Mikey Musumeci - DeLaRiva - Part 1-1', channel: 'Mikey', duration: 3800, tb: [], cat: [], pos: [], tags: [], memo, bookmarks: [{ time: 0, label: 'イントロ', note: '' }] });
  window.__saves = 0; window.debounceSave = () => { window.__saves++; }; window.saveUserData = window.debounceSave;
  window.openVPanel(ID);
  window.__snapV = JSON.stringify(window.videos);
}, ID);
await pg.waitForSelector('#vp-bm-list-' + ID, { state: 'attached' });
await pg.waitForFunction(() => window._vpDrillKit.now() != null);
const play = on => pg.evaluate(on => window.__yt.filter(p => !p.__st.dead).forEach(p => on ? p.playVideo() : p.pauseVideo()), on);
const st = () => pg.evaluate(() => {
  const ta = document.getElementById('vpanel-title-area'), s = document.getElementById('vp-hh-strip'), ew = document.getElementById('vpanel-edit-wrap');
  return { ta: Math.round(ta.getBoundingClientRect().height), strip: s ? getComputedStyle(s).display : 'none', edit: Math.round(ew.clientHeight), hidden: window.wkHeadHide.hidden(), fold: !!document.getElementById('vp-hh-fold'), fl: document.getElementById('vp-hh-fold')?.textContent };
});
const scrollTo = async y => { await pg.evaluate(y => { const e = document.getElementById('vpanel-edit-wrap'); e.scrollTop = y; }, y); await wait(150); };
const setMode = async m => { await pg.evaluate(m => window.wkHeadHide.set(m), m); await scrollTo(0); await wait(500); };
await play(true);
await wait(800);

const cdp = await ctx.newCDPSession(pg);
const g = () => pg.evaluate(() => {
  const r = i => document.getElementById(i).getBoundingClientRect();
  const bar = document.getElementById('vpanel-row-resizer'), br = bar.getBoundingClientRect(), v = r('vpanel-iframe-container');
  return { shown: getComputedStyle(bar).display !== 'none', x: br.left + br.width / 2, y: br.top + br.height / 2, barTop: Math.round(br.top), barH: br.height,
    vh: v.height, vw: v.width, vb: Math.round(v.bottom), ta: Math.round(r('vpanel-title-area').top), edit: document.getElementById('vpanel-edit-wrap').clientHeight,
    ls: localStorage.getItem('wk_vpVideoH') };
});
const drag = async dy => {
  const a = await g();
  const pt = y => [{ x: a.x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(a.y) });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(a.y + dy * i / 8) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(250);
};
const near = (a, b, t = 3) => Math.abs(a - b) <= t;

const saves0 = await pg.evaluate(() => window.__saves);
const data0 = await pg.evaluate(() => JSON.stringify(window.videos));
const s0 = await g();
await shot(pg, 'p0');
ck('① 縦向きは動画のすぐ下につまみ（題名の段の上）・動画は幅いっぱいの16:9・何も覚えていない', s0.shown && near(s0.barTop, s0.vb, 1) && s0.ta >= s0.barTop + s0.barH - 1 && near(s0.vw, 390, 1) && near(s0.vh, 390 * 9 / 16, 1) && s0.ls === null, s0);

await drag(-60);
const s1 = await g();
await shot(pg, 'p1');
ck('② 上へ引くと動画が低くなり（幅はそのまま）下の欄が同じだけ広がる・この端末に覚える', near(s1.vh, s0.vh - 60) && near(s1.vw, s0.vw, 1) && near(s1.edit, s0.edit + 60) && Number(s1.ls) === Math.round(s1.vh), { s0, s1 });

await drag(300);
const s2 = await g();
ck('③ 下へ引き切ると元の大きさまで（それより大きくならない）・覚えを消す', near(s2.vh, s0.vh, 1) && s2.ls === null && near(s2.edit, s0.edit), { s0, s2 });

await drag(-500);
const s3 = await g();
ck('④ いっぱいまで上へ引いても動画は120残る', near(s3.vh, 120, 1) && s3.ls === '120', s3);

await drag(40);
const s4 = await g();
const saves1 = await pg.evaluate(() => window.__saves);
const data1 = await pg.evaluate(() => JSON.stringify(window.videos));
await pg.evaluate(() => window.closeVPanel());
await wait(400);
await pg.evaluate(ID => window.openVPanel(ID), ID);
await wait(900);
const s5 = await g();
ck('⑤ 閉じて開き直しても同じ高さ', near(s4.vh, 160) && near(s5.vh, s4.vh, 1), { s4, s5 });

await pg.evaluate(() => window.wkHeadHide.set('manual'));
await wait(900);
await pg.click('#vp-hh-fold'); await wait(600);
const s6 = await g();
await drag(-30);
const s7 = await g();
ck('⑥ 上の操作の段を畳んでいてもつまみで変えられる', (await pg.evaluate(() => window.wkHeadHide.hidden())) && s6.shown && near(s7.vh, s6.vh - 30), { s6, s7 });
await shot(pg, 'p-manual');
await pg.evaluate(() => window.wkHeadHide.set('always'));
await wait(600);

await pg.setViewportSize({ width: 800, height: 390 });
await wait(900);
const s8 = await g();
ck('⑦ 横向きはつまみを出さず、高さの上限も掛けない', !s8.shown && near(s8.vh, s8.vw * 9 / 16, 2), s8);
await pg.setViewportSize({ width: 390, height: 800 });
await wait(900);
const s9 = await g();
ck('⑦ 縦に戻すと前の高さ', s9.shown && near(s9.vh, s7.vh, 1), { s7, s9 });

await pg.evaluate(() => { document.body.style.zoom = '1.25'; window.dispatchEvent(new Event('resize')); });
await wait(900);
await drag(400);
const z0 = await g();
await drag(-50);
const z1 = await g();
ck('⑧ 表示の大きさ1.25でも、指で動かした分だけ縮む', z0.ls === null && near(z0.vh - z1.vh, 50, 4), { z0, z1 });

ck('⑨ ドラッグは保存を呼ばない・動画のデータは変えない・エラーなし', saves1 === saves0 && data1 === data0 && errs.length === 0, { errs, saves0, saves1 });

console.log(fail ? `✗ ${fail}件` : '✅ すべて通過');
await b.close(); srv.close(); process.exit(fail ? 1 : 0);
