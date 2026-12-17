// ═══ ⚙ の引き出しとショートカット（v53.118・オーナー決定 mock-vp-drawer.html） ═══
// 使い方: node tools/vp-drawer-check.mjs（SHOT=ディレクトリ で画面を撮る・W=390 で幅を1つに）。本物の index.html で:
//   ① 最初はショートカットなし・上の列の LOOP とブックマークの見出しの「LOOP ここから」「AI」「＋ 現在位置でブックマーク」は無い・メモの ⏱ 🖼 は残る
//   ② ⚙ で引き出し: 字幕／再生／残す／AI／その他・線で区切る・画面に収まる・字幕が無ければブックマークの説明は押せない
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
const PORT = 8317;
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


const W = Number(process.env.W || 0);
for (const width of W ? [W] : [1300, 390]) {
  console.log(`\n═══ 幅 ${width}px ═══`);
  const ctx = await b.newContext({ viewport: { width, height: 900 }, locale: 'ja-JP', ...(width <= 400 ? { hasTouch: true, isMobile: true } : {}) });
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

  console.log('── ① 最初はショートカットなし。今までのボタンは引き出しへ ──');
  const h0 = await pg.evaluate(id => {
    const g = document.getElementById('vp-more-btn');
    const row = [...g.parentElement.children].filter(e => e.offsetParent !== null || e.classList.contains('vp-sc-slot')).map(e => e.id || e.className);
    const sec = document.getElementById('vp-bm-section-' + id);
    return { row, sc: document.getElementById('vp-sc-' + id)?.children.length, hd: !!document.getElementById('vp-drill-hd-' + id),
      bmTap: !!sec.querySelector('#vp-drill-tap-' + id), ai: !!sec.querySelector('#vp-ai-' + id), add: !!sec.querySelector('#vp-bm-add-btn-' + id),
      memoTs: !!document.getElementById('vp-ts-btn-' + id), memoImg: !!document.getElementById('vp-img-btn-' + id) };
  }, ID);
  ck('① ⚙ の右にショートカットは無い（上の列の LOOP も無い）', h0.sc === 0 && !h0.hd, h0);
  ck('① ブックマークの見出しに「LOOP ここから」「AI」「＋ 現在位置でブックマーク」が無い', !h0.bmTap && !h0.ai && !h0.add, h0);
  ck('① メモの ⏱ 🖼 は残る', h0.memoTs && h0.memoImg, h0);

  console.log('── ② ⚙ で引き出し: 字幕／再生／残す／AI／その他 ──');
  await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu.vp-drawer'); await wait(300);
  await shot(pg, 'drawer-' + width);
  const d0 = await pg.evaluate(() => {
    const m = document.getElementById('vp-more-menu'); const r = m.getBoundingClientRect();
    return { heads: [...m.querySelectorAll('.vpd-gh')].map(e => e.textContent), sub: !!m.querySelector('.vp-sub-group'),
      tiles: [...m.querySelectorAll('.vpd-tile')].map(e => e.querySelector('.vpd-nm').textContent),
      lines: [...m.querySelectorAll('[data-groups] > .vpd-g')].map(e => getComputedStyle(e).borderTopStyle),
      inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight + 1, sw: document.documentElement.scrollWidth, iw: innerWidth,
      speed: [...m.querySelectorAll('.vpd-speed .vp-rate-chip')].map(e => e.textContent).join(' '),
      cut: [...m.querySelectorAll('.vpd-tile .vpd-nm')].filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map(e => e.textContent),
      sumOff: m.querySelector('[data-k="desc"]')?.classList.contains('off'), notes: m.querySelector('.vpd-notes')?.textContent || '' };
  });
  ck('② 見出しが 再生・残す・AI・その他 の順・字幕のかたまりが一番上', JSON.stringify(d0.heads) === '["再生","残す","AI","その他"]' && d0.sub, d0.heads);
  ck('② 並び', JSON.stringify(d0.tiles) === JSON.stringify(['リピート','シャッフル','リバース','ブックマーク','ループを作る','メモに時刻','写真をメモに','タグ・情報','字幕生成','自動ブックマーク','ブックマークの説明','解説ノート（Opus）','YouTube検索','タイトル編集','リストに追加']), d0.tiles);
  ck('② タイルの名前は切れない（2行まで折り返す・v53.308）', d0.cut.length === 0, d0.cut);
  ck('② かたまりの間は線で区切る', d0.lines.every(s => s === 'solid'), d0.lines);
  ck('② 速度は1行', d0.speed === '0.5× 0.75× 1× 1.25× 1.5× 2×', d0.speed);
  ck('② 画面の中に収まる・横にはみ出さない', d0.inView && d0.sw <= d0.iw, d0);
  ck('② 字幕が無い動画ではブックマークの説明は押せず「先に字幕生成が必要です」', d0.sumOff && /ブックマークの説明: 先に字幕生成が必要です/.test(d0.notes), d0);

  console.log('── ③ 再生の切り替えは開いたまま・速度 ──');
  await pg.click('#vp-more-menu [data-k="shuf"]'); await wait(200);
  const d1 = await pg.evaluate(() => ({ open: !!document.getElementById('vp-more-menu'), on: document.querySelector('#vp-more-menu [data-k="shuf"]')?.classList.contains('on') }));
  ck('③ シャッフルを押すとオンになり、引き出しは開いたまま', d1.open && d1.on, d1);
  await pg.click('#vp-more-menu [data-k="shuf"]'); await wait(100);
  await pg.click('#vp-more-menu .vpd-speed [data-rate="1.5"]'); await wait(200);
  ck('③ 速度 1.5×', await pg.evaluate(() => window.__yt.filter(p => !p.__st.dead).some(p => p.__st.rate === 1.5) && document.querySelector('#vp-more-menu .vpd-speed .on')?.textContent === '1.5×'));
  await pg.click('#vp-more-menu .vpd-speed [data-rate="1"]'); await wait(100);

  console.log('── ④ 残す: ブックマーク・ループを作る ──');
  await setT(95);
  await pg.click('#vp-more-menu [data-k="bm"]'); await wait(300);
  const b1 = await pg.evaluate(id => ({ open: !!document.getElementById('vp-more-menu'), bms: window.videos[0].bookmarks.map(b => Math.round(b.time)), saves: window.__saves }), ID);
  ck('④ ブックマーク: 押した時刻で1件増え、保存が呼ばれ、引き出しは閉じる', !b1.open && JSON.stringify(b1.bms) === '[0,95]' && b1.saves > 0, b1);
  await setT(100);
  await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu'); await pg.click('#vp-more-menu [data-k="loop"]'); await wait(300);
  await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu');
  const l1 = await pg.evaluate(() => document.querySelector('#vp-more-menu [data-k="loop"]').textContent);
  ck('④ ループを作る: 1回目の後は「終わりで押す」', /終わりで押す/.test(l1), l1);
  await setT(130);
  await pg.click('#vp-more-menu [data-k="loop"]'); await wait(400);
  const l2 = await pg.evaluate(() => ({ slot: document.getElementById('vp-drill-slot')?.textContent.replace(/\s+/g, ' ') || '' }));
  ck('④ 2回目でループのカード（1:38〜2:10）', /1:38/.test(l2.slot) && /2:10/.test(l2.slot), l2);
  await pg.evaluate(() => window.wkDrillCancel?.());

  console.log('── ⑤ 写真: この端末で撮れないなら押せない ──');
  await pg.evaluate(() => { try { Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value: undefined, configurable: true }); } catch (e) {} window.__snap = 0; window.vpMemoSnapNow = () => { window.__snap++; }; });
  await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu');
  const p0 = await pg.evaluate(() => document.querySelector('#vp-more-menu [data-k="shot"]').classList.contains('off'));
  await pg.click('#vp-more-menu [data-k="shot"]'); await wait(200);
  ck('⑤ YouTube で画面共有が無い端末: 写真は押せない見た目・押しても撮らない', p0 && await pg.evaluate(() => window.__snap === 0));

  console.log('── ⑥ ショートカット: 4つまで・⚙ の右・押すと同じ動き ──');
  await pg.click('#vp-more-menu [data-ed]'); await wait(100);
  for (const k of ['bm', 'loop', 'mir', 'desc', 'ts']) await pg.click(`#vp-more-menu [data-k="${k}"]`);
  await wait(200);
  const s1 = await pg.evaluate(id => ({ list: window.wkVpSc.list(), ls: JSON.parse(localStorage.getItem('wk_vpShortcuts') || 'null'), push: window.__push.slice(-1)[0],
    hd: [...document.querySelectorAll('#vp-sc-' + id + ' [data-sc]')].map(e => e.dataset.sc), open: !!document.getElementById('vp-more-menu'),
    hint: document.querySelector('#vp-more-menu [data-hint]')?.textContent || '' }), ID);
  ck('⑥ 5つ目は入らない（4つまで）', JSON.stringify(s1.list) === '["bm","loop","mir","desc"]', s1);
  ck('⑥ ⚙ の右にその順で出る', JSON.stringify(s1.hd) === '["bm","loop","mir","desc"]', s1.hd);
  ck('⑥ アカウントに送る（list と時刻）・この端末の控えも同じ', JSON.stringify(s1.push?.list) === '["bm","loop","mir","desc"]' && s1.push.at > 0 && JSON.stringify(s1.ls?.list) === '["bm","loop","mir","desc"]' && s1.ls.uid === 'u1', s1);
  ck('⑥ 選んでいる間は「いま 4/4」', /いま 4\/4/.test(s1.hint) && s1.open, s1.hint);
  await pg.click('#vp-more-menu [data-ed]'); await pg.click('#vp-more-menu [data-x]'); await wait(100);
  const order = await pg.evaluate(id => { const g = document.getElementById('vp-more-btn'); const r = g.getBoundingClientRect();
    const bs = [...document.querySelectorAll('#vp-sc-' + id + ' [data-sc]')].map(e => e.getBoundingClientRect());
    const l = document.getElementById('vp-list-btn').getBoundingClientRect();
    return { afterGear: bs.every(x => x.left > r.left), beforeList: bs.every(x => x.right <= l.left + 1), oneRow: bs.every(x => Math.abs(x.top - r.top) < 3) && Math.abs(l.top - r.top) < 3, sw: document.documentElement.scrollWidth, iw: innerWidth }; }, ID);
  ck('⑥ ⚙ と ☰ の間・1行に収まる', order.afterGear && order.beforeList && order.oneRow && order.sw <= order.iw, order);
  await shot(pg, 'header-' + width);
  await setT(300);
  const n0 = await pg.evaluate(() => window.videos[0].bookmarks.length);
  await pg.click(`#vp-sc-${ID} [data-sc="bm"]`); await wait(200);
  ck('⑥ ショートカットのブックマーク: 引き出しを開かずに1件増える', await pg.evaluate(n => window.videos[0].bookmarks.length === n + 1 && Math.round(window.videos[0].bookmarks.at(-1).time) === 300 && !document.getElementById('vp-more-menu'), n0));
  await pg.click(`#vp-sc-${ID} [data-sc="loop"]`); await wait(300);
  const sl = await pg.evaluate(id => { const e = document.querySelector('#vp-sc-' + id + ' [data-sc="loop"]'); return e.className + '|' + e.textContent; }, ID);
  ck('⑥ ショートカットのループ: 1回目の後は ■ で色が付く', /\bon\b/.test(sl) && /■/.test(sl), sl);
  await pg.evaluate(() => window.wkDrillTapCancel?.()); await wait(200);
  await pg.click(`#vp-sc-${ID} [data-sc="mir"]`); await wait(200);
  ck('⑥ ショートカットのリバース: 切り替わり印が付く', await pg.evaluate(id => !!window._vpMirrored && document.querySelector('#vp-sc-' + id + ' [data-sc="mir"]').classList.contains('on'), ID));
  await pg.click(`#vp-sc-${ID} [data-sc="mir"]`); await wait(100);
  await pg.evaluate(() => { window.__sumOpen = 0; window.vpBmDescAuto = () => { window.__sumOpen++; }; });
  await pg.click(`#vp-sc-${ID} [data-sc="desc"]`); await wait(200);
  ck('⑥ ショートカットのブックマークの説明: 字幕が無ければ押しても始めない', await pg.evaluate(id => window.__sumOpen === 0 && document.querySelector('#vp-sc-' + id + ' [data-sc="desc"]').classList.contains('off'), ID));

  console.log('── ⑦ 設定の画面でも同じものを選べる ──');
  const st0 = await pg.evaluate(() => [...document.querySelectorAll('#vp-sc-settings .vpd-set-chip.on')].map(e => e.dataset.k));
  ck('⑦ 設定の画面に今の4つが選ばれて出る', JSON.stringify(st0.sort()) === JSON.stringify(['bm', 'loop', 'mir', 'desc'].sort()), st0);
  await pg.evaluate(() => document.querySelector('#vp-sc-settings [data-k="mir"]').click());
  await pg.evaluate(() => document.querySelector('#vp-sc-settings [data-k="ts"]').click());
  ck('⑦ 設定で外す・足すと ⚙ の右も変わる', await pg.evaluate(id => [...document.querySelectorAll('#vp-sc-' + id + ' [data-sc]')].map(e => e.dataset.sc).join(',') === 'bm,loop,desc,ts', ID));

  console.log('── ⑧ アカウントの分との突き合わせ（新しい方を採る・ほかのアカウントの分は使わない）──');
  const r8 = await pg.evaluate(() => {
    const S = window.wkVpSc, out = {};
    const at = JSON.parse(localStorage.getItem('wk_vpShortcuts')).at;
    out.newer = S.applyRemote({ list: ['rep'], at: at + 1000 }, 'u1', false); out.afterNewer = S.list();
    out.older = S.applyRemote({ list: ['shuf'], at: 1 }, 'u1', true); out.afterOlder = S.list();
    out.none = S.applyRemote(null, 'u1', true);
    localStorage.setItem('wk_vpShortcuts', JSON.stringify({ list: ['ttl'], at: Date.now(), uid: 'u2' }));
    return out;
  });
  ck('⑧ クラウドの方が新しければそれを使う・送り返さない', r8.newer === null && JSON.stringify(r8.afterNewer) === '["rep"]', r8);
  ck('⑧ 手元の方が新しければ（ログイン直後）手元を残して送る', JSON.stringify(r8.older?.list) === '["rep"]' && JSON.stringify(r8.afterOlder) === '["rep"]', r8);
  ck('⑧ クラウドに無くても、手元に選んだものがあれば送る（既定は送らない）', JSON.stringify(r8.none?.list) === '["rep"]', r8);
  const r9 = await pg.evaluate(() => {
    // ほかのアカウント（u2）の控えだけがある端末
    localStorage.setItem('wk_vpShortcuts', JSON.stringify({ list: ['ttl'], at: Date.now(), uid: 'u2' }));
    return null;
  });
  const pg2 = await ctx.newPage();
  await pg2.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await pg2.waitForFunction(() => window.wkVpSc);
  const r10 = await pg2.evaluate(() => { window._firebaseCurrentUser = () => ({ uid: 'u1' }); const S = window.wkVpSc; const before = S.list(); const push = S.applyRemote(null, 'u1', true); return { before, push, after: S.list() }; });
  ck('⑧ ほかのアカウントの控えは出さない・送らない', r10.before.length === 0 && r10.push === null && r10.after.length === 0, r10);
  await pg2.close();

  console.log('── ⑨ 背の低い画面でも下の端が画面の中・指で一番下まで動かせる（v53.119）──');
  // オーナーのスマホ: ⚙ の下に置いて上限を画面全体の高さにしていたので、下の端が画面の外に出てスクロールもできなかった
  if (width <= 400) {
    await pg.setViewportSize({ width, height: 700 }); await wait(200);
    await pg.evaluate(() => window.wkVpDrawerClose?.());
    await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu'); await wait(300);
    await pg.click('#vp-more-menu [data-ed]'); await wait(300);   // 説明が出て背が伸びる
    const g = await pg.evaluate(() => { const m = document.getElementById('vp-more-menu'), r = m.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, vh: innerHeight, sh: m.scrollHeight, ch: m.clientHeight }; });
    ck('⑨ 引き出しの上下の端が画面の中', g.top >= 0 && g.bottom <= g.vh + 1, g);
    ck('⑨ 入りきらない分は中でスクロールできる', g.sh > g.ch, g);
    // 本物の指と同じ触り方（置く・動かす・離す）で上へ払う
    const cdp = await ctx.newCDPSession(pg);
    const box = await pg.evaluate(() => { const r = document.getElementById('vp-more-menu').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.75, y2: r.top + 30 }; });
    for (let i = 0; i < 4; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x, y: box.y }] });
      for (let s2 = 1; s2 <= 8; s2++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x, y: box.y - (box.y - box.y2) * s2 / 8 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await wait(250);
    }
    const last = await pg.evaluate(() => { const t = [...document.querySelectorAll('#vp-more-menu .vpd-tile')].at(-1).getBoundingClientRect(); return { top: t.top, bottom: t.bottom, vh: innerHeight, st: document.getElementById('vp-more-menu').scrollTop }; });
    ck('⑨ 指で払うと一番下（その他）まで見える', last.st > 0 && last.bottom <= last.vh && last.top >= 0, last);
    await shot(pg, 'short-' + width);
    await pg.evaluate(() => window.wkVpDrawerClose?.());
    await pg.setViewportSize({ width, height: 900 });
  }

  console.log('── ⑩ 残すの「タグ・情報」: 下の欄をそのまま引き出しの中へ（v53.138）──');
  await pg.evaluate(() => window.wkVpDrawerClose?.());
  await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu'); await wait(200);
  await pg.click('#vp-more-menu [data-k="info"]'); await wait(250);
  await shot(pg, 'info-' + width);
  const i1 = await pg.evaluate(id => { const m = document.getElementById('vp-more-menu'), r = m.getBoundingClientRect(), n = document.getElementById('vp-info-' + id);
    return { inDrawer: !!n && m.contains(n), count: document.querySelectorAll('[id="vp-info-' + id + '"]').length, title: m.querySelector('[data-ttl]').textContent,
      groupsHidden: getComputedStyle(m.querySelector('[data-groups]')).display === 'none', ttl: m.querySelector('.vpd-ttltx')?.textContent,
      btns: [...n.querySelectorAll('button')].map(b => b.textContent.trim()).filter(t => /Notes|アーカイブ|タグリセット/.test(t)),
      ch: !!n.querySelector('#vp-pl-badge-' + id), inView: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 }; }, ID);
  ck('⑩ 押すと下の欄（チャンネル・プレイリスト・タグ・Notes・アーカイブ・タグリセット）が引き出しの中に移る（同じ部品が2つにならない）', i1.inDrawer && i1.count === 1 && i1.ch && i1.btns.length === 3, i1);
  ck('⑩ 見出しは「タグ・情報」・上にタイトル・ほかのかたまりは隠れる・画面の中', i1.title === 'タグ・情報' && i1.ttl === '教則A' && i1.groupsHidden && i1.inView, i1);
  await pg.click('#vp-more-menu [data-back]'); await wait(200);
  const i2 = await pg.evaluate(id => { const m = document.getElementById('vp-more-menu'), n = document.getElementById('vp-info-' + id);
    return { back: !!m && !m.contains(n) && !!document.getElementById('vpanel')?.contains(n), groups: !!m?.querySelector('[data-k="info"]'), title: m?.querySelector('[data-ttl]').textContent }; }, ID);
  ck('⑩ 「← 戻る」で欄は元の場所へ・引き出しのかたまりに戻る', i2.back && i2.groups && i2.title === '⚙ プレイヤー', i2);
  await pg.click('#vp-more-menu [data-k="info"]'); await wait(150);
  await pg.click('#vp-more-menu [data-x]'); await wait(150);
  ck('⑩ 閉じても欄は元の場所へ戻る', await pg.evaluate(id => !document.getElementById('vp-more-menu') && !!document.getElementById('vpanel')?.contains(document.getElementById('vp-info-' + id)), ID));
  // 「その他」のタイトル編集（v53.195 で戻した）と、中の「✎ 編集」の両方が今までのタイトル編集
  await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu'); await wait(150);
  const hasTtl = await pg.evaluate(() => { const b = document.querySelector('#vp-more-menu [data-k="ttl"]'); return !!b && b.closest('[data-g="etc"], .vpd-g, section, div') && b.textContent.includes('タイトル編集'); });
  await pg.click('#vp-more-menu [data-k="ttl"]'); await wait(250);
  const iT = await pg.evaluate(id => ({ closed: !document.getElementById("vp-more-menu"), inp: !!document.querySelector("#vp-title-inp-" + id + ", #vpanel-title-area input") }), ID);
  ck('⑩b 「その他」にタイトル編集があり、押すと今までのタイトル編集が開く（v53.195）', !!hasTtl && iT.closed && iT.inp, { hasTtl, ...iT });
  await pg.evaluate(() => document.activeElement?.blur?.()); await wait(300);
  await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu'); await wait(150);
  await pg.click('#vp-more-menu [data-k="info"]'); await wait(150);
  await pg.click('#vp-more-menu [data-ttl-ed]'); await wait(250);
  const i3 = await pg.evaluate(id => ({ closed: !document.getElementById('vp-more-menu'), inp: !!document.querySelector('#vp-title-inp-' + id + ', #vpanel-title-area input'), back: !!document.getElementById('vpanel')?.contains(document.getElementById('vp-info-' + id)) }), ID);
  ck('⑩ 「タグ・情報」の「✎ 編集」でも今までのタイトル編集が開く', i3.closed && i3.inp && i3.back, i3);
  await pg.evaluate(() => document.activeElement?.blur?.()); await wait(250);

  console.log('── ⑪ ブックマーク・メモを畳む（v53.138）──');
  await setT(100);
  const f0 = await pg.evaluate(() => ({ saves: window.__saves, ls: localStorage.getItem('wk_vpFold') }));
  await pg.click('#vp-bm-section-' + ID + ' > .vp-sec-hd .vp-fold'); await wait(700);
  await pg.click('#vp-memo-row-' + ID + ' .vp-fold'); await wait(300);
  await shot(pg, 'fold-' + width);
  const f1 = await pg.evaluate(id => ({ list: getComputedStyle(document.getElementById('vp-bm-list-' + id)).display, memo: getComputedStyle(document.getElementById('vp-memo-' + id)).display,
    ts: document.getElementById('vp-ts-btn-' + id)?.offsetParent !== null, bmSum: document.getElementById('vp-fold-sum-bm-' + id)?.textContent, memoSum: document.getElementById('vp-fold-sum-memo-' + id)?.textContent,
    ls: JSON.parse(localStorage.getItem('wk_vpFold') || '{}'), saves: window.__saves }), ID);
  ck('⑪ ▾ で一覧とメモが隠れ、⏱ は見えたまま', f1.list === 'none' && f1.memo === 'none' && f1.ts, f1);
  ck('⑪ 畳んだ見出しに 件数＋再生中のブックマーク名／行数', /^3件▶ 1:35/.test(f1.bmSum) && /\d+行/.test(f1.memoSum), f1);
  ck('⑪ この端末だけに覚える・保存を呼ばない', f1.ls.bm === true && f1.ls.memo === true && f1.saves === f0.saves, f1);
  await pg.evaluate(id => window.openVPanel(id), ID); await pg.waitForSelector('#vp-bm-list-' + ID, { state: 'attached' }); await wait(200);
  ck('⑪ 開き直しても畳んだまま', await pg.evaluate(id => getComputedStyle(document.getElementById('vp-bm-list-' + id)).display === 'none' && document.querySelector('#vp-bm-section-' + id + ' > .vp-sec-hd .vp-fold').textContent === '＋', ID));
  await pg.click('#vp-ts-btn-' + ID); await wait(250);
  ck('⑪ 畳んだまま ⏱ を押すとメモが開く', await pg.evaluate(id => getComputedStyle(document.getElementById('vp-memo-' + id)).display !== 'none' && JSON.parse(localStorage.getItem('wk_vpFold')).memo === false, ID));
  await pg.click('#vp-bm-section-' + ID + ' > .vp-sec-hd .vp-fold'); await wait(200);
  ck('⑪ もう一度押すと開く', await pg.evaluate(id => getComputedStyle(document.getElementById('vp-bm-list-' + id)).display !== 'none', ID));
  // 見出しの文字を押しても畳める（v53.139・オーナー「たためない」。▾ は小さく指で外しやすい）
  await pg.click('#vp-bm-section-' + ID + ' > .vp-sec-hd .vp-lbl.vp-fold-hit'); await wait(200);
  const lb1 = await pg.evaluate(id => getComputedStyle(document.getElementById('vp-bm-list-' + id)).display, ID);
  await pg.click('#vp-memo-row-' + ID + ' .vp-fold-hit'); await wait(200);
  const lm1 = await pg.evaluate(id => getComputedStyle(document.getElementById('vp-memo-' + id)).display, ID);
  await pg.click('#vp-bm-section-' + ID + ' > .vp-sec-hd .vp-lbl.vp-fold-hit'); await pg.click('#vp-memo-row-' + ID + ' .vp-fold-hit'); await wait(200);
  const back = await pg.evaluate(id => [getComputedStyle(document.getElementById('vp-bm-list-' + id)).display, getComputedStyle(document.getElementById('vp-memo-' + id)).display], ID);
  ck('⑪ 「🔖 ブックマーク」「Memo」の文字を押しても畳む・もう一度で開く', lb1 === 'none' && lm1 === 'none' && back.every(d => d !== 'none'), { lb1, lm1, back });
  ck('⑪ 畳むボタンは左の丸い ＋／−（B・v53.140）・押せる範囲 26px 以上', await pg.evaluate(id => { const b = document.querySelector('#vp-bm-section-' + id + ' > .vp-sec-hd .vp-fold'), r = b.getBoundingClientRect(); return r.width >= 26 && b.textContent === '−' && getComputedStyle(b).borderRadius === '50%'; }, ID));
  // スナップショット・タグも畳む（v53.140）
  await wait(700);
  const sp0 = await pg.evaluate(id => ({ snapBtn: !!document.querySelector('#vp-snap-section-' + id + ' .fsec-title .vp-fold'), infoBtn: !!document.querySelector('#vpanel #vp-info-' + id + ' > .vp-info-hd .vp-fold'),
    tagTitle: getComputedStyle(document.querySelector('#vp-tag-fsec-' + id + ' > .fsec-title')).display }), ID);
  ck('⑫ スナップショットと「チャンネル・プレイリスト・タグ」（1つの欄・v53.141）に ＋／−・中の「タグ」の小見出しは出さない', sp0.snapBtn && sp0.infoBtn && sp0.tagTitle === 'none', sp0);
  // 見出しは同じ帯で、＋／− と名前の左の端がそろう（v53.141・オーナー「頭が揃ってない」）
  const al = await pg.evaluate(id => { const hs = [document.querySelector('#vp-loops-' + id + ' .vp-sec-hd'), document.querySelector('#vp-bm-section-' + id + ' > .vp-sec-hd'), document.querySelector('#vp-memo-row-' + id + ' .vp-sec-hd'), document.querySelector('#vp-snap-section-' + id + ' .vp-sec-hd'), document.querySelector('#vp-info-' + id + ' .vp-info-hd')];
    return { n: hs.filter(Boolean).length, btnX: [...new Set(hs.map(h => Math.round(h?.querySelector('.vp-fold')?.getBoundingClientRect().left)))], hdX: [...new Set(hs.map(h => Math.round(h?.getBoundingClientRect().left)))], bg: [...new Set(hs.map(h => h && getComputedStyle(h).backgroundColor))] }; }, ID);
  ck('⑫ 5つの見出し（ループ・v53.148 を含む）は同じ帯（地の色が同じ）で、帯と ＋／− の左の端がそろう', al.n === 5 && al.btnX.length === 1 && al.hdX.length === 1 && al.bg.length === 1 && al.bg[0] !== 'rgba(0, 0, 0, 0)', al);
  await pg.click('#vp-snap-section-' + ID + ' .vp-fold'); await pg.click('#vpanel #vp-info-' + ID + ' .vp-info-hd .vp-fold-lbl'); await wait(700);
  const sp1 = await pg.evaluate(id => { const sec = document.querySelector('#vp-snap-section-' + id + ' .fsec'), body = document.querySelector('#vp-info-' + id + ' .vp-info-body');
    return { snapHidden: [...sec.children].filter(e => !e.classList.contains('fsec-title')).every(e => getComputedStyle(e).display === 'none'), snapTitle: getComputedStyle(sec.querySelector('.fsec-title')).display !== 'none',
      infoHidden: getComputedStyle(body).display === 'none', notes: document.getElementById('vp-notes-row-' + id)?.offsetParent !== null, infoSum: document.getElementById('vp-fold-sum-info-' + id)?.textContent, ls: JSON.parse(localStorage.getItem('wk_vpFold')) }; }, ID);
  ck('⑫ スナップショット・「チャンネル・プレイリスト・タグ」を畳む・見出しにプレイリストとタグの数・Notes に追加は残る', sp1.snapHidden && sp1.snapTitle && sp1.infoHidden && sp1.notes && /未分類 ／ タグ\d+個/.test(sp1.infoSum) && sp1.ls.snap && sp1.ls.info, sp1);
  // ⚙ の「タグ・情報」の中では畳まない
  await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu'); await pg.click('#vp-more-menu [data-k="info"]'); await wait(200);
  const inD = await pg.evaluate(id => { const n = document.getElementById('vp-info-' + id); return { inDrawer: !!document.getElementById('vp-more-menu')?.contains(n), body: getComputedStyle(n.querySelector('.vp-info-body')).display, hd: getComputedStyle(n.querySelector('.vp-info-hd')).display }; }, ID);
  ck('⑫ 「タグ・情報」の中では中身はいつも開き、見出しの帯は出さない', inD.inDrawer && inD.body !== 'none' && inD.hd === 'none', inD);
  await pg.evaluate(() => window.wkVpDrawerClose?.());
  await pg.click('#vp-snap-section-' + ID + ' .vp-fold'); await pg.click('#vpanel #vp-info-' + ID + ' .vp-info-hd .vp-fold'); await wait(200);
  // 狭い列でも見出しの名前は折れない（「ブックマ／ク」・v53.121 と同じ考え方）
  await pg.evaluate(id => { const v = window.videos[0]; v.bookmarks.push({ time: 99, label: 'とても長いブックマークの名前で見出しの横の幅を使い切るくらいの長さ', note: '' }); }, ID);
  await pg.click('#vp-bm-section-' + ID + ' > .vp-sec-hd .vp-fold'); await setT(100); await wait(800);
  const nw = await pg.evaluate(id => { const l = document.querySelector('#vp-bm-section-' + id + ' > .vp-sec-hd .vp-lbl'), s = document.getElementById('vp-fold-sum-bm-' + id);
    const lh = parseFloat(getComputedStyle(l).lineHeight) || 16; return { lblH: l.getBoundingClientRect().height, lh, sumLines: Math.round(s.getBoundingClientRect().height / (parseFloat(getComputedStyle(s).lineHeight) || 15)) }; }, ID);
  ck('⑫ 畳んだ見出しの「ブックマーク」は1行・件数と再生中は2行まで', nw.lblH < nw.lh * 1.6 && nw.sumLines <= 2, nw);
  await pg.click('#vp-bm-section-' + ID + ' > .vp-sec-hd .vp-fold'); await wait(150);

  const dd = await pg.evaluate(() => { const a = window.videos[0], b = JSON.parse(window.__snapV)[0];
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])); });
  // ブックマーク（④で足した）とメモ（⑪で ⏱ を押した）のほかは変えない
  ck('動画のデータはブックマーク・メモのほかは変えない', dd.every(k => ['bookmarks', 'memo', 'lastPlayed', 'playCount'].includes(k)), dd);
  ck('JSエラーなし', errs.length === 0, errs);
  await ctx.close();
}
console.log(fail ? `\n✗ ${fail}件ずれ` : '\n✓ ⚙ の引き出し・ショートカット: 問題なし');
await b.close(); srv.close(); process.exit(fail ? 1 : 0);
