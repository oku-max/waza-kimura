// ═══ ブックマークの説明・仕切りの「再生中だけ」（v53.122） ═══
// オーナー「再生中のブックマークのパートだけ説明を表示する、再生中の仕切りだけ開くモードも作ってほしい」。
// 使い方: node tools/bm-autoopen-check.mjs。本物の index.html で（YouTube は時刻だけ進む偽物）:
//   ⓪ 見出しのボタンは ⚙ 1つ・押すとメモの「再生に合わせる ▾」と同じ形のメニュー（v53.127）・一覧はブックマークの枠の中
//   ① 説明は ⚙ のメニューで 隠す／全部表示／再生中だけ。再生中だけの間は、再生中のブックマークが変わるたびにその説明だけ開く・手で開いたものは次に移るまでそのまま
//   ② 仕切りも 閉じる／全部開く／再生中だけ
//   ④ 狭い列（スマホの横向き）では仕切りの名前を1行目に広く・範囲と件数は下の行（v53.125）
//   ③ 好みはこの端末だけ（wk_bmAutoOpen）・開き直しても続く・動画のデータを書かない
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 打ち切り'); process.exit(3); }, 120000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8319;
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



{
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, locale: 'ja-JP', colorScheme: process.env.DARK ? 'dark' : 'light' });   // DARK=1 で暗い表示の画面を撮る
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
  await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await pg.waitForFunction(() => window.openVPanel && window.vpBmNoteCycle && window.vpDivFoldCycle && window.videos);
  const ID = 'AAAAAAAAAAA';
  await pg.evaluate(() => {
    window.videos.length = 0;
    window.videos.push({ id: 'AAAAAAAAAAA', ytId: 'AAAAAAAAAAA', pt: 'youtube', title: '教則A', duration: 600, tb: [], cat: [], pos: [], tags: [], memo: '',
      bookmarks: [{ time: 0, label: 'A', note: '説明A' }, { time: 60, label: 'B', note: '説明B' }, { time: 200, label: 'C', note: '説明C' }, { time: 260, label: 'D', note: '' }],
      bmDividers: [{ time: 0, label: '前半' }, { time: 200, label: '後半' }] });
    window.__saves = 0; window.debounceSave = () => { window.__saves++; }; window.saveUserData = window.debounceSave;
    window.openVPanel('AAAAAAAAAAA');
    window.__snapV = JSON.stringify(window.videos);
  });
  await pg.waitForSelector('#vp-bm-list-AAAAAAAAAAA');
  await pg.waitForFunction(() => window._vpDrillKit.now() != null);
  // 動画パネルの「動かす」（スキップ・時刻のボタンと同じ _seekTo）で動かす。止めてから動かしても、動かした所に合わせる
  const setT = async t => { await pg.evaluate(t => { window.__yt.filter(p => !p.__st.dead).forEach(p => p.pauseVideo()); window._vpDrillKit.seek(t); window.__yt.filter(p => !p.__st.dead).forEach(p => p.pauseVideo()); }, t); await wait(900); };
  const S = () => pg.evaluate(id => ({
    // v53.127 から ⚙ のメニューで選ぶ。選ばれている値（hide / all / now）を読む
    ...(() => { window.vpBmToolsToggle(id); const p = document.getElementById('vp-bm-tools-pop'); const g = k => p?.querySelector(`[data-k="${k}"].on`)?.dataset.v ?? null; const r = { note: g('note'), div: g('div') }; window.vpBmToolsToggle(id); return r; })(),
    notes: [...document.querySelectorAll(`#vp-bm-list-${id} .vp-bm-note`)].map(e => e.textContent.trim()).join(','),
    rows: [...document.querySelectorAll(`#vp-bm-list-${id} [data-bm-idx]`)].map(r => r.querySelector('.vp-bm-ttl')?.textContent).join(','),
  }), ID);
  // ⚙ のメニューを開いて選ぶ（本物のクリック）
  const pick = async (k, v) => { await pg.click(`#vp-bm-gear-${ID}`); await pg.waitForSelector('#vp-bm-tools-pop'); await pg.click(`#vp-bm-tools-pop [data-k="${k}"][data-v="${v}"]`); await pg.click(`#vp-bm-gear-${ID}`); await wait(250); };
  await setT(70);

  console.log('── ⓪ 見出しのボタンは ⚙ 1つ・押すとメモの「再生に合わせる ▾」と同じ形のメニュー（v53.126〜127）──');
  const g0 = await pg.evaluate(id => ({ btns: [...document.querySelectorAll(`#vp-bm-section-${id} > div:nth-child(2) button`)].filter(b => b.offsetParent !== null).map(b => b.textContent.trim()),
    inSec: !!document.querySelector(`#vp-bm-section-${id} #vp-bm-list-${id}`) }), ID);
  ck('⓪ 見出しのボタンは 畳む −（v53.140）と ⚙ だけ・一覧はブックマークの枠の中', JSON.stringify(g0.btns) === '["−","⚙"]' && g0.inSec, g0);
  await pg.click(`#vp-bm-gear-${ID}`); await pg.waitForSelector('#vp-bm-tools-pop');
  const g1 = await pg.evaluate(() => { const p = document.getElementById('vp-bm-tools-pop'); const r = p.getBoundingClientRect();
    return { cls: p.className, qs: [...p.querySelectorAll('.mfp-q')].map(e => e.textContent), opts: [...p.querySelectorAll('.mfp-list button')].map(b => b.firstChild.textContent + '|' + (b.querySelector('small')?.textContent ? 'd' : '')), edit: !!p.querySelector('[data-k="edit"]'),
      inView: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight + 1 }; });
  ck('⓪ ⚙ を押すとメモと同じ形のメニュー（.memo-fol-pop）: 再生に合わせる・説明・仕切り の見出し、選択肢ごとに1行の説明・✎ 仕切りを編集・画面の中', /memo-fol-pop/.test(g1.cls) && JSON.stringify(g1.qs) === '["再生に合わせる","説明","仕切り","仕切りの編集"]'
    && JSON.stringify(g1.opts) === '["隠す|d","全部表示|d","再生中だけ|d","閉じる|d","全部開く|d","再生中だけ|d","✎ 仕切りを編集|d"]' && g1.edit && g1.inView, g1);
  if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/gear.png' });
  // 選んでいるもの: 枠は金で上下左右とも同じ太さ・地に色（青・黄）を付けない（v53.136・オーナー「しっかり囲め」「オフにも黄色」「いきなり青」）
  const gC = await pg.evaluate(() => { const p = document.getElementById('vp-bm-tools-pop');
    const on = p.querySelector('.mfp-list button.on'), off = p.querySelector('.mfp-list button:not(.on)'), sOn = p.querySelector('.mfp-seg button.on'), sOff = p.querySelector('.mfp-seg button:not(.on)');
    const st = e => { const c = getComputedStyle(e); return { w: [c.borderTopWidth, c.borderRightWidth, c.borderBottomWidth, c.borderLeftWidth], col: [c.borderTopColor, c.borderRightColor, c.borderBottomColor, c.borderLeftColor], bg: c.backgroundColor }; };
    return { on: st(on), off: st(off), sOn: st(sOn), sOff: st(sOff), acc: (() => { const t = document.createElement('i'); t.style.color = 'var(--accent)'; document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove(); return c; })() }; });
  const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
  const gray = s => { const [r, g, b] = rgb(s); return Math.max(r, g, b) - Math.min(r, g, b) <= 6; };   // 灰（ライトの枠 #e0e0dc も入る）・青や黄は入らない
  const box = (x, isOn) => new Set(x.w).size === 1 && parseFloat(x.w[0]) >= 1 && x.col.every(c => isOn ? c === gC.acc : (c !== gC.acc && gray(c))) && gray(x.bg);
  ck('⓪ 選んでいるものは --accent（暗い表示は金・明るい表示は黒）の枠で四辺とも囲む・選んでいないものは灰の枠・地に色を付けない（2択・選択肢とも）', box(gC.on, true) && box(gC.off, false) && box(gC.sOn, true) && box(gC.sOff, false), gC);
  await pg.click(`#vp-bm-gear-${ID}`); await wait(150);
  ck('⓪ もう一度 ⚙ で閉じる', await pg.evaluate(() => !document.getElementById('vp-bm-tools-pop')));

  console.log('── ① 説明: 隠す／全部表示／再生中だけ ──');
  let s = await S();
  ck('① 最初は「隠す」・説明は出ていない', s.note === 'hide' && s.notes === '', s);
  await pg.evaluate(id => window.vpDivFoldAll(id), ID);   // 仕切りを全部開いておく（行が見えるように）
  await pick('note', 'all'); s = await S();
  ck('① 全部表示: 説明のある行が全部開く', s.note === 'all' && s.notes === '説明A,説明B,説明C', s);
  await pick('note', 'now'); s = await S();
  ck('① 再生中だけ: 再生中（1:10＝B）の説明だけ', s.note === 'now' && s.notes === '説明B', s);
  ck('⓪ 何かを「再生中だけ」にしている間は ⚙ に印', await pg.evaluate(id => document.getElementById('vp-bm-gear-' + id).classList.contains('act'), ID));
  await setT(210); s = await S();
  ck('① 再生が C に移ると C の説明だけになる（B は閉じる）', s.notes === '説明C', s);
  await pg.click(`#vp-bm-list-${ID} [data-bm-idx="0"] .vp-bm-ttl`); await wait(200); s = await S();
  ck('① 再生中だけの間も、手で開いたものは次に移るまでそのまま', s.notes === '説明A,説明C', s);
  await setT(270); s = await S();
  ck('① 説明の無い D に移ると何も開かない（手で開いた A も閉じる）', s.notes === '', s);
  await pick('note', 'hide'); s = await S();
  ck('① 隠す: 閉じて、再生が移っても開かない', s.note === 'hide' && s.notes === '', s);
  await setT(70); s = await S();
  ck('① （隠すのまま）', s.notes === '', s);

  console.log('── ② 仕切り: 閉じる／全部開く／再生中だけ ──');
  await pg.evaluate(id => window.vpDivFoldAll(id), ID);   // 全部閉じる
  s = await S();
  ck('② 「閉じる」・どの区切りも閉じている', s.div === 'hide' && s.rows === '', s);
  await pick('div', 'all'); s = await S();
  ck('② 全部開く: 全部の行が出る', s.div === 'all' && s.rows === 'A,B,C,D', s);
  await pick('div', 'now'); s = await S();
  if (process.env.SHOT) await pg.locator(`#vp-bm-section-${ID}`).screenshot({ path: process.env.SHOT + '/autoopen.png' });
  ck('② 再生中だけ: 再生中（前半）の区切りだけ開く', s.div === 'now' && s.rows === 'A,B', s);
  await setT(220); s = await S();
  ck('② 後半に移ると後半だけ開く（前半は閉じる）', s.rows === 'C,D', s);
  await pick('div', 'hide'); s = await S();
  ck('② 閉じる', s.div === 'hide' && s.rows === '', s);

  console.log('── ④ 狭い列では仕切りの名前を1行目に広く・範囲と件数は下の行（v53.125）──');
  const lay = w => pg.evaluate(([id, w]) => {
    const sec = document.getElementById('vp-bm-section-' + id); sec.style.width = w ? w + 'px' : '';
    const L = 'シッティングと仰向けガードの理論と崩しの基礎';
    window.videos[0].bmDividers[0].label = L; window.vpDivFold && window.vpBmNoteAll && 0;
    return new Promise(r => requestAnimationFrame(() => {
      const d = document.querySelector(`#vp-bm-list-${id} .vp-bm-div-fold`); const t = d.querySelector('.vp-bm-div-t'), n = d.querySelector('.vp-bm-div-n');
      const tr = t.getBoundingClientRect(), nr = n.getBoundingClientRect(), dr = d.getBoundingClientRect();
      r({ lines: Math.round(tr.height / (parseFloat(getComputedStyle(t).fontSize) * 1.5)), below: nr.top >= tr.bottom - 2, inside: nr.right <= dr.right + 1 && nr.left >= dr.left - 1, tw: Math.round(tr.width) });
    }));
  }, [ID, w]);
  await pg.evaluate(id => { window.videos[0].bmDividers[0].label = 'シッティングと仰向けガードの理論と崩しの基礎'; window.vpDivFoldAll(id); window.vpDivFoldAll(id); }, ID); await wait(200);
  const n270 = await lay(270);
  if (process.env.SHOT) await pg.locator(`#vp-bm-section-${ID}`).screenshot({ path: process.env.SHOT + '/div270.png' });
  ck('④ 270px の列: 名前は2行まで・範囲と件数は名前の下の行・はみ出さない', n270.lines <= 2 && n270.below && n270.inside, n270);
  await pg.evaluate(id => { window.videos[0].bmDividers[0].label = '前半'; window.vpDivFoldAll(id); window.vpDivFoldAll(id); }, ID); await wait(200);
  const wide = await lay(0);
  ck('④ 広い列で短い名前なら今までどおり1行（範囲と件数は右）', wide.lines === 1 && !wide.below && wide.inside, wide);
  await pg.evaluate(id => { document.getElementById('vp-bm-section-' + id).style.width = ''; const d = window.videos[0].bmDividers[0]; d.label = JSON.parse(window.__snapV)[0].bmDividers[0].label; }, ID);

  console.log('── ③ この端末に覚える・動画のデータは変えない ──');
  await pick('div', 'now');
  ck('③ 「再生中だけ」は localStorage wk_bmAutoOpen に入る', await pg.evaluate(() => JSON.parse(localStorage.getItem('wk_bmAutoOpen') || '{}').div === true));
  await pg.evaluate(id => { window.closeVPanel(); window.openVPanel(id); }, ID); await pg.waitForSelector('#vp-bm-list-AAAAAAAAAAA'); await setT(220); s = await S();
  ck('③ 開き直しても「再生中だけ」で、再生中の区切りだけ開く', s.div === 'now' && s.rows === 'C,D', s);
  const diff = await pg.evaluate(() => { const a = JSON.parse(window.__snapV)[0], b = window.videos[0]; return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])); });
  // パネルを開いた・閉じたときの記録（最後に再生・再生回数・見た位置）は前から書く。ブックマーク・仕切り・メモは変えない
  ck('③ ブックマーク・仕切り・メモ（動画のデータ）を変えない', diff.every(k => /^(lastPlayed|lastViewed|playCount|views|lastOpened|watched|lastWatched|lastPos|resume)/.test(k)), diff);
  ck('JSエラーなし', errs.length === 0, errs);
  await ctx.close();
}
console.log(fail ? `\n✗ ${fail}件ずれ` : '\n✓ 説明・仕切りの「再生中だけ」: 問題なし');
await b.close(); srv.close(); process.exit(fail ? 1 : 0);
