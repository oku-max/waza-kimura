// ═══ 縦向きの動画パネルで、上の操作の段（題名・ボタン・スキップ）を隠す（v53.334・js/vp-head-hide.js） ═══
// 使い方: node tools/vp-head-hide-check.mjs（SHOT=ディレクトリ で撮る）。本物の index.html を 390×800 で開き、偽の YouTube で再生して:
//   ① 既定は常時表示 ② ⚙ の引き出しの4つ ③ スクロール ④ 自動で隠す ⑤ 手動で畳む ⑥ 横向きは別の設定 ⑦ 常時表示に戻す ⑧ 動画のデータを変えない
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 打ち切り'); process.exit(3); }, 120000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8471;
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

// ① 既定は常時表示: 再生して4秒・スクロールしても隠れない
const s0 = await st();
await wait(3600); await scrollTo(400); await scrollTo(800);
const s1 = await st();
ck('① 既定（常時表示）は再生・スクロールしても隠れない', s0.ta > 60 && s1.ta === s0.ta && !s1.hidden && s1.strip === 'none' && (await pg.evaluate(() => window.wkHeadHide.mode())) === 'always', { s0, s1 });
const full = s0.ta;

// ② ⚙ の引き出しに4つの選び方（縦向き）・押すと切り替わる・この端末に覚える
await pg.click('#vp-more-btn'); await wait(300);
const chips = await pg.$$eval('[data-hh]', a => a.map(x => x.textContent));
await pg.click('[data-hh="scroll"]'); await wait(200);
const on = await pg.$eval('[data-hh].on', x => x.dataset.hh).catch(() => null);
const ls = await pg.evaluate(() => localStorage.getItem('wk_vpHeadHide'));
ck('② ⚙ の引き出しに 常時表示／自動で隠す／手動で畳む／スクロール・押すと選ばれ端末に覚える', chips.join('|') === '常時表示|自動で隠す|手動で畳む|スクロール' && on === 'scroll' && ls === 'scroll', { chips, on, ls });
await shot(pg, 'drawer');
await pg.evaluate(() => document.getElementById('vp-more-btn').click()); await wait(300);
ck('② 引き出しは閉じた', !(await pg.evaluate(() => { const d = document.querySelector('.vp-drawer'); return !!(d && d.getClientRects().length); })));

// ③ スクロール: 下へで隠れて帯・上へで出る・帯を押すと出る
await setMode('scroll');
await scrollTo(50); await scrollTo(400); await wait(400);
const a1 = await st();
await shot(pg, 'scroll-strip');
await scrollTo(300); await wait(400);
const a2 = await st();
await scrollTo(700); await wait(400);
const a3 = await st();
await pg.click('#vp-hh-strip'); await wait(400);
const a4 = await st();
ck('③ スクロール: 下へで隠れて細い帯・メモが広がる／上へ戻すと出る／帯を押すと出る', a1.hidden && a1.ta <= 1 && a1.strip === 'flex' && a1.edit > s0.edit + 60 && !a2.hidden && a2.ta === full && a3.hidden && !a4.hidden && a4.strip === 'none', { a1, a2, a3, a4 });
await shot(pg, 'scroll-hidden');

