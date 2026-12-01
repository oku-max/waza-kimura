// ═══ スマホ横向きで、スキップの列が画面の中に収まること（v53.142・オーナー「横向きのデフォルトはスキップボタンが表示されているはずだった」） ═══
// 使い方: node tools/vp-landscape-check.mjs。本物の index.html を 780×340（指で触る端末）で開き、スキップの列（#vpanel-ctrl-row2）の下の端を測る。
// ① 題名の長さ・画面の高さを変えても収まる ② 幅を決めた後に題名の欄が高くなっても測り直して収まる ③ 見えている高さ（visualViewport）が innerHeight より小さくても収まる
// 使い方: node tools/vp-drawer-check.mjs（SHOT=ディレクトリ で画面を撮る・W=390 で幅を1つに）。本物の index.html で:
//   ① 最初はショートカットなし・上の列の LOOP とブックマークの見出しの「LOOP ここから」「AI」「＋ 現在位置でブックマーク」は無い・メモの ⏱ 🖼 は残る
//   ② ⚙ で引き出し: 字幕／再生／残す／AI／その他・線で区切る・画面に収まる・字幕が無ければ要約は押せない
//   ③ 再生の切り替えは開いたまま・速度　④ ブックマーク・ループを作る（2回押し）は今までのボタンと同じ
//   ⑤ この端末で撮れないなら写真は押せない　⑥ ショートカットは4つまで・⚙ と ☰ の間・押すと同じ動き・アカウントに送る
//   ⑩ 残すの「タグ・情報」で下の欄を引き出しの中へ　⑪ ブックマーク・メモを畳む　⑫ スナップショット・タグも畳む・狭い列でも見出しの名前が折れない
//   ⑦ 設定の画面でも選べる　⑧ 新しい方を採る・既定（何も選んでいない）は送らない・ほかのアカウントの控えは使わない
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 打ち切り'); process.exit(3); }, 120000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8394;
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


const W = 780;
for (const width of W ? [W] : [1300, 390]) {
  console.log(`\n═══ 幅 ${width}px ═══`);
  const ctx = await b.newContext({ viewport: { width, height: 340 }, locale: 'ja-JP', hasTouch: true, isMobile: true });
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
  await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done', '1'); localStorage.setItem('wk_hint_ts', String(Date.now())); });
  await ctx.addInitScript(FAKE_YT);
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
  pg.on('dialog', d => d.accept().catch(() => {}));
  await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await pg.waitForFunction(() => window.openVPanel && window.wkVpSc && window._vpActKit && window.wkAiRows && window.videos);
  await pg.evaluate(() => {
    window.videos.length = 0;
    window.videos.push({ id: 'AAAAAAAAAAA', ytId: 'AAAAAAAAAAA', pt: 'youtube', title: '教則A', duration: 1800, tb: [], cat: [], pos: [], tags: [], bookmarks: [{ time: 0, label: 'イントロ', note: '' }] });
    window.__saves = 0; window.debounceSave = () => { window.__saves++; }; window.saveUserData = window.debounceSave;
    window.__push = []; window._vpPrefPush = e => window.__push.push(JSON.parse(JSON.stringify(e)));
    // ログイン中・オーナー・字幕なし（AI の決まりを踏む）
    window._firebaseCurrentUser = () => ({ uid: 'u1' });
    window._vpAiKit.isOwner = () => true;
    window._vpAiKit.subsOf = async () => ({ ok: true, labels: [] });
    window.openVPanel('AAAAAAAAAAA');
    window.__snapV = JSON.stringify(window.videos);
  });
  await pg.waitForSelector('#vp-bm-list-AAAAAAAAAAA');
  await pg.waitForFunction(() => window._vpDrillKit.now() != null);
  const setT = t => pg.evaluate(t => { window.__yt.filter(p => !p.__st.dead).forEach(p => { p.__st.t = t; }); }, t);
  const ID = 'AAAAAAAAAAA';
  const m = () => pg.evaluate(() => { const r = document.getElementById('vpanel-ctrl-row2').getBoundingClientRect(), vv = window.visualViewport; const vh = Math.min(innerHeight, vv ? vv.height : 1e9);
    return { rowBottom: Math.round(r.bottom), vh: Math.round(vh), lw: Math.round(document.getElementById('vpanel-left-col').getBoundingClientRect().width), ok: r.bottom <= vh + 1 && r.height > 20 }; });
  const T = ['01-15- Off Balance To Recover', 'Short', '01-15- Off Balance To Recover And Some More Words Here', 'とても長い題名の動画で題名が2行になるくらいの長さのものです Off Balance To Recover'];
  const r1 = [];
  for (const [i, t] of T.entries()) { await pg.evaluate(([t, i]) => { const id = 'T' + String(i).padStart(10, '0'); window.videos.push({ id, ytId: id, pt: 'youtube', title: t, channel: 'Lachlan Giles & Ariel Tabak', duration: 600, tb: [], cat: [], pos: [], tags: [], bookmarks: [] }); window.openVPanel(id); }, [t, i]); await wait(800); r1.push(await m()); }
  for (const h of [300, 330, 360]) { await pg.setViewportSize({ width: Math.round(h * 2.33), height: h }); await wait(400); r1.push(await m()); }
  ck('① 題名の長さ・画面の高さを変えてもスキップの列が画面の中', r1.every(x => x.ok), r1);
  await pg.setViewportSize({ width: 780, height: 340 }); await wait(400);
  // ② 幅を決めた後で題名の欄が 24px 高くなった（題名が折れた等）→ 測り直す
  await pg.evaluate(() => { const d = document.createElement('div'); d.id = '__grow'; d.style.height = '24px'; document.getElementById('vpanel-title-area').prepend(d); window.dispatchEvent(new Event('resize')); });
  await wait(400);
  const r2 = await m();
  ck('② 題名の欄が後から高くなっても測り直して画面の中', r2.ok, r2);
  await pg.evaluate(() => document.getElementById('__grow')?.remove());
  // ③ 見えている高さが innerHeight より 30px 小さい（ステータスバー・アドレスバーがかぶっている）
  await pg.evaluate(() => { const real = window.visualViewport; const fake = new EventTarget(); Object.defineProperties(fake, { height: { get: () => innerHeight - 30 }, width: { get: () => innerWidth }, offsetTop: { get: () => 0 }, offsetLeft: { get: () => 0 }, scale: { get: () => 1 } });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake }); window.dispatchEvent(new Event('resize')); });
  await wait(400);
  const r3 = await m();
  ck('③ 見えている高さが innerHeight より小さくても、スキップの列は見えている所の中', r3.ok, r3);
  ck('JSエラーなし', errs.length === 0, errs);
  await ctx.close();
}
await b.close(); srv.close();
console.log(fail ? `✗ ${fail}件ずれ` : '✓ 横向きのスキップの列: 画面の中に収まる');
process.exit(fail ? 1 : 0);
