// ═══ スマホの横向きで、間の線を引いて動画を大きくする（v53.351・オーナー決定 mock-vp-phone-player.html） ═══
// 使い方: node tools/vp-big-check.mjs（SHOT=ディレクトリ で画面を撮る）。本物の index.html を指で触る端末の大きさで開き、間の線を指で引く。
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 打ち切り'); process.exit(3); }, 240000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8461;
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



const ID = 'AAAAAAAAAAA';
async function open(vw, vh, touch = true) {
  const ctx = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'ja-JP', hasTouch: touch, isMobile: touch });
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
  await pg.waitForFunction(() => window.openVPanel && window.wkVpSc && window._vpActKit && window.wkVpTabs && window.videos && window.wkVpBigDrag);
  await pg.evaluate(() => {
    window.videos.length = 0;
    for (const [id, title] of [['AAAAAAAAAAA', '02.サンプル動画の少し長い題名'], ['BBBBBBBBBBB', '03.次の動画']])
      window.videos.push({ id, ytId: id, pt: 'youtube', title, channel: '講師サンプル', duration: 600, tb: [], cat: [], pos: [], tags: [], memo: 'めも', bookmarks: [{ time: 0, label: 'はじめ', note: '' }] });
    window.__saves = 0; window.debounceSave = () => { window.__saves++; }; window.saveUserData = window.debounceSave;
    window.AF?.();   // 前後の動画は一覧の並びから決まる
    window.__data = () => JSON.stringify(window.videos.map(v => ({ ...v, playCount: 0, lastPlayed: 0 })));   // 開くと再生回数は増える
    window.__before = window.__data();
    window.openVPanel('AAAAAAAAAAA');
  });
  await pg.waitForSelector('#vp-bm-list-' + ID, { state: 'attached' });
  await pg.waitForFunction(() => window._vpDrillKit.now() != null);
  await wait(900);
  const cdp = touch ? await ctx.newCDPSession(pg) : null;
  return { ctx, pg, errs, cdp };
}
// 間の線を指で dx だけ引く
async function drag({ pg, cdp }, dx) {
  const r = await pg.locator('#vpanel-col-resizer').boundingBox();
  const x = r.x + r.width / 2, y = r.y + r.height / 2;
  const t = (type, px) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y }] });
  await t('touchStart', x); for (let i = 1; i <= 8; i++) await t('touchMove', x + dx * i / 8); await t('touchEnd', x);
  await wait(500);
}
const state = pg => pg.evaluate(() => {
  const $ = s => document.querySelector(s), box = e => e.getBoundingClientRect();
  const seen = e => { if (!e || !e.getClientRects().length) return false; const r = box(e); if (r.width < 8 || r.height < 8) return false;
    const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (h === e || e.contains(h)); };
  const tabs = [...document.querySelectorAll('#vp-tabbar-r button')];
  const title = $('#vpanel-title-area');
  return {
    big: $('#vpanelInner').classList.contains('vp-vbig'),
    where: title.closest('#vp-ctrl-pane') ? 'tab' : title.parentElement.id,
    lw: Math.round(box($('#vpanel-left-col')).width), right: Math.round(box($('#vpanel-right-col')).width),
    video: Math.round(box($('#vpanel-iframe-container')).width) + 'x' + Math.round(box($('#vpanel-iframe-container')).height),
    nextLeft: !!$('#vpanel-left-col > #vpanel-blur-area')?.getClientRects().length,
    tabs: tabs.map(b => b.textContent).join('|'), on: tabs.filter(b => b.classList.contains('on')).map(b => b.textContent).join(),
    names: tabs.filter(b => b.querySelector('span').getClientRects().length).map(b => b.textContent).join('|'),
    icons: tabs.filter(b => b.querySelector('svg')?.getClientRects().length).length, minW: Math.round(Math.min(...tabs.map(b => box(b).width))),
    cut: tabs.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent),
    skipHidden: [...document.querySelectorAll('#vpanel-ctrl-row2 button')].filter(e => !seen(e)).map(e => e.getAttribute('onclick')),
    headHidden: [...document.querySelectorAll('#vpanel-title-area .vp-head button')].filter(e => !seen(e)).map(e => e.id || e.textContent),
    titleSeen: seen($('[id^="vp-title-text-"]')), memoSeen: !!$('[id^="vp-memo-row-"]')?.getClientRects().length,
    copies: document.querySelectorAll('#vpanel-ctrl-row2').length, changed: window.__data() !== window.__before,
  };
});
const tab = (pg, name) => pg.locator('#vp-tabbar-r button', { hasText: name }).tap();
const SIZES = [[866, 378], [780, 340], [915, 412]];
for (const [vw, vh] of SIZES) {
  console.log(`\n═══ ${vw}×${vh} ═══`);
  const P = await open(vw, vh), pg = P.pg;
  await tab(pg, 'メモ'); await wait(300);
  const s0 = await state(pg);
  ck('① 開いたときは今まで通り（下の欄は左・タブ4つ）', !s0.big && s0.where === 'vpanel-left-col' && s0.tabs === '次の動画|ブックマーク|メモ|タグ・情報' && !s0.skipHidden.length, s0);
  await drag(P, 6);
  const s1 = await state(pg);
  ck('② 少し動いただけでは変わらず、下のボタンも切れない', !s1.big && s1.where === 'vpanel-left-col' && !s1.skipHidden.length, s1);
  await drag(P, 500);
  const s2 = await state(pg); await shot(pg, `big-${vw}`);
  ck('③ 右へ引くと動画が大きくなり、下の欄は「操作」タブへ', s2.big && s2.where === 'tab' && s2.on === '操作' && s2.lw > s0.lw + 12 && s2.copies === 1, s2);
  ck('④ タブ5つの名前が切れない・右の幅は236以上', !s2.cut.length && s2.right >= 230 && s2.tabs.startsWith('操作|'), s2);
  ck('④b 狭いので記号になる（名前が出るのは選んでいるタブだけ・指で押せる幅30以上・v53.355）', s2.icons === 5 && s2.names === '操作' && s2.minW >= 30, s2);
  ck('④c 幅が足りる今の画面では、今まで通り名前だけ', s0.icons === 0 && s0.names === s0.tabs, s0);
  for (const n of ['次の動画', 'ブックマーク', 'タグ・情報', 'メモ', '操作']) {
    await tab(pg, n); await wait(250); const t = await state(pg);
    ck(`④d 記号の「${n}」を押すと選ばれ、名前が切れずに出る`, t.on === n && t.names === n && !t.cut.length && t.minW >= 30, t);
    if (vw === 866) await shot(pg, 'ic-' + n);
  }
  ck('⑤ 操作タブの題名・ボタン・秒送りが全部押せる所にある', !s2.skipHidden.length && !s2.headHidden.length && s2.titleSeen, s2);
  const t0 = await pg.evaluate(() => window._vpDrillKit.now());
  await pg.locator('#vpanel-ctrl-row2 [onclick="vpSkip(60)"]').tap(); await wait(400);
  const t1 = await pg.evaluate(() => window._vpDrillKit.now());
  ck('⑥ 操作タブの秒送りが効く', t1 - t0 > 55, [t0, t1]);
  if (process.env.DBG) console.log(await pg.evaluate(() => { const b = document.querySelector('#vpanel-ctrl-row2 [onclick="vpNav(1)"]'), r = b.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); window.__nav = []; const o = window.vpNav; window.vpNav = d => { window.__nav.push([d, window.openVPanelId]); try { o(d); } catch (e) { window.__nav.push(String(e.stack)); } window.__nav.push(['after', window.openVPanelId]); }; const op = window.openVPanel; window.openVPanel = i => { window.__nav.push(['open', i, new Error().stack.split('\n').slice(1,4).join(' ')]); return op(i); }; return [h?.outerHTML.slice(0, 120), r.x, r.y, r.width, r.height, document.getElementById('toast')?.className, document.getElementById('toast')?.textContent]; }));
  await pg.locator('#vpanel-ctrl-row2 [onclick="vpNav(1)"]').tap(); await wait(1300);
  if (process.env.DBG) console.log(await pg.evaluate(() => [window.__nav, window.openVPanelId]));
  const s3 = await state(pg);
  const now = await pg.evaluate(() => window.openVPanelId);
  ck('⑦ 次の動画へ進んでも大きいまま・操作タブ', now === 'BBBBBBBBBBB' && s3.big && s3.where === 'tab' && s3.on === '操作' && !s3.skipHidden.length && s3.copies === 1, [now, s3]);
  await drag(P, -600);
  const s4 = await state(pg); await shot(pg, `back-${vw}`);
  ck('⑧ 左へ戻すと下の欄が左に戻り、タブは前のもの', !s4.big && s4.where === 'vpanel-left-col' && s4.on === 'メモ' && s4.memoSeen && !s4.tabs.includes('操作'), s4);
  ck('⑧b 狭くして下が空いても、左の列に次の動画の一覧は出さない', !s0.nextLeft && !s4.nextLeft, [s0.nextLeft, s4.nextLeft, s4.lw]);
  await tab(pg, '次の動画'); await wait(600);
  const nx = await pg.evaluate(() => { const e = document.querySelector('#vpanel-edit-wrap > #vpanel-blur-area'); return e ? e.getBoundingClientRect().height : 0; });
  ck('⑧c 次の動画は右のタブで見られる', nx > 40, nx);
  await tab(pg, 'メモ'); await wait(300);
  await drag(P, 500); await tab(pg, 'ブックマーク'); await wait(300);
  const s5 = await state(pg);
  ck('⑨ 大きいまま、ほかのタブへ切り替えられる', s5.big && s5.on === 'ブックマーク' && s5.where === 'tab' && s5.tabs.startsWith('操作|'), s5);
  await drag(P, -600);
  const s6 = await state(pg);
  ck('⑩ 戻したら、大きい間に選んだタブ', !s6.big && s6.on === 'ブックマーク' && s6.where === 'vpanel-left-col', s6);
  // ⚙ の引き出し（操作タブの ⚙）
  await drag(P, 500); await tab(pg, '操作'); await wait(200);
  await pg.locator('#vp-more-btn').tap(); await wait(500);
  const dr = await pg.evaluate(() => { const d = document.querySelector('.vp-drawer'); if (!d || !d.getClientRects().length) return null; const r = d.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, h: innerHeight }; });
  ck('⑪ 操作タブの ⚙ で引き出しが画面の中に出る', dr && dr.l >= -1 && dr.t >= -1 && dr.r <= dr.w + 1 && dr.b <= dr.h + 1, dr);
  await pg.evaluate(() => window.wkVpDrawerClose?.()); await wait(300);
  // 縦にする → 横に戻す
  await drag(P, 500);
  await pg.setViewportSize({ width: vh, height: vw }); await wait(900);
  const s9 = await state(pg);
  await pg.setViewportSize({ width: vw, height: vh }); await wait(900);
  const s10 = await state(pg);
  ck('⑬ 縦にすると解除・横に戻すと今の画面', !s9.big && s9.where === 'vpanel-left-col' && !s9.tabs.includes('操作') && !s10.big && s10.where === 'vpanel-left-col' && !s10.skipHidden.length, [s9, s10]);
  // 閉じて開き直す
  await drag(P, 500);
  await pg.evaluate(() => window.closeVPanel()); await wait(400);
  await pg.evaluate(() => window.openVPanel('AAAAAAAAAAA')); await wait(1200);
  const s11 = await state(pg);
  ck('⑭ 閉じて開き直すと今の画面', !s11.big && s11.where === 'vpanel-left-col' && !s11.skipHidden.length && !s11.tabs.includes('操作'), s11);
  // 上の操作の段を「手動で畳む」にしていても、操作タブの中身は出る
  await pg.evaluate(() => window.wkHeadHide.set('manual')); await wait(700);
  await pg.locator('#vp-hh-fold').tap(); await wait(700);
  await drag(P, 500);
  const s12 = await state(pg);
  await drag(P, -600);
  const s13 = await pg.evaluate(() => window.wkHeadHide.mode());
  ck('⑮ 「手動で畳む」でも操作タブにボタンが全部出る・戻しても設定はそのまま', s12.big && s12.on === '操作' && !s12.skipHidden.length && !s12.headHidden.length && s13 === 'manual', [s12, s13]);
  await pg.evaluate(() => window.wkHeadHide.set('always'));
  // ショートカット4つ
  await pg.evaluate(() => { window.wkVpSc.set(['shot', 'loop', 'bm', 'sub']); }); await wait(300);
  const nsc = await pg.evaluate(() => document.querySelectorAll('#vpanel-title-area .vp-sc-btn').length);
  ck('⑯a ショートカットが出ている', nsc >= 3, nsc);
  await drag(P, 500);
  const s14 = await state(pg); await shot(pg, `sc-${vw}`);
  ck('⑯ ショートカットがあっても操作タブに全部出る', s14.big && !s14.skipHidden.length && !s14.headHidden.length, [nsc, s14]);
  const diff = await pg.evaluate(() => { const a = JSON.parse(window.__before), b = JSON.parse(window.__data()); const d = []; b.forEach((v, i) => Object.keys({ ...v, ...a[i] }).forEach(k => { if (JSON.stringify(v[k]) !== JSON.stringify(a[i][k])) d.push([v.id, k, a[i][k], v[k]]); })); return d; });
  ck('⑰ 動画のデータは変えない（再生回数のほか）', !diff.length, diff);
  ck('JSエラーなし', P.errs.length === 0, P.errs);
  await P.ctx.close();
}
{ // 背の高い画面（PC・タブレット）は変えない
  console.log('\n═══ 1300×900 ═══');
  const P = await open(1300, 900, false), pg = P.pg;
  const r = await pg.locator('#vpanel-col-resizer').boundingBox();
  await pg.mouse.move(r.x + 2, r.y + 300); await pg.mouse.down(); await pg.mouse.move(r.x + 400, r.y + 300, { steps: 6 }); await pg.mouse.up(); await wait(400);
  const s = await state(pg);
  ck('⑱ PC の大きさでは、線を引いても「操作」タブは出ない', !s.big && s.where === 'vpanel-left-col' && !s.tabs.includes('操作'), s);
  ck('JSエラーなし', P.errs.length === 0, P.errs);
  await P.ctx.close();
}
await b.close(); srv.close();
console.log(fail ? `✗ ${fail}件` : '✓ 全部通過');
process.exit(fail ? 1 : 0);