// ④ 自動で隠す: 再生中3秒で隠れる・帯は出ない・一時停止で出る・動画を押すと出し入れ
await setMode('auto');
await wait(3800);
const b1 = await st();
await play(false); await wait(1000);
const b2 = await st();
await play(true); await wait(3800);
const b3 = await st();
await pg.evaluate(() => { const w = document.getElementById('vpanel-video-wrap'); w.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }); await wait(400);
const b4 = await st();
ck('④ 自動で隠す: 再生中3秒で隠れる（帯なし）／一時停止で出る／動画を押すと出る', b1.hidden && b1.strip === 'none' && b1.ta <= 1 && !b2.hidden && b3.hidden && !b4.hidden, { b1, b2, b3, b4 });
// ④b 出ている間に題名の欄を触るとタイマーが延びる
await wait(2000);
await pg.evaluate(() => document.getElementById('vpanel-ctrl-row2').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
await wait(1600);
const b5 = await st();
ck('④b 自動で隠す: 操作の段を触ると3秒数え直す', !b5.hidden, b5);

// ⑤ 手動で畳む: 畳むボタン → 帯／帯で一時的に開く → 操作の後で畳む／スクロールで畳む／📌 開いたまま
await play(false); await setMode('manual');
const c0 = await st();
await pg.click('#vp-hh-fold'); await wait(400);
const c1 = await st();
await pg.click('#vp-hh-strip'); await wait(400);
const c2 = await st();
await pg.click('#vpanel-ctrl-row2 button:nth-of-type(3)'); await wait(3000);
const c3 = await st();
await pg.click('#vp-hh-strip'); await wait(400);
await scrollTo(500); await scrollTo(560); await wait(400);
const c4 = await st();
await pg.click('#vp-hh-strip'); await wait(400);
await pg.click('#vp-hh-fold'); await wait(5000);
const c5 = await st();
await pg.click('#vp-hh-fold'); await wait(400);
const c6 = await st();
ck('⑤ 手動で畳む: 畳む→帯／帯で開く→操作の2.5秒後に畳む／スクロールで畳む／📌 で開いたまま／もう一度で畳む',
  c0.fold && c0.fl === '︿ 畳む' && c1.hidden && c1.strip === 'flex' && !c2.hidden && c2.fl === '📌 開いたまま' && c3.hidden && c4.hidden && !c5.hidden && c5.fl === '︿ 畳む' && c6.hidden, { c0, c1, c2, c3, c4, c5, c6 });
// ⑤b 動画を開き直すと畳んだまま始まる
await pg.evaluate(ID => { window.closeVPanel(); }, ID); await wait(300);
await pg.evaluate(ID => window.openVPanel(ID), ID); await wait(1200);
const c7 = await st();
ck('⑤b 手動で畳む: 開き直すと畳んだ帯から始まる', c7.hidden && c7.strip === 'flex', c7);

// ⑥ 横向きは別の設定（v53.349）: 縦向きで「手動で畳む」を選んでいても、横向きは常時表示のまま
await pg.setViewportSize({ width: 800, height: 390 }); await wait(1400);
const d1 = await pg.evaluate(() => ({ portrait: document.getElementById('vpanelInner').classList.contains('is-portrait'), mh: document.getElementById('vpanel-title-area').style.maxHeight, strip: getComputedStyle(document.getElementById('vp-hh-strip')).display, fold: !!document.getElementById('vp-hh-fold'), mode: window.wkHeadHide.mode() }));
ck('⑥ 横向きは別に覚える（縦の「手動で畳む」は持ち込まない）', !d1.portrait && !d1.mh && d1.strip === 'none' && !d1.fold && d1.mode === 'always', d1);
const vw = () => pg.evaluate(() => Math.round(document.getElementById('vpanel-left-col').getBoundingClientRect().width));
const w0 = await vw();
await pg.click('#vp-more-btn'); await wait(300);
const lbl = await pg.$eval('.vpd-hh-l', x => x.textContent);
await pg.click('[data-hh="manual"]'); await wait(200);
await pg.evaluate(() => document.getElementById('vp-more-btn').click()); await wait(400);
await pg.click('#vp-hh-fold'); await wait(1600);   // 手動で畳むは「︿ 畳む」を押して畳む
const d2 = await st(), w1 = await vw();
const keys = await pg.evaluate(() => [localStorage.getItem('wk_vpHeadHide'), localStorage.getItem('wk_vpHeadHideL')]);
await shot(pg, 'land-hidden');
ck('⑥ 横向きの引き出しで選ぶと横向きの分だけ変わり、畳んで帯が出る', lbl === '上の操作の段（横向き）' && d2.hidden && d2.ta <= 1 && d2.strip === 'flex' && keys[0] === 'manual' && keys[1] === 'manual', { lbl, d2, keys });
const bot = await pg.evaluate(() => Math.round(document.getElementById('vp-hh-strip').getBoundingClientRect().bottom));
ck('⑥ 背の低い横向き: 畳んだぶん動画が大きくなり、帯は画面の中・右の欄は220px以上', w1 > w0 && bot <= 391 && 800 - w1 >= 220, { w0, w1, bot });
await pg.click('#vp-hh-strip'); await wait(700);
ck('⑥ 帯を押すと出て、動画は元の幅に戻る', !(await st()).hidden && Math.abs(await vw() - w0) <= 2, [await vw(), w0]);
await pg.evaluate(() => window.wkHeadHide.set('always')); await wait(600);
// ⑥b タブレットの横向き: スクロールで畳むと、左下の欄が広がる（左下の欄のスクロールでも効く）
await pg.setViewportSize({ width: 1000, height: 625 }); await wait(1200);
await pg.evaluate(ID => { window.videos[0].bookmarks = Array.from({ length: 40 }, (_, i) => ({ time: i * 60, label: '章' + i })); window._vpRefreshBmList(ID); window.__snapV = JSON.stringify(window.videos); window.wkHeadHide.set('scroll'); }, ID); await wait(600);
const lh = () => pg.evaluate(() => document.getElementById('vp-tab-left').clientHeight);
const h0 = await lh();
for (const y of [30, 200, 400]) { await pg.evaluate(y => { document.getElementById('vp-tab-left').scrollTop = y; }, y); await wait(200); }
await wait(800);
const e0 = await st(), h1 = await lh();
ck('⑥b タブレット横: 左下の欄を下へスクロールすると畳み、欄が広がる', e0.hidden && e0.strip === 'flex' && h1 > h0 + 40, { h0, h1, e0 });
await pg.evaluate(() => window.wkHeadHide.set('always')); await wait(600);
await pg.setViewportSize({ width: 390, height: 800 }); await wait(1400);
ck('⑥ 縦向きに戻ると縦の選び方（手動で畳む）のまま', await pg.evaluate(() => window.wkHeadHide.mode() === 'manual' && window.wkHeadHide.hidden()));

// ⑦ 常時表示に戻すと出る・覚えた値を消す
await setMode('always');
const e1 = await st();
ck('⑦ 常時表示に戻すと元どおり・既定は端末に何も書かない', !e1.hidden && e1.ta === full && e1.strip === 'none' && !e1.fold && (await pg.evaluate(() => localStorage.getItem('wk_vpHeadHide'))) === null, e1);

// ⑧ 動画のデータを1文字も変えない
const same = await pg.evaluate(() => JSON.stringify(window.videos.map(v => ({ ...v, lastPlayed: 0, playCount: 0 }))) === JSON.stringify(JSON.parse(window.__snapV).map(v => ({ ...v, lastPlayed: 0, playCount: 0 }))));
ck('⑧ 動画のデータを変えない', same);
ck('JSエラーなし', errs.length === 0, errs);
await ctx.close(); await b.close(); srv.close();
console.log(fail ? `✗ ${fail}件` : '✓ 縦向きで上の操作の段を隠す: 4通りとも動く');
process.exit(fail ? 1 : 0);
