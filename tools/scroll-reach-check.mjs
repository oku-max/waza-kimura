// ═══ 窓・メニューの中身に、指のスクロールで全部たどり着けること（v53.143・オーナー「仕切りパネルがスクロールできない。こういうの多すぎる。全部チェックして」） ═══
// 使い方: node tools/scroll-reach-check.mjs（SHOT=ディレクトリ で各窓を撮る・ONLY=名前 で1つだけ）
// スマホの横向き（800×340）と縦向き（390×640）で、動画パネルまわりの窓を1つずつ本物の index.html で開き、
// 窓の中のボタン・入力欄・チェックの1つずつについて:
//   ・指で動かせる枠（overflow が auto/scroll）だけを動かして画面に出せるか（overflow:hidden の枠をプログラムで動かさないと出ないものは × ）
//   ・出したとき、ほかのもの（下に残る帯など）に隠れていないか（その点を押すとそれ自身に当たるか）
//   ・使ったスクロールの枠が指で動かせる高さ（60px 以上）あるか
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 打ち切り'); process.exit(3); }, 400000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8395;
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


for (const [width, height] of [[800, 340], [390, 640]]) {
  console.log(`\n═══ ${width}×${height} ═══`);
  const ctx = await b.newContext({ viewport: { width, height }, locale: 'ja-JP', hasTouch: true, isMobile: true });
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

  // ── 窓の中身にたどり着けるか ──
  const REACH = (sel) => pg.evaluate(sel => {
    const root = document.querySelector(sel); if (!root) return { missing: true };
    const vv = window.visualViewport, VH = vv ? vv.height : innerHeight, VW = vv ? vv.width : innerWidth;
    const vis = e => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false; for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (c.display === 'none' || c.visibility === 'hidden') return false; } return true; };
    const items = [...root.querySelectorAll('button,input,select,textarea,[contenteditable="true"],[contenteditable="plaintext-only"],label,[onclick]')].filter(vis);
    const anc = e => { const out = []; for (let x = e.parentElement; x && x !== document.documentElement; x = x.parentElement) out.push(x); out.push(document.scrollingElement); return out; };
    const bad = [];
    for (const e of items) {
      const as = anc(e), before = as.map(a => a.scrollTop);
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = e.getBoundingClientRect();
      const moved = as.filter((a, i) => a.scrollTop !== before[i]);
      const noUser = moved.filter(a => a !== document.scrollingElement && !/(auto|scroll)/.test(getComputedStyle(a).overflowY + getComputedStyle(a).overflowX));
      const tiny = moved.filter(a => a !== document.scrollingElement && a.clientHeight < 60);
      const inView = r.top >= -1 && r.bottom <= VH + 1 && r.left >= -1 && r.right <= VW + 1;
      const cx = Math.min(VW - 1, Math.max(0, r.left + Math.min(r.width / 2, 20))), cy = Math.min(VH - 1, Math.max(0, r.top + r.height / 2));
      const hit = document.elementFromPoint(cx, cy);
      const covered = inView && hit && !(e.contains(hit) || hit.contains(e) || (e.tagName === 'INPUT' && e.labels && [...e.labels].some(l => l.contains(hit))));
      const name = (e.textContent || e.value || e.placeholder || e.getAttribute('aria-label') || e.title || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 24);
      if (!inView) bad.push(`画面に出せない「${name}」(${Math.round(r.top)}〜${Math.round(r.bottom)} / ${Math.round(VH)})`);
      else if (noUser.length) bad.push(`指で動かせない枠の中「${name}」`);
      else if (tiny.length) bad.push(`スクロールの枠が低すぎる(${tiny.map(a => a.clientHeight + 'px').join(',')})「${name}」`);
      else if (covered) {
        // 下に貼り付いた帯などに一時的に隠れても、指でもう少し動かせば見える（真ん中に持ってくる）なら合格
        e.scrollIntoView({ block: 'center', inline: 'nearest' });
        const r2 = e.getBoundingClientRect(), h2 = document.elementFromPoint(Math.min(VW - 1, Math.max(0, r2.left + Math.min(r2.width / 2, 20))), Math.min(VH - 1, Math.max(0, r2.top + r2.height / 2)));
        const ok2 = r2.top >= -1 && r2.bottom <= VH + 1 && h2 && (e.contains(h2) || h2.contains(e));
        if (!ok2) bad.push(`ほかのものに隠れる「${name}」→ ${hit.className || hit.tagName}`);
      }
      as.forEach((a, i) => { a.scrollTop = before[i]; });
    }
    return { n: items.length, bad: [...new Set(bad)] };
  }, sel);
  const only = process.env.ONLY;
  const CASES = [];
  const add = (name, open, sel, close, panel = true) => { if (!only || only === name) CASES.push({ name, open, sel, close, panel }); };
  const esc = async () => { await pg.keyboard.press('Escape').catch(() => {}); await wait(150); };
  add('⚙ の引き出し', async () => { await pg.click('#vp-more-btn'); }, '#vp-more-menu', async () => pg.evaluate(() => window.wkVpDrawerClose?.()));
  add('⚙ の引き出し（タグ・情報）', async () => { await pg.click('#vp-more-btn'); await wait(150); await pg.click('#vp-more-menu [data-k="info"]'); }, '#vp-more-menu', async () => pg.evaluate(() => window.wkVpDrawerClose?.()));
  add('ブックマークの ⚙', async () => { await pg.evaluate(id => { document.getElementById('vp-bm-gear-' + id)?.scrollIntoView({ block: 'center' }); }, ID); await pg.click('#vp-bm-gear-' + ID); }, '#vp-bm-tools-pop', async () => { if (await pg.evaluate(() => !!document.getElementById('vp-bm-tools-pop'))) await pg.click('#vp-bm-gear-' + ID); });
  add('プレイリストの移動', async () => { await pg.evaluate(id => { window.openVpPlaylistOp?.(id, 'move'); }, ID); }, '#vpPlOv', async () => pg.evaluate(() => window.closeVpPlOv?.() || document.getElementById('vpPlOv')?.classList.remove('open')));
  add('自動ブックマーク: 作り方', async () => { await pg.evaluate(id => { window.vpGenChapters(id); }, ID); }, '#vp-flow-win', async () => pg.evaluate(() => { document.querySelector('#vp-flow-win [data-cancel]')?.click(); document.querySelector('#vp-flow-win .vp-flow-x')?.click(); }));
  add('自動ブックマーク: 確認（窓の中）', async () => {
    await pg.evaluate(async id => { window.vpGenChapters(id); await new Promise(r => setTimeout(r, 300));
      const vp = await import('/js/vpanel.js'); const chaps = Array.from({ length: 15 }, (_, i) => ({ time: i * 16, label: 'ブックマーク ' + (i + 1) + ' 各セクションのシナリオとまとめ', summary: '' }));
      window.__rv = vp._chapDivTest.review(chaps, { autoCount: 0, handCount: 0, divs: [{ at: 0, label: '前半' }, { at: 5, label: '中盤' }, { at: 10, label: '後半' }], grain: 10, source: 'sub', cost: 0.013 }); }, ID); },
    '#vp-flow-win', async () => { await pg.evaluate(() => document.getElementById('vp-chap-cancel')?.click()); await wait(200); await pg.evaluate(() => { document.querySelector('#vp-flow-win [data-cancel]')?.click(); document.querySelector('#vp-flow-win .vp-flow-x')?.click(); });
      await pg.keyboard.press('Escape').catch(() => {}); await wait(150);
      await pg.evaluate(() => document.getElementById('vp-flow-win')?.remove());   // 確認画面を直接差し込んだので窓の持ち主がいない（検査だけの形）。片付ける
    });
  add('自動ブックマーク: 確認（単独）', async () => {
    await pg.evaluate(async () => { const vp = await import('/js/vpanel.js'); const chaps = Array.from({ length: 15 }, (_, i) => ({ time: i * 16, label: 'ブックマーク ' + (i + 1), summary: '' }));
      window.__rv = vp._chapDivTest.review(chaps, { divs: [{ at: 0, label: '前半' }, { at: 5, label: '中盤' }], grain: 10, source: 'sub' }); }); },
    '#vp-chap-rv-bg', async () => pg.evaluate(() => document.getElementById('vp-chap-cancel')?.click()));
  add('AIで仕切りを入れる', async () => { await pg.evaluate(async id => { const vp = await import('/js/vpanel.js'); const bms = Array.from({ length: 15 }, (_, i) => ({ time: i * 60, label: 'ブックマーク ' + (i + 1) })); window.__da = vp._chapDivTest.divAuto(id, bms, [{ at: 0, label: '前半' }, { at: 5, label: '中盤' }, { at: 10, label: '後半' }], 0.01); }, ID); }, '#vp-divai-bg', async () => pg.evaluate(() => document.getElementById('vp-divai-cancel')?.click()));
  add('ブックマークの説明', async () => { await pg.evaluate(id => { window.vpBmDescAuto?.(id); }, ID); }, '#vp-bmdesc-bg', async () => { await pg.evaluate(() => document.getElementById('vp-bmdesc-cancel')?.click()); await wait(150); });
  // 動画パネルの外の窓
  add('解説ノート: 範囲を選ぶ', async () => { await pg.evaluate(id => { window._owBak = window.wkIsOwner; window.wkIsOwner = () => true; window._wkAiNoteKit.pick(id); window.wkIsOwner = window._owBak; }, ID); await wait(300); }, '#vp-an-pick', async () => { await pg.evaluate(() => document.querySelector('#vp-an-pick [data-cancel]')?.click()); await wait(150); });
  add('リストの窓', async () => { await pg.evaluate(() => window.cvOpenViewPicker?.()); }, '#cv-picker-overlay', async () => pg.evaluate(() => { const o = document.getElementById('cv-picker-overlay'); o?.click(); o?.remove(); }), false);
  add('フィルターの窓', async () => { await pg.evaluate(() => window.uniOpen?.('src', 'lib')); }, '#uni-popup', async () => pg.evaluate(() => window.uniClose?.()), false);
  add('取り込み', async () => { await pg.evaluate(() => window.openImport?.()); }, '#impOv', async () => pg.evaluate(() => window.closeOv?.('impOv')), false);
  const res = [];
  for (const c of CASES) {
    try {
      if (c.panel) await pg.evaluate(id => { if (!document.getElementById('vpanel')?.classList.contains('open')) window.openVPanel(id); }, ID);
      else await pg.evaluate(() => { if (document.getElementById('vpanel')?.classList.contains('open')) window.closeVPanel?.(); });
      await wait(250);
      await c.open(); await wait(600);
      if (process.env.SHOT) await pg.screenshot({ path: path.join(process.env.SHOT, `reach-${width}-${c.name.replace(/[^\w一-龠ぁ-んァ-ヶー]/g, '_')}.png`) });
      const sel = await pg.evaluate(sels => sels.split(',').map(s => s.trim()).find(s => document.querySelector(s)) || null, c.sel);
      const r = sel ? await REACH(sel) : { missing: true };
      ck(`${c.name}（${r.n ?? 0}個）`, !r.missing && r.bad.length === 0, r.missing ? '窓が開かなかった' : r.bad.slice(0, 6));
      await c.close(); await wait(250);
    } catch (e) { ck(c.name, false, String(e).split('\n')[0]); }
  }
  ck('JSエラーなし', errs.length === 0, errs);
  await ctx.close();
}
await b.close(); srv.close();
console.log(fail ? `✗ ${fail}件ずれ` : '✓ 窓の中身に全部たどり着ける');
process.exit(fail ? 1 : 0);
