// ═══ ドリル（v52.989・オーナー決定 mock-drill.html: 端は A「±ボタン」／回す画面は A「道場」と B「一覧」の両方） ═══
// 使い方: node tools/drill-check.mjs
// 本物の index.html で（YouTube のプレーヤーは時刻だけ進む偽物に差し替える）:
//   ① ブックマークの行の DRILL: その時刻〜次のブックマークがそのまま区間・名前はブックマークの題名
//   ②A 同じ区間から何本でも（ある区間は押すと小さなメニュー・2本目から番号）／③D 印は文字の DRILL
//   ② ループしたまま端を合わせる: 終わりに来たら開始へ戻る・±1秒・今の位置・開始は終了より前のまま
//   ③ 反転・速度はドリルが覚え、カードを閉じたら動画パネルの反転・速度を元に戻す
//   ④ 動画のデータ（v.bookmarks 等）を1文字も変えない・動画の保存を呼ばない
//   ⑤ 「DRILL ここから」→「■ ここまで」の2回押し（開始は押した2秒前）・やめるなら何も保存しない
//   ⑥ Drill タブ: ライブラリと同じ部品（左の欄・リストの窓・カード/テーブル・一括編集・フィルターの窓）・マスタードリル／カスタムドリル・
//      並べ方・名前・カスタムドリルに入れる/外す・ドリルの絞り込みがライブラリの絞り込みに漏れない・削除（確認・印だけ残す）
//   ⑦ 回す: 道場モード（大きい3つのボタン）／一覧のまま、の切り替え・N回で次へ・やった +1（記録）・反転をドリルに覚える・終わる
//   ⑧ 同期（本物の firebase.js を偽のクラウドにつなぐ・2端末）: 書くのは変えた1件だけ（items.{id}）・ほかの端末に届く・
//      消した印が届いて復活しない・クラウドを読めない端末は書かない・ほかのアカウントの控えを送らない・バックアップに入り復元で戻る
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 打ち切り'); process.exit(3); }, 170000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8261;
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
      getCurrentTime: () => st.t, seekTo: (t) => { st.t = t; st.ended = false; }, playVideo: () => { st.playing = true; opts?.events?.onStateChange?.({ data: 1 }); },
      pauseVideo: () => { st.playing = false; opts?.events?.onStateChange?.({ data: 2 }); },
      getPlayerState: () => st.ended ? 0 : st.playing ? 1 : 2, setPlaybackRate: r => { st.rate = r; }, getPlaybackRate: () => st.rate,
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

// ─────────────── 前半: 画面（ログインなし） ───────────────
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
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
  pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|google is not|Failed to read the 'localStorage' property/i.test(s)) errs.push(s.split('\n')[0]); });   // プレビューの埋め込み枠（止めてある外部のページ）の中で検査用の下ごしらえが動いたときの SecurityError は数えない
  let promptAns = [];
  pg.on('dialog', d => { if (d.type() === 'prompt') d.accept(promptAns.length ? promptAns.shift() : undefined).catch(() => {}); else d.accept().catch(() => {}); });
  await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await pg.waitForFunction(() => window.openVPanel && window.wkDrillFromBm && window.videos);
  const BMS = [{ time: 0, label: 'イントロ', note: '' }, { time: 60, label: 'デラヒーバフック', note: '膝の裏', star: 2 }, { time: 200, label: 'グリップ', note: '' }, { time: 900, label: '仕上げ', note: '', endTime: 960 }];
  await pg.evaluate(BMS => {
    window.videos.length = 0;
    window.videos.push({ id: 'AAAAAAAAAAA', ytId: 'AAAAAAAAAAA', pt: 'youtube', title: '教則A', duration: 1800, tb: [], cat: [], pos: [], tags: [], bookmarks: JSON.parse(JSON.stringify(BMS)) });
    window.videos.push({ id: 'BBBBBBBBBBB', ytId: 'BBBBBBBBBBB', pt: 'youtube', title: '教則B', duration: 600, tb: [], cat: [], pos: [], tags: [], bookmarks: [{ time: 30, label: 'エビ', note: '' }] });
    window.__saves = 0; window.__saveStacks = []; window.debounceSave = () => { window.__saves++; window.__saveStacks.push(new Error().stack.split('\n').slice(2,5).join(' | ')); }; window.saveUserData = window.debounceSave;
    window.openVPanel('AAAAAAAAAAA');
  }, BMS);
  await pg.waitForSelector('#vp-bm-list-AAAAAAAAAAA');
  await pg.waitForFunction(() => window._vpDrillKit.now() != null);
  await pg.evaluate(() => window.vpDivFoldAll?.('AAAAAAAAAAA'));
  const yt = () => pg.evaluate(() => { const p = window.__yt[window.__yt.length - 1]; return { t: p.__st.t, rate: p.__st.rate }; });
  // v53.121: 行の LOOP は ⋯ の中。開いていなければ開く
  const bmActs = async (vid, i) => { if (!await pg.locator(`#vp-bm-list-${vid} [data-bm-idx="${i}"] .vp-bm-acts`).count()) { await pg.click(`#vp-bm-list-${vid} [data-bm-idx="${i}"] .vp-bm-more`); await wait(100); } };
  // v53.118: ループの2回押しの1回目は ⚙ の引き出し（残す ＞ ループを作る）から
  const loopTap = async () => { await pg.evaluate(() => window.wkVpDrawerClose?.()); await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu [data-k="loop"]'); await pg.click('#vp-more-menu [data-k="loop"]'); };
  const loopTileHasPill = async () => { await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu [data-k="loop"]');
    const ok = await pg.evaluate(() => /LOOP/.test(document.querySelector('#vp-more-menu [data-k="loop"] .drl-pill')?.textContent || '')); await pg.evaluate(() => window.wkVpDrawerClose?.()); return ok; };
  const setT = t => pg.evaluate(t => { window.__yt.filter(p => !p.__st.dead).forEach(p => { p.__st.t = t; }); }, t);
  const store = () => pg.evaluate(() => JSON.parse(localStorage.getItem('wk_drills') || '{}'));
  const alive = s => Object.values(s.items || {}).filter(d => !d.del);

  console.log('── ① ブックマークの行の LOOP ──');
  // v53.121 から LOOP・☆・編集 は行の ⋯ の中（mock-bm-title.html の C）
  await bmActs('AAAAAAAAAAA', 1);
  let row = await pg.evaluate(() => [...document.querySelectorAll('#vp-bm-list-AAAAAAAAAAA [data-bm-idx="1"] .vp-bm-acts > *')].map(c => c.className.includes('vp-bm-drill') ? 'LOOP' : c.className.includes('vp-bm-star') ? 'STAR' : /編集/.test(c.textContent) ? 'EDIT' : '').filter(Boolean).join('>'));
  ck('① 行の ⋯ に LOOP・★・編集 の順で並ぶ', row === 'LOOP>STAR>EDIT', row);
  const noWrap = await pg.evaluate(() => { const e = [...document.querySelectorAll('#vp-bm-list-AAAAAAAAAAA [data-bm-idx="1"] .vp-bm-acts button')].find(x => /編集/.test(x.textContent)); return e && e.getBoundingClientRect().height < 30 && document.documentElement.scrollWidth <= 390; });
  ck('① 390px でも「編集」が1行のまま・横にはみ出さない', noWrap);
  await setT(30);
  await bmActs('AAAAAAAAAAA', 1); await pg.click('#vp-bm-list-AAAAAAAAAAA [data-bm-idx=\"1\"] .vp-bm-acts .vp-bm-drill');
  await wait(300);
  let card = await pg.evaluate(() => ({ name: document.getElementById('vp-drill-name')?.value, a: document.getElementById('vp-drill-a')?.textContent, b: document.getElementById('vp-drill-b')?.textContent }));
  ck('① その時刻〜次のブックマークが区間・名前はブックマークの題名', card.name === 'デラヒーバフック' && card.a === '1:00' && card.b === '3:20', card);
  // カードを開いても再生位置は動かさない（v53.166・オーナー「ループを作成しようとするとなんでいちいちループの頭にプレイバックされるのか」）
  await wait(600);
  ck('① カードを開いても区間の頭へ飛ばない', (await yt()).t < 40 && /ループで確認/.test(await pg.textContent('#vp-drill-prev')), [await yt(), await pg.textContent('#vp-drill-prev')]);
  await pg.evaluate(() => window.wkDrillNudge('b', 1)); await pg.evaluate(() => window.wkDrillNudge('a', 1)); await wait(400);
  ck('① ± で端を動かしても再生位置は動かない', (await yt()).t < 40, await yt());
  await pg.evaluate(() => { window.wkDrillNudge('b', -1); window.wkDrillNudge('a', -1); });
  await setT(199.5); await wait(900);
  ck('① 終わりを過ぎても頭へ戻さない（ループで確認を押していない）', (await yt()).t >= 200, await yt());
  await pg.click('#vp-drill-prev'); await wait(300);
  ck('① 「ループで確認」を押すと区間の頭からくり返す', Math.abs((await yt()).t - 60) < 1.5 && await pg.evaluate(() => document.getElementById('vp-drill-prev').classList.contains('on')), await yt());

  console.log('── ② ループしたまま端を合わせる ──');
  await setT(199.5); await wait(900);
  let y = await yt();
  ck('② 終わりに来たら開始へ戻る（ループ）', y.t >= 60 && y.t < 62, y);
  ck('② 何回目かを出す', /2回目/.test(await pg.textContent('#vp-drill-loops')));
  // 端の調整は動画のスキップと同じ部品・刻み（v52.994）: ◀1m ◀30s ◀10s ◀3s ◀1s | 1s▶ 3s▶ 10s▶ 30s▶ 1m▶
  const labels = await pg.evaluate(() => [...document.querySelector('#vp-drill-slot .dr-edge2').querySelectorAll('.ab-skip-btn')].map(b => b.textContent.replace(/\s/g, '')).join(' '));
  ck('② 端の調整はスキップの列と同じ形（1s・3s・10s・30s・1m）', labels === '◀1m ◀30s ◀10s ◀3s ◀1s 1s▶ 3s▶ 10s▶ 30s▶ 1m▶', labels);
  const nb = (row, lab) => pg.locator(`#vp-drill-slot .dr-edge2:nth-child(${row}) .ab-skip-btn`, { hasText: lab }).first();
  const rows = await pg.evaluate(() => [...document.querySelectorAll('#vp-drill-slot .dr-card > *')].findIndex(e => e.classList.contains('dr-edge2')) + 1);
  await nb(rows, '◀10s').click(); await nb(rows + 1, '30s▶').click(); await wait(100);
  let cd = await pg.evaluate(() => [document.getElementById('vp-drill-a').textContent, document.getElementById('vp-drill-b').textContent]);
  ck('② ◀10s で開始が10秒前・30s▶ で終了が30秒後', cd.join() === '0:50,3:50', cd);
  await nb(rows, '1m▶').click(); await nb(rows, '1m▶').click(); await nb(rows, '1m▶').click(); await nb(rows, '1m▶').click(); await wait(100);
  cd = await pg.evaluate(() => [document.getElementById('vp-drill-a').textContent, document.getElementById('vp-drill-b').textContent]);
  ck('② 1m で詰めても開始は終了の1秒前で止まる', cd.join() === '3:49,3:50', cd);
  ck('② 390px でも横にはみ出さない', await pg.evaluate(() => document.documentElement.scrollWidth <= 390 && [...document.querySelectorAll('#vp-drill-slot .ab-skip-btn')].every(b => b.getBoundingClientRect().right <= 390)));
  await pg.evaluate(() => { window.wkDrillNudge('a', -169); window.wkDrillNudge('b', -30); });   // 3:49→1:00・3:50→3:20
  card = await pg.evaluate(() => ({ a: document.getElementById('vp-drill-a')?.textContent, b: document.getElementById('vp-drill-b')?.textContent }));
  ck('（検査の準備: 開始 1:00・終了 3:20 に戻す）', card.a === '1:00' && card.b === '3:20', card);
  await pg.evaluate(() => { window.wkDrillNudge('b', 1); window.wkDrillNudge('a', -1); });
  card = await pg.evaluate(() => ({ a: document.getElementById('vp-drill-a')?.textContent, b: document.getElementById('vp-drill-b')?.textContent, len: document.getElementById('vp-drill-len')?.textContent }));
  ck('② ±1秒で端が動き、長さも変わる', card.a === '0:59' && card.b === '3:21' && /2:22/.test(card.len), card);
  await setT(120.4); await pg.evaluate(() => window.wkDrillSetNow('b'));
  ck('② 今の位置で終わりを決める', await pg.textContent('#vp-drill-b') === '2:00');
  // 終了を「今の位置」で決めた瞬間に頭へ飛ばない（v53.157・オーナー「おしりのほうを確定した瞬間にループの頭にいきなりジャンプするのやめて」）
  await wait(700);
  ck('② 終了を「今の位置」で決めても頭へ飛ばず、そのまま続きを再生する', (await yt()).t >= 120 && /続きを再生中/.test(await pg.textContent('#vp-drill-loops')), [await yt(), await pg.textContent('#vp-drill-loops')]);
  await setT(100); await wait(450); await setT(119.6); await wait(900);
  ck('② 再生位置が区間に入ったら、ふつうのループに戻る（終わりで頭へ）', (await yt()).t < 62, await yt());
  // 終わりより先へ手で動かしたら引き戻さない → 「今の位置」で終わりを先へ伸ばせる（v53.165・オーナー「終わりをもっと先に伸ばしたいのにそれ以上先を再生できない」）
  await setT(100); await wait(450); await setT(140); await wait(900);
  ck('② 終わりより先へ手で動かしても引き戻さない（区間の外を再生中）', (await yt()).t >= 140 && /区間の外/.test(await pg.textContent('#vp-drill-loops')), [await yt(), await pg.textContent('#vp-drill-loops')]);
  await pg.evaluate(() => window.wkDrillSetNow('b')); await wait(500);
  ck('② そこで「今の位置」を押すと終わりが先へ伸び、頭へ飛ばない', /^2:2[01]$/.test(await pg.textContent('#vp-drill-b')) && (await yt()).t >= 140, [await pg.textContent('#vp-drill-b'), await yt()]);
  await setT(30); await wait(900);
  ck('② 始まりより前へ手で動かしても引き戻さない', (await yt()).t < 40, await yt());
  await setT(100); await wait(450);
  ck('② 区間に戻ると、ふつうのループ', /回目/.test(await pg.textContent('#vp-drill-loops')), await pg.textContent('#vp-drill-loops'));
    // ループ再生のバー（_ab）でも同じ: ループ中に終了を現在地にしても頭へ飛ばない
  await pg.evaluate(() => window.wkDrillCancel());
  const abOk = await pg.evaluate(async () => {
    const k = window._vpDrillKit, w = ms => new Promise(r => setTimeout(r, ms));
    const p = window.__yt[window.__yt.length - 1];
    k.loop(30, 90); await w(300); p.__st.t = 60; await w(300);
    window.vpAbSwitchField('end'); window.vpAbSetCurrentField(); await w(700);
    const t1 = p.__st.t;
    p.__st.t = 40; await w(450); p.__st.t = 200; await w(500);
    const t2 = p.__st.t; k.loopStop?.();
    return { t1, t2 };
  });
  ck('② ループ再生のバーでも、終了を現在地にした瞬間に頭へ飛ばない・区間に入ればループに戻る', abOk.t1 >= 60 && abOk.t2 < 35, abOk);
  await pg.evaluate(() => window.wkDrillFromRange('AAAAAAAAAAA', 59, 120)); await wait(300);   // 続きの検査のためにカードを開き直す（開始 0:59・終了 2:00）
  await setT(150); await pg.evaluate(() => window.wkDrillSetNow('a'));
  ck('② 開始を終了より後にはできない', await pg.textContent('#vp-drill-a') === '0:59');
  await pg.evaluate(() => { for (let i = 0; i < 200; i++) window.wkDrillNudge('a', 1); });
  ck('② ±で詰めても開始は終了の1秒前まで', await pg.textContent('#vp-drill-a') === '1:59');
  await pg.evaluate(() => { for (let i = 0; i < 59; i++) window.wkDrillNudge('a', -1); });

  console.log('── ③ 反転・速度 ──');
  await pg.click('.dr-mir'); await pg.click('.dr-chip:has-text("×0.5")'); await wait(200);
  let vp = await pg.evaluate(() => ({ mir: !!window._vpMirrored, tr: document.getElementById('vpanel-iframe-container')?.style.transform }));
  ck('③ 反転を押すと動画パネルが反転する（いつものリバースと同じ）', vp.mir && /scaleX\(-1\)/.test(vp.tr), vp);
  await wait(300);
  ck('③ 速度 ×0.5 が効く', (await yt()).rate === 0.5, await yt());
  await pg.evaluate(() => document.getElementById('vp-drill-slot').scrollIntoView()); await shot(pg, '1-card');
  await pg.fill('#vp-drill-name', 'フックの出し入れ');
  await pg.click('.dr-save'); await wait(400);
  let s = await store(), s0;
  let d1 = alive(s)[0];
  ck('③ 保存したループが区間・名前・反転・速度を覚える', alive(s).length === 1 && d1.vid === 'AAAAAAAAAAA' && d1.a === 60 && d1.b === 120 && d1.mir === true && d1.sp === 0.5 && d1.title === 'フックの出し入れ', d1);
  vp = await pg.evaluate(() => ({ mir: !!window._vpMirrored, slot: document.getElementById('vp-drill-slot').innerHTML }));
  await wait(300);
  ck('③ 閉じたら動画パネルの反転・速度を元に戻す・カードが消える', !vp.mir && (await yt()).rate === 1 && vp.slot === '', { vp, yt: await yt() });
  await bmActs('AAAAAAAAAAA', 1);
  ck('① 保存したブックマークの LOOP に印と本数が付く', await pg.evaluate(() => { const b = document.querySelector('#vp-bm-list-AAAAAAAAAAA [data-bm-idx="1"] .vp-bm-acts .vp-bm-drill'); return b.classList.contains('on') && /LOOP/.test(b.textContent) && b.querySelector('.drl-bm-n')?.textContent === '1'; }));
  console.log('── ②A 同じブックマーク区間から複数（v52.991） ──');
  await bmActs('AAAAAAAAAAA', 1); await pg.click('#vp-bm-list-AAAAAAAAAAA [data-bm-idx=\"1\"] .vp-bm-acts .vp-bm-drill'); await wait(200);
  ck('②A ループがある区間は、押すと小さなメニュー（その区間のループ・▶・直す・＋ もう1本）', await pg.evaluate(() => { const p = document.getElementById('drl-bm-pop'); return !!p && /フックの出し入れ/.test(p.textContent) && !!p.querySelector('[data-run]') && !!p.querySelector('[data-edit]') && /この区間でもう1本/.test(p.textContent); }));
  await pg.click('#drl-bm-pop [data-new]'); await wait(200);
  ck('②A 「＋ この区間でもう1本」で同じ区間のカードが出る', await pg.evaluate(() => document.getElementById('vp-drill-a')?.textContent === '1:00' && document.getElementById('vp-drill-b')?.textContent === '3:20' && !document.getElementById('drl-bm-pop')));
  const b1 = await pg.evaluate(() => document.getElementById('vp-drill-name').value);
  await pg.click('.dr-save'); await wait(200);
  await bmActs('AAAAAAAAAAA', 1); await pg.click('#vp-bm-list-AAAAAAAAAAA [data-bm-idx=\"1\"] .vp-bm-acts .vp-bm-drill'); await wait(150); await pg.click('#drl-bm-pop [data-new]'); await wait(200);
  const b2 = await pg.evaluate(() => document.getElementById('vp-drill-name').value);
  ck('②A 2本目からは番号（デラヒーバフック → デラヒーバフック 2）', b1 === 'デラヒーバフック' && b2 === 'デラヒーバフック 2', [b1, b2]);
  await pg.click('#vp-drill-slot .dr-x'); await wait(150);
  ck('②A LOOP の本数が2になる', await pg.evaluate(() => document.querySelector('#vp-bm-list-AAAAAAAAAAA [data-bm-idx="1"] .drl-bm-n')?.textContent === '2'));
  await bmActs('AAAAAAAAAAA', 1); await pg.click('#vp-bm-list-AAAAAAAAAAA [data-bm-idx=\"1\"] .vp-bm-acts .vp-bm-drill'); await wait(150);
  await pg.evaluate(() => [...document.querySelectorAll('#drl-bm-pop [data-edit]')].pop().click()); await wait(200);
  ck('②A 「直す」でそのループの区間を直すカード', /区間を直す/.test(await pg.textContent('#vp-drill-slot')));
  await pg.click('#vp-drill-slot .dr-x'); await wait(150);
  { const st0 = await store(); for (const d of alive(st0).filter(d => d.title === 'デラヒーバフック')) await pg.evaluate(id => window.wkDrillDelete(id), d.id); await wait(150); }
  ck('③D 絵文字ではなく文字の LOOP（行・⚙ の引き出しの「ループを作る」）', await pg.evaluate(() => !/🏋/.test(document.getElementById('vp-bm-section-AAAAAAAAAAA').textContent)) && await loopTileHasPill());

  console.log('── ④ 動画のデータに触らない ──');
  let vv = await pg.evaluate(() => ({ bms: window.videos[0].bookmarks, saves: window.__saveStacks.filter(x => !/openVPanel|closeVPanel/.test(x)).length }));
  ck('④ v.bookmarks は1文字も変わらない・動画の保存を呼ばない（パネルを開くときの保存は今までどおり）', JSON.stringify(vv.bms) === JSON.stringify(BMS) && vv.saves === 0, vv);

  console.log('── ⑤ 2回押し ──');
  await setT(300.6);
  await loopTap(); await wait(300);
  ck('⑤ 1回目で「■ ここまで」になる（引き出しの「ループを作る」は「終わりで押す」）', /ここまで/.test(await pg.textContent('#vp-drill-slot')) && await pg.evaluate(() => window.wkDrillTapArmed('AAAAAAAAAAA')));
  await setT(330.2);
  await pg.click('#vp-drill-slot .dr-tap-end'); await wait(300);
  card = await pg.evaluate(() => ({ a: document.getElementById('vp-drill-a')?.textContent, b: document.getElementById('vp-drill-b')?.textContent, name: document.getElementById('vp-drill-name')?.value }));
  ck('⑤ 開始は押した2秒前・終わりは2回目の位置・名前はトラック（開始が入っているブックマーク）の名前', card.a === '4:58' && card.b === '5:30' && card.name === 'グリップ', card);
  await pg.click('#vp-drill-slot .dr-x'); await wait(200);
  ck('⑤ やめると何も保存しない', alive(await store()).length === 1);
  // 同じトラックから作ると番号をふる（v52.990）。最初の1本は番号なし・今あるドリルの名前は書き換えない
  const tap2 = async (a, b) => { await setT(a); await loopTap(); await wait(250); await setT(b); await pg.click('#vp-drill-slot .dr-tap-end'); await wait(250);
    return pg.evaluate(() => document.getElementById('vp-drill-name')?.value); };
  let nm = await tap2(240, 260); await pg.click('.dr-save'); await wait(200);
  const n2 = await tap2(300.6, 330); await pg.click('.dr-save'); await wait(200);
  const n3 = await tap2(250, 280);
  // 2回押しの「ここまで」で頭へ飛ばない（v53.115・オーナー「終了ボタンおすとループの先頭にジャンプするのやめて」）
  await wait(700);
  ck('⑤ 「ここまで」を押しても区間の頭へ飛ばず、そのまま続きを再生する', (await yt()).t >= 279.5 && /ループで確認/.test(await pg.textContent('#vp-drill-loops')), [await yt(), await pg.textContent('#vp-drill-loops')]);
  await setT(260); await wait(450); await setT(279.6); await wait(900);
  ck('⑤ 区間に戻って終わりに着いても、頭へ戻さない', (await yt()).t >= 280, await yt());
  await pg.evaluate(() => window.wkDrillPrev(true)); await wait(300); await setT(279.6); await wait(900);
  ck('⑤ 「ループで確認」を押してあれば、終わりで頭へ', (await yt()).t < 252, await yt());
  ck('⑤ 同じトラックから作るたびに番号をふる（グリップ → グリップ 2 → グリップ 3）', nm === 'グリップ' && n2 === 'グリップ 2' && n3 === 'グリップ 3', [nm, n2, n3]);
  await pg.click('#vp-drill-slot .dr-x'); await wait(200);
  s0 = await store();
  ck('⑤ 番号を付けても、前のループの名前は書き換えない', alive(s0).filter(d => /^グリップ/.test(d.title)).map(d => d.title).sort().join('|') === 'グリップ|グリップ 2', alive(s0).map(d => d.title));
  for (const d of alive(s0).filter(d => /^グリップ/.test(d.title))) await pg.evaluate(id => window.wkDrillDelete(id), d.id);
  await wait(200);
  ck('⑤ 消した分は番号の数えに入らない', await tap2(300, 320) === 'グリップ');
  await pg.click('#vp-drill-slot .dr-x'); await wait(200);
  await bmActs('AAAAAAAAAAA', 3); await pg.click('#vp-bm-list-AAAAAAAAAAA [data-bm-idx=\"3\"] .vp-bm-acts .vp-bm-drill'); await wait(200);
  ck('① 終わりの時刻があるブックマークはそこまで', await pg.textContent('#vp-drill-b') === '16:00');
  await pg.click('.dr-save'); await wait(200);
  // ── 動画パネルの「ループ」の枠（v53.115・オーナー決定 mock-vp-loops.html の A）──
  {
    const st0 = JSON.stringify(await store()), sv0 = await pg.evaluate(() => window.__saves);
    const mine = alive(await store()).filter(d => d.vid === 'AAAAAAAAAAA').sort((x, y) => x.a - y.a);
    const box = await pg.evaluate(() => { const b = document.querySelector('#vp-loops-AAAAAAAAAAA .vp-loops'), hd = [...document.querySelectorAll('#vp-bm-section-AAAAAAAAAAA .vp-lbl')].find(x => /ブックマーク/.test(x.textContent));
      return { has: !!b, above: !!(b && hd && (b.compareDocumentPosition(hd) & Node.DOCUMENT_POSITION_PRECEDING)) && !!document.querySelector('#vp-bm-list-AAAAAAAAAAA') && !!(document.querySelector('#vp-bm-list-AAAAAAAAAAA').compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING), rows: b ? b.querySelectorAll('.vp-loop-row').length : 0, n: b?.querySelector('.vp-loops-n')?.textContent, first: b?.querySelector('.vp-loop-t')?.textContent }; });
    ck('LP ブックマークの一覧の下に「ループ」の枠（v53.152）・この動画のループが全部並ぶ（区間の早い順）', box.has && box.above && box.rows === mine.length && box.n === mine.length + '本', [box, mine.length]);
    await pg.evaluate(() => document.getElementById('vp-loops-AAAAAAAAAAA').scrollIntoView()); await shot(pg, 'vp-loops');
    await pg.locator('#vp-loops-AAAAAAAAAAA .vp-loop-t').first().click(); await wait(300);
    let ls = await pg.evaluate(() => window._vpDrillKit.loopState());
    ck('LP ↻ 時刻を押すと動画パネルでその区間をループ再生（頭から・ループのバーが ON）', ls.on && Math.abs(ls.a - mine[0].a) < 0.6 && Math.abs(ls.b - mine[0].b) < 0.6 && Math.abs((await yt()).t - mine[0].a) < 1.5
      && await pg.evaluate(() => /ON/.test(document.getElementById('vpanel-ab-area')?.textContent || '')) && await pg.locator('#vp-loops-AAAAAAAAAAA .vp-loop-t.on').count() === 1, [ls, await yt()]);
    await setT(mine[0].b + 0.2); await wait(500);
    ck('LP 終わりまで来たら頭へ戻る', Math.abs((await yt()).t - mine[0].a) < 1.5, await yt());
    await pg.locator('#vp-loops-AAAAAAAAAAA .vp-loop-t').first().click(); await wait(200);
    ck('LP もう一度押すと止まる', !(await pg.evaluate(() => window._vpDrillKit.loopState().on)) && await pg.locator('#vp-loops-AAAAAAAAAAA .vp-loop-t.on').count() === 0);
    await pg.locator('#vp-loops-AAAAAAAAAAA .vp-loop-t').nth(1).click(); await wait(200);
    await pg.evaluate(() => window.vpAbToggleLoop()); await wait(200);
    ck('LP ループのバーの方で止めても、枠の印が消える', await pg.locator('#vp-loops-AAAAAAAAAAA .vp-loop-t.on').count() === 0);
    // v53.148: 見出しはブックマーク・メモと同じ帯（.vp-sec-hd）と丸い ＋／−
    const hd = await pg.evaluate(() => { const h = document.querySelector('#vp-loops-AAAAAAAAAAA .vp-sec-hd'), b = document.querySelector('#vp-bm-section-AAAAAAAAAAA > .vp-sec-hd');
      return { band: !!h, bg: h && getComputedStyle(h).backgroundColor, bmBg: b && getComputedStyle(b).backgroundColor, btn: h?.querySelector('.vp-fold')?.textContent,
        x: [h?.querySelector('.vp-fold')?.getBoundingClientRect().left, b?.querySelector('.vp-fold')?.getBoundingClientRect().left].map(Math.round) }; });
    ck('LP 見出しはブックマークと同じ帯・丸い −・＋／− の左の端がそろう（v53.148）', hd.band && hd.bg === hd.bmBg && hd.btn === '−' && hd.x[0] === hd.x[1], hd);
    await pg.click('#vp-loops-AAAAAAAAAAA .vp-fold'); await wait(150);
    ck('LP 畳める（この端末だけに覚える）・畳むと ＋ と「N本」', await pg.locator('#vp-loops-AAAAAAAAAAA .vp-loop-row').count() === 0 && await pg.evaluate(() => JSON.parse(localStorage.getItem('wk_drillPrefs') || '{}').vpFold) === true
      && await pg.textContent('#vp-loops-AAAAAAAAAAA .vp-fold') === '＋' && await pg.textContent('#vp-loops-AAAAAAAAAAA .vp-loops-n') === mine.length + '本');
    await pg.click('#vp-loops-AAAAAAAAAAA .vp-loops-lbl'); await wait(150);
    ck('LP 「↻ ループ」の文字を押しても開く', await pg.locator('#vp-loops-AAAAAAAAAAA .vp-loop-row').count() === mine.length);
    // ⋯ を本物のクリックで押すとメニューが見える所に出て、押せる（v53.153・オーナー「⋯ が反応なし」）
    {
      // マインドマップ／マップの画面から開いた動画パネルは z-index 10000（mindmap.css・flowchart.css）。その上に出ること
      await pg.evaluate(() => { document.getElementById('vpanel').style.zIndex = '10000'; });
      await pg.locator('#vp-loops-AAAAAAAAAAA .vp-loop-more').first().click(); await wait(250);
      const pm = await pg.evaluate(() => { const m = document.getElementById('drl-pop'); if (!m) return { has: false };
        const r = m.getBoundingClientRect(), b = m.querySelector('button[data-act]'), br = b?.getBoundingClientRect();
        const hit = br && document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
        return { has: true, vis: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight, onTop: !!(hit && m.contains(hit)), z: getComputedStyle(m).zIndex, par: m.parentElement?.id || m.parentElement?.tagName, hitEl: hit?.className || hit?.id || hit?.tagName }; });
      ck('LP 行の ⋯ を押すとメニューが画面の中・いちばん上に出る（マップから開いたパネルの上にも・v53.156）', pm.has && pm.vis && pm.onTop, pm);
      await pg.evaluate(() => { document.getElementById('drl-pop')?.remove(); document.getElementById('vpanel').style.zIndex = ''; });
    }
    ck('LP 枠を押してもループのデータと動画は変わらず、動画の保存も呼ばない', JSON.stringify(await store()) === st0 && await pg.evaluate(() => window.__saves) === sv0);
    // v53.118 から「LOOP ここから」は見出しに無い（⚙ の引き出しの「ループを作る」）
    ck('LP 呼び名は「ループ」（LOOP の印・ドリルの文字が無い）', await pg.evaluate(() => { const t = document.getElementById('vp-bm-section-AAAAAAAAAAA').textContent; return !/ドリル|DRILL/.test(t) && /LOOP/.test(t); }) && await loopTileHasPill());
  }
  await pg.evaluate(() => window.closeVPanel());
  await pg.evaluate(() => window.openVPanel('BBBBBBBBBBB')); await pg.waitForSelector('#vp-bm-list-BBBBBBBBBBB');
  {
    const n0 = alive(await store()).filter(d => d.vid === 'BBBBBBBBBBB').length;
    const em = await pg.evaluate(() => ({ box: !!document.querySelector('#vp-loops-BBBBBBBBBBB .vp-loops .vp-sec-hd'), n: document.querySelector('#vp-loops-BBBBBBBBBBB .vp-loops-n')?.textContent, hint: document.querySelector('#vp-loops-BBBBBBBBBBB .vp-loops-empty')?.textContent || '' }));
    ck('LP ループが0本の動画でも枠を出し、作り方を一言（v53.148・オーナー「デフォルトでループも表示」）', n0 === 0 && em.box && em.n === '0本' && /ループを作る/.test(em.hint), [n0, em]);
  }
  await pg.waitForFunction(() => window._vpDrillKit.now() != null);
  await setT(12); await loopTap(); await wait(250); await setT(20); await pg.click('#vp-drill-slot .dr-tap-end'); await wait(250);
  ck('⑤ 開始より前にブックマークが無ければ、動画の名前', await pg.evaluate(() => document.getElementById('vp-drill-name')?.value) === '教則B');
  await pg.click('#vp-drill-slot .dr-x'); await wait(200);
  await bmActs('BBBBBBBBBBB', 0); await pg.click('#vp-bm-list-BBBBBBBBBBB [data-bm-idx=\"0\"] .vp-bm-acts .vp-bm-drill'); await wait(200);
  ck('① 最後のブックマークは動画の終わりまで', await pg.textContent('#vp-drill-b') === '10:00');
  await pg.click('.dr-save'); await wait(200);
  await pg.evaluate(() => window.closeVPanel());

  console.log('── ⑥ Drill タブ（ライブラリと同じ部品・v52.991） ──');
  await pg.evaluate(() => { window.switchTab('drills'); window.wkDrillKind('loop'); }); await wait(300);   // ここからしばらくはループだけを並べて見る（★ は⑦で）
  const parts = await pg.evaluate(() => ['.lib-sidebar', '.lib-sb-cv-box .lvt-inner-btn', '.wk-seg.wk-seg-full', '.lib-sb-search', '.fs-acc-hdr', '.results-header .toolbar-normal', '.results-header .bulk-inline', '.lib-sb-toggle', '.card-list .card .card-thumb', '.card-actions .ca-btn']
    .filter(q => !document.querySelector('#drillsTab ' + q)));
  ck('⑥ ライブラリと同じ部品で組んである（左の欄・リスト・ビュー・検索・フィルター・上のバー・一括・カード）', parts.length === 0, parts);
  const cardNames = () => pg.$$eval('#drillsTab .card-list .card-title [data-user-text]', a => a.map(x => x.textContent));
  let names = await cardNames();
  ck('⑥ 「すべて」にループ3本', names.length === 3 && /3本/.test(await pg.textContent('#drl-rc')), names);
  await pg.evaluate(() => window.wkDrillSortKey('video')); await wait(100);
  names = await cardNames();
  ck('⑥ 並べ替え「元の動画」: 動画の名前の順・同じ動画は時刻の順', names.join('|') === 'フックの出し入れ|仕上げ|エビ', names);
  await pg.evaluate(() => window.wkDrillSortKey('created'));
  promptAns = ['新しい名前'];
  await pg.locator('#drillsTab .card-actions .ca-btn:has-text("⋯")').first().click(); await wait(100);
  await pg.click('#drl-pop button[data-act="rename"]'); await wait(200);
  ck('⑥ ⋯ から名前を変える', alive(await store()).some(d => d.title === '新しい名前'));
  await pg.evaluate(() => window.wkDrillView('table')); await wait(150);
  ck('⑥ テーブルでも同じ本数（.org-table）', await pg.evaluate(() => document.querySelectorAll('#drillsTab .org-table tbody tr.org-tr').length) === 3);
  // 列設定（v52.992）: ライブラリと同じ下から出る窓。チェックで出し入れ・⠿ をドラッグで並べ替え。conf.cols に1件で持つ
  const drag = async (from, to) => { const a = await pg.locator(from).boundingBox(), b = await pg.locator(to).boundingBox();
    await pg.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await pg.mouse.down();
    for (let k = 1; k <= 8; k++) await pg.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + (b.y + b.height / 2 - a.y - a.height / 2) * k / 8 + (b.y > a.y ? 4 : -4));
    await pg.mouse.up(); await wait(250); };
  const heads = () => pg.$$eval('#drillsTab .org-table thead th[data-col]', a => a.map(x => x.dataset.col).join(','));
  ck('⑥ 列設定: 最初は「作った日」以外を出す', await heads() === 'title,video,range,len,mir,sp', await heads());
  await pg.click('#drillsTab .drl-tool-btn:has-text("列設定")'); await wait(150);
  await pg.click('#drl-col-menu-panel [data-cv-id="mir"] input'); await wait(150);
  ck('⑥ チェックを外すとその列が消える', !/(^|,)mir(,|$)/.test(await heads()), await heads());
  await pg.click('#drl-col-menu-panel [data-cv-id="created"] input'); await wait(150);
  ck('⑥ チェックを入れるとその列が出る', /created/.test(await heads()), await heads());
  await drag('#drl-col-menu-panel [data-cv-id="sp"] .cv-drag-handle', '#drl-col-menu-panel [data-cv-id="video"] .cv-drag-handle');
  ck('⑥ ⠿ をドラッグして列を並べ替える', (await heads()).startsWith('title,sp,video'), await heads());
  const cc = (await store()).conf?.cols;
  const BASE8 = ['video', 'range', 'len', 'mir', 'sp', 'created'];
  ck('⑥ 列設定は conf.cols に1件で持つ（全部の列が残る・並べ替えと隠すだけ）', cc && BASE8.every(k => cc.order.includes(k)) && new Set(cc.order).size === cc.order.length && cc.hide.includes('mir') && !cc.hide.includes('created') && BASE8.filter(k => cc.hide.includes(k)).join() === 'mir', cc);
  await pg.evaluate(() => document.getElementById('drl-col-menu')?.remove());
  // ── ⑥b 足した列（v52.997〜999）: チャンネル・プレイリスト・サムネイルを隠す。タグ・カスタム列・ドリル専用の列は v52.999 でやめた
  //    （オーナー「ドリルに対して情報が多すぎる」）。前の版で作ったドリル専用の列の定義と値は消さない
  const oldDrill = alive(await store())[0].id;
  await pg.evaluate(id => {
    const A = window.videos.find(v => v.id === 'AAAAAAAAAAA'); A.ch = 'チャンネルA'; A.pl = 'プレイリストA'; A.tb = ['トップ'];
    window._cvApplySharedRemote?.({ cols: [{ id: 'gc_t1', type: 'checkbox', label: '今週やった' }], deleted: [], master: { columns: [], unifiedOrder: [] } });
    // 前の版（v52.997〜998）で作ったドリル専用の列の定義と値（ここではクラウドから届いた形で入れる）
    const raw = window.wkDrills.raw(), d = raw.items[id];
    window._drillApplyRemote({ items: { [id]: { ...d, cf: { dc_old1: '左から' }, at: Date.now() + 5 } }, menus: {}, conf: { dc_old1: { id: 'dc_old1', type: 'text', label: '相手', created: 1, at: Date.now() + 5 } } }, null, false);
    window.renderDrills();
  }, oldDrill); await wait(150);
  await pg.click('#drillsTab .drl-tool-btn:has-text("列設定")'); await wait(150);
  const menuKeys = await pg.$$eval('#drl-col-menu-panel [data-cv-sort="drillcols"]', a => a.map(x => x.dataset.cvId));
  ck('⑥b 列設定は ループの6列＋チャンネル・プレイリスト だけ（タグ・カスタム列・ループ専用の列は出さない・v52.999）',
    menuKeys.length === 8 && ['channel', 'playlist'].every(k => menuKeys.includes(k)) && !menuKeys.some(k => /^(tag|cf:|dc:)/.test(k)), menuKeys);
  ck('⑥b ループ専用の列を作る入口は無い', await pg.evaluate(() => !document.querySelector('#drl-col-menu-panel .drl-col-add') && typeof window.wkDrillOwnColEdit === 'undefined'));
  ck('⑥b 足した列は最初は隠れている（表が勝手に広がらない）', !/channel|playlist/.test(await heads()), await heads());
  await pg.click('#drl-col-menu-panel [data-cv-id="channel"] input'); await wait(150);
  ck('⑥b チェックを入れると出る', /channel/.test(await heads()), await heads());
  const cellTxt = k => pg.$$eval(`#drillsTab .org-table td[data-col="${k}"]`, a => a.map(x => x.textContent.trim()));
  ck('⑥b チャンネルは元の動画の値', (await cellTxt('channel')).filter(x => x === 'チャンネルA').length === 2, await cellTxt('channel'));
  // サムネイル（この端末だけ）
  await pg.click('#drl-col-menu-panel .drl-thumb-row input'); await wait(150);
  ck('⑥b サムネイルを隠せる', await pg.evaluate(() => !document.querySelector('#drillsTab .org-table img.org-thumb')));
  ck('⑥b サムネイルの表示はこの端末だけ（ループの文書に書かない）', await pg.evaluate(() => JSON.parse(localStorage.getItem('wk_drillPrefs') || '{}').thumb) === false && !JSON.stringify((await store()).conf.cols).includes('thumb'));
  await pg.click('#drl-col-menu-panel .drl-thumb-row input'); await wait(150);
  ck('⑥b サムネイルを戻せる', await pg.evaluate(() => !!document.querySelector('#drillsTab .org-table img.org-thumb')));
  await pg.click('#drl-col-menu-panel [data-cv-id="channel"] input'); await wait(150);
  await pg.evaluate(() => document.getElementById('drl-col-menu')?.remove());
  const s6 = await store();
  ck('⑥b 前の版のループ専用の列の定義と値は消さない（列設定を変えても残る）', s6.conf.dc_old1?.label === '相手' && s6.items[oldDrill]?.cf?.dc_old1 === '左から', [s6.conf.dc_old1, s6.items[oldDrill]?.cf]);
  // 列幅（v52.993）: 見出しの右端（.rh）をドラッグ。ライブラリと同じ addResizeHandle・この端末だけに覚える
  const thW = k => pg.evaluate(k => Math.round(document.querySelector(`#drillsTab .org-table th[data-col="${k}"]`).getBoundingClientRect().width), k);
  const sortBefore = await pg.evaluate(() => JSON.parse(localStorage.getItem('wk_drillPrefs') || '{}').msort);
  const w0 = await thW('video');
  { await pg.evaluate(() => document.querySelector('#drillsTab .org-table th[data-col="video"] .rh').scrollIntoView({ inline: 'center', block: 'nearest' })); await wait(100);
    const r = await pg.locator('#drillsTab .org-table th[data-col="video"] .rh').boundingBox();
    await pg.mouse.move(r.x + 2, r.y + r.height / 2); await pg.mouse.down();
    for (let k = 1; k <= 6; k++) await pg.mouse.move(r.x + 2 + 15 * k, r.y + r.height / 2);
    await pg.mouse.up(); await wait(300); }
  const w1 = await thW('video');
  ck('⑥ 見出しの右端をドラッグすると列幅が変わる', w1 >= w0 + 70, [w0, w1]);
  ck('⑥ 行のセルも同じ幅', await pg.evaluate(() => Math.round(document.querySelector('#drillsTab .org-table td[data-col="video"]').getBoundingClientRect().width)) === w1);
  // 狭める（同じ見出しの中で離す＝クリックが見出しに届く場面）
  { await pg.evaluate(() => document.querySelector('#drillsTab .org-table th[data-col="video"] .rh').scrollIntoView({ inline: 'center', block: 'nearest' })); await wait(100);
    const r = await pg.locator('#drillsTab .org-table th[data-col="video"] .rh').boundingBox();
    await pg.mouse.move(r.x + 2, r.y + r.height / 2); await pg.mouse.down();
    for (let k = 1; k <= 4; k++) await pg.mouse.move(r.x + 2 - 10 * k, r.y + r.height / 2);
    await pg.mouse.up(); await wait(300); }
  const w2 = await thW('video');
  ck('⑥ 狭めることもできる', w2 <= w1 - 30, [w1, w2]);
  ck('⑥ 離した直後のクリックで並べ替えが動かない（見出しの中で離しても）', await pg.evaluate(() => JSON.parse(localStorage.getItem('wk_drillPrefs') || '{}').msort) === sortBefore);
  const w1b = w1;
  { const savedW = await pg.evaluate(() => JSON.parse(localStorage.getItem('wk_drillPrefs') || '{}').colW?.video), cols1 = (await store()).conf?.cols || {};
    ck('⑥ 列幅はこの端末だけに覚える（wk_drillPrefs.colW・ループの文書には書かない）', savedW === w2 && !('colW' in cols1) && !JSON.stringify(cols1).includes(String(w2)), [savedW, w2, cols1]); }
  await pg.evaluate(() => { window.wkDrillView('card'); window.wkDrillView('table'); }); await wait(150);
  ck('⑥ 表示を切り替えても列幅が残る', await thW('video') === w2, await thW('video'));
  await pg.evaluate(() => window.wkDrillView('card')); await wait(100);
  // カスタムドリル（リストの窓はライブラリの .cv-picker-modal と同じ）
  await pg.click('#drillsTab .results-header .lib-sb-toggle'); await wait(350);   // ライブラリと同じく ≡ で左の欄を開く
  await pg.click('#drillsTab .lib-sb-cv-box .lvt-inner-btn'); await wait(150);
  ck('⑥ リストの窓: マスターループ／カスタムループ／新しく作る', await pg.evaluate(() => { const o = document.querySelector('#drl-picker-overlay .cv-picker-modal'); return !!o && /すべて/.test(o.textContent) && /自分のリスト/.test(o.textContent) && /新しいリストを作成/.test(o.textContent); }));
  // v53.176: リストの作り方はライブラリと同じ窓（名前 → 手動で選択／条件で自動選択）→ フィルターの窓で中身を決める
  const libViews0 = await pg.evaluate(() => JSON.stringify(window._cvViews || null));
  await pg.click('#drl-picker-overlay .cv-picker-new'); await wait(250);
  ck('⑥ 新しいリストは、ライブラリと同じ「新しいビューを作成」の窓（名前・手動で選択／条件で自動選択・テンプレートの帯なし）', await pg.evaluate(() => { const m = document.getElementById('cv-new-modal'); return m.style.display === 'flex' && !!document.getElementById('cv-sel-manual-lbl').offsetParent && !!document.getElementById('cv-sel-condition-lbl').offsetParent && !document.getElementById('cv-step1').firstElementChild.offsetParent; }));
  await pg.fill('#cv-new-name', '空のメニュー'); await pg.click('#cv-step1 button:has-text("次へ")'); await wait(500);
  let em = Object.values((await store()).menus).find(m => m.name === '空のメニュー');
  let win = await pg.evaluate(() => ({ open: (document.getElementById('uni-popup')?.getBoundingClientRect().width || 0) > 0, hd: document.querySelector('#uni-popup .uni-col-vc .uni-col-hdr')?.textContent || '', rows: document.querySelectorAll('#uni-popup .uni-col-vc .uni-vc-row').length, modal: document.getElementById('cv-new-modal').style.display }));
  ck('⑥ 作ると、フィルターの窓が「押して入れる／外す」で開く（全部のループと★が並ぶ）', em && em.ids.length === 0 && !em.cond && win.open && /押して入れる/.test(win.hd) && win.rows >= 2 && win.modal === 'none', [em, win]);
  await pg.locator('#uni-popup .uni-col-vc .uni-vc-row').nth(0).click(); await wait(200);
  ck('⑥ 右の列を押すと入る（✓ が付く・窓は開いたまま）', Object.values((await store()).menus).find(m => m.name === '空のメニュー').ids.length === 1 && await pg.evaluate(() => (document.getElementById('uni-popup')?.getBoundingClientRect().width || 0) > 0 && document.querySelectorAll('#uni-popup .uni-vc-row.drl-in').length === 1));
  await shot(pg, '8-listadd');
  await pg.locator('#uni-popup .uni-col-vc .uni-vc-row.drl-in').click(); await wait(200);
  ck('⑥ もう一度押すと外れる', Object.values((await store()).menus).find(m => m.name === '空のメニュー').ids.length === 0);
  await pg.evaluate(() => window.uniClose()); await wait(300);
  em = Object.values((await store()).menus).find(m => m.name === '空のメニュー');
  ck('④ 空のカスタムループを作れる・作るとそれを開く', em && em.ids.length === 0 && /このリストは空です/.test(await pg.textContent('#drl-body')), em);
  ck('⑥ ライブラリのリストは作らない・変えない', (await pg.evaluate(() => JSON.stringify(window._cvViews || null))) === libViews0);
  // 条件で自動選択: 絞り込みそのものがリストの中身になる
  await pg.evaluate(() => window.wkDrillNewMenu()); await wait(200);
  await pg.fill('#cv-new-name', '条件のリスト'); await pg.click('#cv-sel-condition-lbl'); await pg.click('#cv-step1 button:has-text("次へ")'); await wait(500);
  let cm = Object.values((await store()).menus).find(m => m.name === '条件のリスト');
  ck('⑥ 条件のリストを作ると、フィルターの窓が条件を決める形で開く', cm && cm.cond && cm.ids.length === 0 && await pg.evaluate(() => /このリストに入るもの/.test(document.querySelector('#uni-popup .uni-col-vc .uni-col-hdr')?.textContent || '')), cm);
  const chName = await pg.evaluate(() => (window.videos[0].channel || window.videos[0].ch));
  await pg.evaluate(n => window.uniToggle('channel', n), chName); await wait(200);
  await pg.evaluate(() => window.uniClose()); await wait(300);
  cm = Object.values((await store()).menus).find(m => m.name === '条件のリスト');
  ck('⑥ 条件を触って閉じただけでは保存しない（v53.177・上書き保存を押したときだけ）', cm && !cm.cond.F.channel, cm);
  await pg.evaluate(id => window.wkDrillListEdit(id), cm.id); await wait(300);
  ck('⑥ 変える前は「上書き保存」を押せない', await pg.evaluate(() => document.querySelector('#uni-popup .drl-cond-save')?.disabled === true));
  await pg.evaluate(n => window.uniToggle('channel', n), chName); await wait(200);
  await pg.click('#uni-popup .drl-cond-save'); await wait(200);
  await pg.evaluate(() => window.uniClose()); await wait(300);
  cm = Object.values((await store()).menus).find(m => m.name === '条件のリスト');
  const cmShown = await pg.evaluate(() => ({ n: document.querySelectorAll('#drillsTab .card-list .card').length, all: document.querySelectorAll('#drillsTab .card-list .card').length }));
  ck('⑥ 「上書き保存」で条件がリストに保存され、そのリストには条件に当たるものが並ぶ（Picks の絞り込みは元のまま）', cm && JSON.stringify(cm.cond.F.channel) === JSON.stringify([chName]) && cm.ids.length === 0 && cmShown.n >= 1 && await pg.evaluate(() => window._drillUni.f.channel.size === 0), [cm, cmShown]);
  await pg.evaluate(() => window.wkDrillPick('master')); await wait(150);
  await pg.locator('#drillsTab .card-actions .ca-btn:has-text("⋯")').first().click(); await wait(100);
  await pg.click('#drl-pop button[data-act="menu"]'); await wait(150);
  ck('⑥ 「リストに入れる」の行き先に条件のリストは出ない', await pg.evaluate(([a, b]) => !!document.querySelector(`#drl-pop button[data-act="m:${a}"]`) && !document.querySelector(`#drl-pop button[data-act="m:${b}"]`), [em.id, cm.id]));
  await pg.mouse.click(5, 5); await wait(150);
  await pg.evaluate(id => { window.wkDrillPick('master'); const S = JSON.parse(localStorage.getItem('wk_drills')); }, cm.id);
  await pg.evaluate(() => window.wkDrillPick('master')); await wait(150);
  await pg.locator('#drillsTab .card-actions .ca-btn:has-text("⋯")').first().click(); await wait(100);
  await pg.click('#drl-pop button[data-act="menu"]'); await wait(150);
  await pg.click(`#drl-pop button[data-act="m:${em.id}"]`); await wait(200);
  ck('④ ⋯ の「カスタムループに入れる」で足せる', Object.values((await store()).menus).find(m => m.name === '空のメニュー')?.ids.length === 1);
  // 一括編集で選んで、新しいカスタムドリルを作って入れる
  await pg.evaluate(() => window.wkDrillBulk(true)); await wait(100);
  await pg.locator('#drillsTab .sel-circle').nth(0).click(); await pg.locator('#drillsTab .sel-circle').nth(1).click(); await wait(100);
  await shot(pg, '2-list');
  ck('⑥ 一括編集で選ぶと上のバーが「2本選択」になる（ライブラリと同じ .bulk-inline）', /2本選択/.test(await pg.textContent('#drillsTab .bulk-inline.active')));
  await pg.click('#drillsTab .bulk-inline .bbt:has-text("リストに入れる")'); await wait(150);
  await pg.click('#drl-pop button[data-act="new"]'); await wait(250);
  ck('⑥ 選んだものから作るときは、追加方法を聞かない', await pg.evaluate(() => document.getElementById('cv-new-modal').style.display === 'flex' && !document.getElementById('cv-sel-manual-lbl').offsetParent));
  await pg.fill('#cv-new-name', '朝のガード'); await pg.click('#cv-step1 button:has-text("次へ")'); await wait(300);
  s = await store();
  const menu = Object.values(s.menus).find(m => !m.del && m.name === '朝のガード');
  ck('⑥ 選んだものでカスタムループを作る', menu && menu.ids.length === 2, s.menus);
  // 手動の並べ替え（v52.992）: カスタムドリルの中の順。⇅ 並べ替え の窓と、テーブルの行の ⠿
  await pg.evaluate(id => window.wkDrillPick(id), menu.id); await wait(150);
  const mOrder = async () => Object.values((await store()).menus).find(m => m.id === menu.id).ids.slice();
  const o0 = await mOrder();
  ck('⑥ カスタムループを開くと「⇅ 並べ替え」が出る（マスターループには出ない）', await pg.locator('#drillsTab .drl-tool-btn:has-text("並べ替え")').count() === 1);
  await pg.click('#drillsTab .drl-tool-btn:has-text("並べ替え")'); await wait(150);
  await drag(`#drl-order-menu-panel [data-cv-id="${o0[1]}"] .cv-drag-handle`, `#drl-order-menu-panel [data-cv-id="${o0[0]}"] .cv-drag-handle`);
  let o1 = await mOrder();
  ck('⑥ ⇅ 並べ替え の窓で ⠿ をドラッグすると、カスタムループの順が変わる（中身は同じ）', o1.join() === [o0[1], o0[0]].join(), [o0, o1]);
  ck('⑥ カードの並びも新しい順', (await cardNames()).join('|') === o1.map(id => s.items[id].title).join('|'), await cardNames());
  await pg.evaluate(() => document.getElementById('drl-order-menu')?.remove());
  await pg.evaluate(() => window.wkDrillView('table')); await wait(150);
  ck('⑥ テーブルでは「カスタムループの順」のとき行に ⠿ が出る', await pg.locator('#drillsTab tr[data-cv-sort="drillrows"] .cv-drag-handle').count() === 2);
  await drag(`#drillsTab tr[data-cv-id="${o1[1]}"] .cv-drag-handle`, `#drillsTab tr[data-cv-id="${o1[0]}"] .cv-drag-handle`);
  ck('⑥ テーブルの行の ⠿ でも並べ替えられる', (await mOrder()).join() === o0.join(), await mOrder());
  await pg.evaluate(() => window.wkDrillSortKey('title')); await wait(100);
  ck('⑥ ほかの並べ方のときは ⠿ を出さない（見かけの順で保存しない）', await pg.locator('#drillsTab tr[data-cv-sort="drillrows"]').count() === 0);
  await pg.evaluate(() => { window.wkDrillSortKey('menu'); window.wkDrillView('card'); }); await wait(100);
  // カスタムドリルから外しても、ドリルは消えない
  await pg.evaluate(id => window.wkDrillPick(id), em.id); await wait(150);
  await pg.evaluate(() => window.wkDrillBulk(true)); await pg.locator('#drillsTab .sel-circle').nth(0).click(); await wait(100);
  await pg.click('#drillsTab .bulk-inline .bbt:has-text("このリストから外す")'); await wait(200);
  s = await store();
  ck('⑥ 「このカスタムループから外す」はリストから外すだけ（ループは残る）', Object.values(s.menus).find(m => m.name === '空のメニュー').ids.length === 0 && alive(s).length === 3);
  await pg.evaluate(() => { window.wkDrillBulk(false); window.wkDrillPick('master'); }); await wait(150);
  // フィルターの窓（ライブラリと同じ uniOpen）。ドリルの絞り込みはライブラリの絞り込みに漏れない
  const libBefore = await pg.evaluate(() => JSON.stringify({ f: Object.fromEntries(Object.entries(window.filters || {}).map(([k, v]) => [k, v instanceof Set ? [...v] : v])), q: window._uniVideoQ || '' }));
  await pg.click('#drillsTab .results-header .lib-sb-toggle'); await wait(350);
  await pg.click('#drillsTab .fs-acc-hdr:has-text("その他")'); await wait(200);
  ck('⑥ フィルターの「その他」はライブラリと同じ窓で、ループの項目（まだやっていない・1週間以上・反転）', await pg.evaluate(() => { const p = document.getElementById('uni-popup'); return p?.classList.contains('open') && /反転/.test(p.textContent) && !/まだやっていない/.test(p.textContent) && /該当/.test(p.textContent); }));
  await pg.click('#uni-popup .uni-row:has-text("反転")'); await wait(200);
  ck('⑥ 反転で絞ると、反転のループだけが出る（窓の件数も同じ）', (await cardNames()).join('|') === '新しい名前' && /1 本/.test(await pg.textContent('#uni-hit')), await cardNames());
  ck('⑥ ループの絞り込みはライブラリの絞り込み（filters・タイトル検索）を変えない', await pg.evaluate(() => JSON.stringify({ f: Object.fromEntries(Object.entries(window.filters || {}).map(([k, v]) => [k, v instanceof Set ? [...v] : v])), q: window._uniVideoQ || '' })) === libBefore);
  ck('⑥ 左の欄の「その他」に件数が出る', await pg.evaluate(() => document.getElementById('drl-uni-state-badge')?.textContent === '1'));
  await pg.evaluate(() => window.uniClose()); await wait(100);
  await pg.click('#drillsTab .tab-bar-btn:has-text("フィルターをリセット")'); await wait(150);
  ck('⑥ フィルターをリセットで全部に戻る', (await cardNames()).length === 3);
  await pg.fill('#drl-si', 'エビ'); await wait(150);   // 左の欄の検索（まだ開いている）
  ck('⑥ 検索はループの名前と元の動画の名前に効く', (await cardNames()).join('|') === 'エビ', await cardNames());
  await pg.fill('#drl-si', ''); await wait(100);
  const delId = alive(s).find(d => !menu.ids.includes(d.id)).id;
  await pg.evaluate(id => window.wkDrillDelete(id), delId); await wait(200);
  s = await store();
  ck('⑥ 削除は確認のうえ、消した印（del）だけを残す', s.items[delId]?.del === true && alive(s).length === 2, s.items[delId]);
  vv = await pg.evaluate(() => ({ bms: window.videos[0].bookmarks, saves: window.__saveStacks.filter(x => !/openVPanel|closeVPanel/.test(x)).length, st: window.__saveStacks }));
  ck('④ ここまでの操作で動画のデータは変わらない', JSON.stringify(vv.bms) === JSON.stringify(BMS) && vv.saves === 0, vv);

  console.log('── ⑦ Picks＝ループと★（v53.168） ──');
  // オーナー「ループと、星をつけたブックマーク。その部分だけを抽出して閲覧できる」「回す画面は消していい。元々の画面を使えばいい」
  await pg.evaluate(() => { window.closeVPanel?.(); window.wkDrillPick('master'); window.wkDrillView('card'); window.wkDrillSortKey('video'); window.wkDrillKind('all'); }); await wait(300);
  const cards = () => pg.evaluate(() => [...document.querySelectorAll('#drillsTab .card-list .card')].map(c => ({ id: c.dataset.id, star: c.querySelector('.drl-k-star')?.textContent || '', t: c.querySelector('.card-title').textContent })));
  let ks = await cards();
  const sid = ks.find(k => k.star)?.id;
  ck('⑦ すべて: ループ2本と、★を付けたブックマーク1本（★★ デラヒーバフック）が並ぶ', ks.length === 3 && ks.filter(k => k.star).length === 1 && ks.find(k => k.star).star === '★★' && /デラヒーバフック/.test(ks.find(k => k.star).t) && sid === 'bm|AAAAAAAAAAA|60', ks);
  ck('⑦ タブの名前は「Picks」', /Picks/.test(await pg.textContent('#tnav-drills')) && /Picks/.test(await pg.textContent('#drlSidebar .lib-sb-hdr-title')));
  await pg.evaluate(() => window.wkDrillKind('star')); await wait(150);
  ck('⑦ 「★」に切り替えると★だけ', (await cards()).map(k => k.id).join() === sid, await cards());
  await pg.evaluate(() => window.wkDrillStarMin(3)); await wait(150);
  ck('⑦ 「★3」にすると ★★ は出ない', (await cards()).length === 0);
  await pg.evaluate(() => { window.wkDrillStarMin(1); window.wkDrillKind('loop'); }); await wait(150);
  ck('⑦ 「ループ」に切り替えるとループだけ', (await cards()).length === 2 && (await cards()).every(k => !k.star));
  await pg.evaluate(() => window.wkDrillKind('all')); await wait(150);
  ck('⑦ 切り替えはこの端末だけ（wk_drillPrefs）', (await pg.evaluate(() => JSON.parse(localStorage.getItem('wk_drillPrefs')))).kind === 'all');
  ck('⑦ 回す画面・回数・道場は無い', await pg.evaluate(() => !document.getElementById('drill-run') && typeof window.wkDrillRun === 'undefined' && typeof window.wkDrillDid === 'undefined'
    && !/回す|道場|やった|計\d+回/.test(document.getElementById('drillsTab').textContent)), await pg.evaluate(() => document.getElementById('drillsTab').textContent.match(/回す|道場|やった|計\d+回/)));
  const lst = () => pg.evaluate(() => ({ open: window.openVPanelId, ...window._vpDrillKit?.loopState?.() }));
  // ★ を押す: いつもの動画パネルがその位置から開く。既定はくり返さない
  await pg.click(`#drillsTab .card[data-id="${sid}"] .card-thumb`); await wait(1700);
  let l0 = await lst();
  ck('⑦ ★ を押すと、いつもの動画パネルがその位置（1:00）から開く・くり返さない', l0.open === 'AAAAAAAAAAA' && !l0.on && (await yt()).t >= 59 && (await yt()).t < 75, [l0, await yt()]);
  await pg.evaluate(() => window.wkDrillStarLoop(true)); await pg.evaluate(id => window.wkDrillOpen(id), sid); await wait(500);
  l0 = await lst();
  ck('⑦ 「★ を開いたとき」を「区間をくり返す」にすると、その区間（1:00〜3:20）をくり返す', l0.on && Math.abs(l0.a - 60) < 1 && Math.abs(l0.b - 200) < 1, l0);
  // ⏮ ⏭: 一覧に並んでいた順で前後の1件へ
  const want = await pg.evaluate(sid => { const ids = [...document.querySelectorAll('#drillsTab .card-list .card')].map(c => c.dataset.id), nx = ids[(ids.indexOf(sid) + 1) % ids.length];
    const d = JSON.parse(localStorage.getItem('wk_drills')).items[nx]; return d && { vid: d.vid, a: d.a, b: d.b }; }, sid);
  await pg.evaluate(() => window.vpNav(1)); await wait(1900);
  l0 = await lst();
  ck('⑦ 動画パネルの ⏭ で、一覧の次の1件（ループ）がくり返した状態で開く', want && l0.open === want.vid && l0.on && Math.abs(l0.a - want.a) < 1 && Math.abs(l0.b - want.b) < 1, [want, l0]);
  await pg.evaluate(() => window.vpNav(-1)); await wait(1900);
  l0 = await lst();
  ck('⑦ ⏮ で元の ★ の区間へ戻る', l0.open === 'AAAAAAAAAAA' && l0.on && Math.abs(l0.a - 60) < 1, l0);
  await pg.evaluate(() => { window.closeVPanel?.(); window.wkDrillStarLoop(false); }); await wait(200);
  ck('⑦ パネルを閉じると ⏮ ⏭ の一覧は外れる', await pg.evaluate(() => !window._vpNavHook));
  // カードの「プレビュー」（v53.169・オーナー「カードビューでは通常リストと同じようにプレビューボタン」）: ライブラリのカードと同じ部品
  ck('⑦ カードに「プレビュー」（ライブラリと同じ .card-pv-btn・サムネの下）', await pg.evaluate(() => { const c = [...document.querySelectorAll('#drillsTab .card-list .card')]; return c.length === 3 && c.every(x => { const b = x.querySelector('.card-tcol > .card-pv-btn'); return b && b.textContent === 'プレビュー'; }); }));
  await pg.click(`#drillsTab .card[data-id="${sid}"] .card-pv-btn`); await wait(300);
  let pv = await pg.evaluate(sid => { const c = document.querySelector(`#drillsTab .card[data-id="${sid}"]`), f = c.querySelector('.card-pv-layer iframe'); return { src: f?.src || '', pair: !!c.querySelector('.card-pv-pair'), panel: window.openVPanelId || null }; }, sid);
  ck('⑦ 押すとサムネの上で、その区間の頭（1:00）から音ありで流れる（v53.170・mute を付けない）・動画パネルは開かない', /embed\/AAAAAAAAAAA/.test(pv.src) && !/mute/.test(pv.src) && /start=60/.test(pv.src) && pv.pair && !pv.panel, pv);
  await pg.click(`#drillsTab .card[data-id="${sid}"] .card-pv-go`); await wait(1500);
  ck('⑦ 「開く」で動画パネルがその位置から開き、プレビューは消える', await pg.evaluate(() => window.openVPanelId === 'AAAAAAAAAAA' && !document.querySelector('#drillsTab .card-pv-layer')) && (await yt()).t >= 59 && (await yt()).t < 80, await yt());
  await pg.evaluate(() => window.closeVPanel?.()); await wait(200);
  // テーブル表示: 行を押すと右に再生の段（v53.169・オーナー「リストビューではマインドマップでつくったプレビューを右に」）
  await pg.setViewportSize({ width: 1300, height: 850 });
  await pg.evaluate(() => window.wkDrillView('table')); await wait(250);
  await pg.click(`#drillsTab tr.org-tr[data-id="${sid}"] td[data-col="title"]`); await wait(900);
  let dk = await pg.evaluate(() => { const el = document.getElementById('drl-dock'), r = el?.getBoundingClientRect(), tb = document.querySelector('#drillsTab .org-table-wrap')?.getBoundingClientRect();
    return { st: window.wkDrillDockState(), open: el?.classList.contains('open'), right: r && Math.round(window.innerWidth - r.right), left: r && r.left, tbRight: tb && tb.right, panel: window.openVPanelId || null,
      bm: document.querySelectorAll('#drl-dk-list .mm-dbm').length, lp: document.querySelectorAll('#drl-dk-list .vp-loop-row').length, on: document.querySelector('#drillsTab tr.drl-dk-on')?.dataset.id, ttl: document.getElementById('drl-dk-ttl')?.textContent }; });
  ck('⑦ テーブルの行を押すと、右に再生の段が出る（一覧は見えたまま・動画パネルは開かない）', dk.open && dk.right === 0 && dk.left > 600 && dk.tbRight <= dk.left + 1 && !dk.panel && dk.on === sid && /デラヒーバフック/.test(dk.ttl), dk);
  ck('⑦ 段はその位置（1:00）から再生し、下にその動画のブックマークとループが並ぶ', dk.st && dk.st.vid === 'AAAAAAAAAAA' && !dk.st.loop && dk.st.t >= 59 && dk.st.t < 75 && dk.bm === 4 && dk.lp >= 1, dk);
  const loopRow = await pg.evaluate(() => { const ids = [...document.querySelectorAll('#drillsTab tr.org-tr[data-id]')].map(t => t.dataset.id).filter(id => !id.startsWith('bm|')); const it = JSON.parse(localStorage.getItem('wk_drills')).items[ids[0]]; return { id: it.id, vid: it.vid, a: it.a, b: it.b }; });
  await pg.click(`#drillsTab tr.org-tr[data-id="${loopRow.id}"] td[data-col="title"]`); await wait(1200);
  dk = await pg.evaluate(() => window.wkDrillDockState());
  ck('⑦ 別の行（ループ）を押すと段がそのループに替わり、区間をくり返す', dk && dk.id === loopRow.id && dk.loop && Math.abs(dk.a - loopRow.a) < 1 && Math.abs(dk.b - loopRow.b) < 1, [dk, loopRow]);
  await pg.evaluate(b => { window.__yt.filter(p => !p.__st.dead).forEach(p => { p.__st.t = b + 0.5; }); }, loopRow.b); await wait(700);
  dk = await pg.evaluate(() => window.wkDrillDockState());
  ck('⑦ 段のループは、終わりに着いたら頭へ戻る', dk && dk.t < loopRow.a + 3, dk);
  await pg.click(`#drillsTab tr.org-tr[data-id="${loopRow.id}"] td[data-col="title"]`); await wait(300);
  ck('⑦ 同じ行をもう一度押すと段を閉じ、再生も止める', await pg.evaluate(() => !window.wkDrillDockState() && !document.getElementById('drl-dock').classList.contains('open') && !document.querySelector('#drl-dk-player iframe, #drl-dk-player video, #drl-dk-yt')));
  await pg.click(`#drillsTab tr.org-tr[data-id="${sid}"] td[data-col="title"]`); await wait(900);
  await pg.click('#drl-dk-vp'); await wait(1500);
  ck('⑦ 段の「動画パネルで開く」で、段を閉じていつもの動画パネルへ', await pg.evaluate(() => window.openVPanelId === 'AAAAAAAAAAA' && !window.wkDrillDockState()));
  await pg.evaluate(() => window.closeVPanel?.()); await wait(200);
  await pg.click(`#drillsTab tr.org-tr[data-id="${sid}"] td[data-col="title"]`); await wait(500);
  await pg.evaluate(() => window.switchTab('home')); await wait(600);
  ck('⑦ ほかのタブへ移ると段は閉じる', await pg.evaluate(() => !window.wkDrillDockState()));
  // ライブラリのテーブル表示でも同じ段（v53.170・オーナー「通常のライブラリのリストビューでも採用して」）
  await pg.evaluate(() => window._libView('org')); await wait(500);
  if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/lib-before.png' });
  await pg.evaluate(() => document.querySelector('#org-row-AAAAAAAAAAA .org-td-fixed-title').click()); await wait(900);
  if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/lib-dock.png' });
  let ld = await pg.evaluate(() => { const el = document.getElementById('drl-dock'), r = el?.getBoundingClientRect(), tb = document.getElementById('org-table-wrap')?.getBoundingClientRect();
    return { st: window.wkDrillDockState(), open: el?.classList.contains('open'), right: r && Math.round(window.innerWidth - r.right), left: r && r.left, tbRight: tb && tb.right, panel: window.openVPanelId || null,
      bm: document.querySelectorAll('#drl-dk-list .mm-dbm').length, on: document.querySelector('#orgList tr.drl-dk-on')?.id, hit: (() => { const b = document.getElementById('drl-dk-x').getBoundingClientRect(); return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.id; })() }; });
  ck('⑦ ライブラリのテーブルの行を押すと、右に同じ再生の段（表は見えたまま・動画パネルは開かない・頭から）', ld.open && ld.st?.lib && ld.st.vid === 'AAAAAAAAAAA' && !ld.st.loop && ld.right === 0 && ld.left > 600 && ld.tbRight <= ld.left + 1 && !ld.panel && ld.bm === 4 && ld.on === 'org-row-AAAAAAAAAAA' && ld.hit === 'drl-dk-x', ld);
  // ── 再生の段: 端のつまみで大きさ・速度・リピート・ブックマーク・ループを作る（v53.192・オーナー決定 1A・2B）──
  {
    const dkYt = () => pg.evaluate(() => { const p = window.__yt.filter(x => !x.__st.dead).pop(); return p ? { t: p.__st.t, rate: p.__st.rate, playing: p.__st.playing } : null; });
    const g0 = await pg.evaluate(() => { const el = document.getElementById('drl-dock'), g = el.querySelector('.drl-dk-grip').getBoundingClientRect(); return { w: el.offsetWidth, gx: g.left + g.width / 2, gy: g.top + g.height / 2 }; });
    await pg.mouse.move(g0.gx, g0.gy); await pg.mouse.down(); await pg.mouse.move(g0.gx - 60, g0.gy, { steps: 4 }); await pg.mouse.move(g0.gx - 120, g0.gy, { steps: 4 }); await pg.mouse.up(); await wait(200);
    const g1 = await pg.evaluate(() => { const el = document.getElementById('drl-dock'), r = el.getBoundingClientRect(), tb = document.getElementById('org-table-wrap')?.getBoundingClientRect();
      return { w: el.offsetWidth, saved: JSON.parse(localStorage.getItem('wk_drlDock') || '{}').w, pad: parseFloat(getComputedStyle(document.getElementById('libMain')).paddingRight), left: r.left, tbRight: tb && tb.right }; });
    ck('⑦b PC: 段の左の縁をドラッグすると幅が変わり、この端末に覚え、表の空ける幅もついてくる（1A）', Math.abs(g1.w - g0.w - 120) <= 2 && g1.saved === g1.w && Math.abs(g1.pad - g1.w) <= 2 && g1.tbRight <= g1.left + 1, [g0, g1]);
    const tl = await pg.evaluate(() => [...document.querySelectorAll('#drl-dk-tools .drl-dk-trow > button')].map(b => b.dataset.dk));
    ck('⑦b 動画の下に 速度・リピート・ブックマーク・ループを作る（2B）・反転・字幕（v53.322）', tl.join() === 'spd,rep,bm,loop,mir,sub', tl);
    await pg.click('#drl-dk-tools [data-dk="spd"]'); await wait(100);
    await pg.click('#drl-dk-tools [data-dk="rate"][data-rate="1.5"]'); await wait(150);
    ck('⑦b 速度: 押すと速度の選択が出て、1.5× を選ぶと段の動画が 1.5 倍になる', (await dkYt())?.rate === 1.5 && /1\.5×/.test(await pg.textContent('#drl-dk-tools [data-dk="spd"]')), await dkYt());
    const v0 = await pg.evaluate(() => JSON.stringify(window.videos.find(v => v.id === 'AAAAAAAAAAA')));
    const dr0 = await pg.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('wk_drills') || '{}').items || {}).length);
    await pg.click('#drl-dk-tools [data-dk="rep"]'); await wait(100);
    await pg.evaluate(() => { const p = window.__yt.filter(x => !x.__st.dead).pop(); p.__st.t = 1800; p.__st.playing = false; p.__st.ended = true; }); await wait(600);
    const rp = await dkYt();
    ck('⑦b リピート: オンで最後まで行くと頭から（動画・ループのデータは変わらない）', rp.t < 5 && rp.playing && await pg.evaluate(() => document.querySelector('#drl-dk-tools [data-dk="rep"]').classList.contains('on'))
      && await pg.evaluate(() => JSON.stringify(window.videos.find(v => v.id === 'AAAAAAAAAAA'))) === v0, rp);
    const sv0 = await pg.evaluate(() => window.__saves), stk0 = await pg.evaluate(() => window.__saveStacks.length);
    await pg.evaluate(() => { const p = window.__yt.filter(x => !x.__st.dead).pop(); p.__st.t = 77.4; }); await wait(100);
    await pg.click('#drl-dk-tools [data-dk="bm"]'); await wait(200);
    const bmAfter = await pg.evaluate(() => window.videos.find(v => v.id === 'AAAAAAAAAAA').bookmarks.map(b => b.time));
    ck('⑦b ブックマーク: 今の位置で1件足すだけ（前のブックマークは残る・保存が呼ばれる）', bmAfter.length === JSON.parse(v0).bookmarks.length + 1 && bmAfter.some(t => t >= 77.4 && t <= 79)
      && JSON.parse(v0).bookmarks.every(b => bmAfter.includes(b.time)) && await pg.evaluate(() => window.__saves) > sv0, bmAfter);
    await pg.evaluate(() => { const p = window.__yt.filter(x => !x.__st.dead).pop(); p.__st.t = 300; }); await wait(100);
    await pg.click('#drl-dk-tools [data-dk="loop"]'); await wait(150);
    const armed = await pg.evaluate(() => ({ on: document.querySelector('#drl-dk-tools [data-dk="loop"]').classList.contains('on'), msg: document.querySelector('.drl-dk-tapmsg')?.textContent || '' }));
    await pg.evaluate(() => { const p = window.__yt.filter(x => !x.__st.dead).pop(); p.__st.t = 330; }); await wait(100);
    await pg.click('#drl-dk-tools [data-dk="loop"]'); await wait(250);
    const made = await pg.evaluate(() => Object.values(JSON.parse(localStorage.getItem('wk_drills') || '{}').items || {}).filter(d => !d.del && d.vid === 'AAAAAAAAAAA' && Math.abs(d.a - 298) < 0.6 && Math.abs(d.b - 330) < 0.6));
    ck('⑦b ループを作る: 1回目で始まり・2回目で終わり（始まりは押した2秒前）でループに1件足す・動画には書かない', armed.on && /5:00/.test(armed.msg) && made.length === 1
      && await pg.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('wk_drills') || '{}').items || {}).length) === dr0 + 1
      && await pg.evaluate(() => window.videos.find(v => v.id === 'AAAAAAAAAAA').bookmarks.length) === bmAfter.length, [armed, made]);
    // ── 字幕・反転・スキップ（v53.322・オーナー決定 字幕・反転・スキップの3つ・反転で再生バーが逆になるのはそのままでよい）──
    {
      const vA = await pg.evaluate(() => JSON.stringify(window.videos.find(v => v.id === 'AAAAAAAAAAA')));
      await pg.evaluate(() => { window.__subOrig = window._vpDrillKit.subCues; window._vpDrillKit.subCues = async () => ({ pick: 0, tracks: [
        { label: '日本語', cues: [{ start: 70, end: 90, text: '右手で袖を持つ' }] }, { label: 'English', cues: [{ start: 70, end: 90, text: 'grip the sleeve' }] }] }); });
      await pg.click('#drl-dk-x'); await wait(200);
      await pg.evaluate(() => document.querySelector('#org-row-AAAAAAAAAAA .org-td-fixed-title').click()); await wait(700);
      await pg.evaluate(() => { const p = window.__yt.filter(x => !x.__st.dead).pop(); p.__st.t = 78; }); await wait(400);
      const s0 = await pg.evaluate(() => ({ txt: document.getElementById('drl-dk-sub').textContent, shown: document.getElementById('drl-dk-sub').style.display !== 'none', lbl: document.querySelector('#drl-dk-tools [data-dk="sub"]').textContent }));
      await pg.click('#drl-dk-tools [data-dk="sub"]'); await wait(400);
      const s1 = await pg.evaluate(() => ({ txt: document.getElementById('drl-dk-sub').textContent, lbl: document.querySelector('#drl-dk-tools [data-dk="sub"]').textContent, on: document.querySelector('#drl-dk-tools [data-dk="sub"]').classList.contains('on'), saved: JSON.parse(localStorage.getItem('wk_drlDockView') || '{}').sub }));
      await pg.click('#drl-dk-tools [data-dk="sub"]'); await wait(400);
      const s2 = await pg.evaluate(() => ({ txt: document.getElementById('drl-dk-sub').textContent, lbl: document.querySelector('#drl-dk-tools [data-dk="sub"]').textContent }));
      ck('⑦c 字幕: 最初は出さない・押すと1つ目（動画パネルと同じ所から読む）・もう一度で2つ目・この端末に覚える', s0.txt === '' && /字幕/.test(s0.lbl) && s1.txt === '右手で袖を持つ' && s1.on && s1.saved === true && /日本語/.test(s1.lbl) && s2.txt === 'grip the sleeve' && /English/.test(s2.lbl), [s0, s1, s2]);
      await pg.click('#drl-dk-tools [data-dk="mir"]'); await wait(200);
      const m1 = await pg.evaluate(() => { const pl = document.getElementById('drl-dk-player'), sub = document.getElementById('drl-dk-sub');
        let el = sub, flip = false; while (el) { const t = getComputedStyle(el).transform; if (t && t !== 'none' && new DOMMatrix(t).a < 0) flip = true; el = el.parentElement; }
        return { mir: new DOMMatrix(getComputedStyle(pl).transform).a < 0, subFlip: flip, saved: JSON.parse(localStorage.getItem('wk_drlDockView') || '{}').mir, on: document.querySelector('#drl-dk-tools [data-dk="mir"]').classList.contains('on') }; });
      ck('⑦c 反転: 動画の枠だけ左右を返す・字幕は鏡文字にしない・この端末に覚える', m1.mir && !m1.subFlip && m1.saved === true && m1.on, m1);
      await pg.click('#drl-dk-tools [data-dk="mir"]'); await wait(150);
      ck('⑦c 反転をもう一度押すと元に戻る', await pg.evaluate(() => !document.getElementById('drl-dk-player').classList.contains('drl-mir') && JSON.parse(localStorage.getItem('wk_drlDockView') || '{}').mir === false));
      await pg.click('#drl-dk-tools [data-dk="sub"]'); await wait(300);
      ck('⑦c 字幕: 最後の字幕の次はオフ', await pg.evaluate(() => document.getElementById('drl-dk-sub').textContent === '' && JSON.parse(localStorage.getItem('wk_drlDockView') || '{}').sub === false));
      await pg.evaluate(() => { const p = window.__yt.filter(x => !x.__st.dead).pop(); p.__st.t = 300; }); await wait(100);
      const sk = await pg.evaluate(() => [...document.querySelectorAll('#drl-dk-tools .drl-dk-sk')].map(b => b.textContent));
      await pg.click('#drl-dk-tools .drl-dk-sk[data-rate="-10"]'); await wait(100); const k1 = (await dkYt()).t;
      await pg.click('#drl-dk-tools .drl-dk-sk[data-rate="30"]'); await wait(100); const k2 = (await dkYt()).t;
      ck('⑦c スキップ: 動画パネルと同じ刻み（◀1m〜1m▶）・押すとその秒だけ動く', sk.join(' ') === '◀1m ◀30s ◀10s ◀3s ◀1s 1s▶ 3s▶ 10s▶ 30s▶ 1m▶' && Math.abs(k1 - 290) < 1 && Math.abs(k2 - 320) < 1.5, { sk, k1, k2 });
      ck('⑦c 字幕・反転・スキップは動画のデータに書かない', await pg.evaluate(() => JSON.stringify(window.videos.find(v => v.id === 'AAAAAAAAAAA'))) === vA);
      if (process.env.SHOT) { await pg.click('#drl-dk-tools [data-dk="sub"]'); await pg.click('#drl-dk-tools [data-dk="mir"]'); await pg.evaluate(() => { const p = window.__yt.filter(x => !x.__st.dead).pop(); p.__st.t = 78; }); await wait(400); await pg.screenshot({ path: process.env.SHOT + '/dock-sub-mir.png' }); await pg.click('#drl-dk-tools [data-dk="mir"]'); await pg.click('#drl-dk-tools [data-dk="sub"]'); await pg.click('#drl-dk-tools [data-dk="sub"]'); }
      await pg.evaluate(() => { window._vpDrillKit.subCues = window.__subOrig; localStorage.removeItem('wk_drlDockView'); });
    }
    if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/lib-dock-tools.png' });
    // 狭い画面（下に出る）は上の縁で高さ
    await pg.setViewportSize({ width: 700, height: 900 }); await wait(400);
    const h0 = await pg.evaluate(() => { const el = document.getElementById('drl-dock'), g = el.querySelector('.drl-dk-grip').getBoundingClientRect(); return { side: el.classList.contains('side'), h: el.offsetHeight, gx: g.left + g.width / 2, gy: g.top + g.height / 2 }; });
    await pg.mouse.move(h0.gx, h0.gy); await pg.mouse.down(); await pg.mouse.move(h0.gx, h0.gy - 50, { steps: 4 }); await pg.mouse.move(h0.gx, h0.gy - 100, { steps: 4 }); await pg.mouse.up(); await wait(200);
    const h1 = await pg.evaluate(() => ({ h: document.getElementById('drl-dock').offsetHeight, saved: JSON.parse(localStorage.getItem('wk_drlDock') || '{}').h }));
    ck('⑦b 狭い画面（下に出る）は上の縁をドラッグすると高さが変わり、この端末に覚える', !h0.side && Math.abs(h1.h - h0.h - 100) <= 2 && h1.saved === h1.h, [h0, h1]);
    await pg.setViewportSize({ width: 1300, height: 850 }); await wait(400);
    // この後の検査は「ここまで動画のデータは変わらない」を見るので、足したブックマークを元に戻す（検査の側の後片付け）
    await pg.evaluate(([v0, sv0, stk0]) => { const v = window.videos.find(x => x.id === 'AAAAAAAAAAA'); v.bookmarks = JSON.parse(v0).bookmarks; window.__saves = sv0; window.__saveStacks.length = stk0; }, [v0, sv0, stk0]);
  }
  await pg.evaluate(() => window.renderOrg?.()); await wait(500);
  ck('⑦ 表を描き直しても、再生中の行の印は付いたまま', await pg.evaluate(() => document.querySelector('#orgList tr.drl-dk-on')?.id === 'org-row-AAAAAAAAAAA'));
  await pg.click('#drl-dk-vp'); await wait(1500);
  ck('⑦ ライブラリの段の「動画パネルで開く」でいつもの動画パネルへ', await pg.evaluate(() => window.openVPanelId === 'AAAAAAAAAAA' && !window.wkDrillDockState() && !document.getElementById('libMain').classList.contains('drl-docked')));
  await pg.evaluate(() => window.closeVPanel?.()); await wait(200);
  await pg.evaluate(() => document.querySelector('#org-row-AAAAAAAAAAA .org-td-fixed-title').click()); await wait(500);
  await pg.evaluate(() => window._libView('card')); await wait(600);
  ck('⑦ カード表示に切り替えると段は閉じる・カードは今までどおり', await pg.evaluate(() => !window.wkDrillDockState()));
  vv = await pg.evaluate(() => ({ bms: window.videos[0].bookmarks, saves: window.__saveStacks.filter(x => !/openVPanel|closeVPanel/.test(x)).length }));
  ck('⑦ ライブラリの段は動画のデータを書かない', JSON.stringify(vv.bms) === JSON.stringify(BMS) && vv.saves === 0, vv);
  await pg.evaluate(() => { window.switchTab('drills'); window.wkDrillView('card'); }); await wait(300);
  await pg.setViewportSize({ width: 390, height: 844 });
  // 自分のリストに ★ も入れられる
  await pg.evaluate(([sid, mid]) => window.wkDrillToMenu(sid, mid), [sid, em.id]); await wait(150);
  await pg.evaluate(id => window.wkDrillPick(id), em.id); await wait(200);
  ck('⑦ 自分のリストに ★ の区間も入れられる（menus の ids に bm|… で入る）', (await cards()).map(k => k.id).join() === sid && Object.values((await store()).menus).find(m => m.id === em.id).ids.join() === sid, await cards());
  // ★ はここでは消さない
  await pg.evaluate(sid => { window.wkDrillBulk(true); window.wkDrillSel(sid, true); window.wkDrillDeleteSel(); window.wkDrillBulk(false); }, sid); await wait(150);
  vv = await pg.evaluate(() => ({ bms: window.videos[0].bookmarks, saves: window.__saveStacks.filter(x => !/openVPanel|closeVPanel/.test(x)).length, st: window.__saveStacks }));
  ck('⑦ 一括の「ループを削除」は ★ のブックマークを消さない・ここまで動画のデータは変わらない', JSON.stringify(vv.bms) === JSON.stringify(BMS) && vv.saves === 0 && (await cards()).length === 1, vv);
  // ★ を外したら一覧から消えるだけ（リストの中身は書き換えない）
  await pg.evaluate(() => { delete window.videos[0].bookmarks[1].star; window.renderDrills(); }); await wait(150);
  ck('⑦ ★ を外すと一覧から消える（リストの ids は書き換えない）', (await cards()).length === 0 && Object.values((await store()).menus).find(m => m.id === em.id).ids.join() === sid);
  await pg.evaluate(() => { window.videos[0].bookmarks[1].star = 2; window.wkDrillPick('master'); }); await wait(150);
  ck('⑦ ★ を付け直すと戻る', (await cards()).some(k => k.id === sid));
  // ── 動画パネルの Picks の帯・順に流す（v53.176〜179）──
  await pg.setViewportSize({ width: 1300, height: 850 });
  await pg.evaluate(() => { window.closeVPanel?.(); window.switchTab('drills'); window.wkDrillPick('master'); window.wkDrillKind('all'); window.wkDrillView('card'); }); await wait(300);
  const order = await pg.evaluate(() => [...document.querySelectorAll('#drillsTab .card-list .card')].map(c => c.dataset.id));
  await pg.evaluate(id => window.wkDrillOpen(id), order[0]); await wait(1600);
  let vb = await pg.evaluate(() => { const el = document.getElementById('drl-vpbar'); return el && { in: el.parentElement?.id, first: el.parentElement.firstElementChild === el, nm: el.querySelector('.drl-vb-nm').textContent, n: el.querySelector('.drl-vb-n')?.textContent, st: window.wkDrillNavState() }; });
  const firstName = await pg.evaluate(id => document.querySelector(`#drillsTab .card[data-id="${id}"] .card-title [data-user-text]`)?.textContent, order[0]);
  ck('⑧b Picks から開くと、動画パネルの題名の上にループ／★ の名前と何件目かが出る', vb && vb.in === 'vpanel-title-area' && vb.first && vb.nm === firstName && vb.n === `1/${order.length}` && !vb.st.seq, [vb, firstName]);
  // 帯の名前を押して、再生したまま名前を変える（v53.178）
  const rnId = (await pg.evaluate(() => window.wkDrillNavState())).id, rnStar = rnId.startsWith('bm|');
  if (!rnStar) {
    const t0 = (await yt()).t;
    await pg.click('#drl-vpbar .drl-vb-nm'); await wait(150);
    await pg.fill('#drl-vpbar .drl-vb-inp', '帯で変えた名前'); await wait(700);
    ck('⑧b 名前を打っている間も帯は消えず、再生は止まらない', await pg.evaluate(() => !!document.querySelector('#drl-vpbar .drl-vb-inp')) && (await yt()).t > t0, [t0, await yt()]);
    await pg.press('#drl-vpbar .drl-vb-inp', 'Enter'); await wait(300);
    ck('⑧b Enter でループの名前が変わる（書くのは名前だけ・動画は変えない）', (await store()).items[rnId].title === '帯で変えた名前' && await pg.evaluate(() => document.querySelector('#drl-vpbar .drl-vb-nm')?.textContent === '帯で変えた名前' && window.openVPanelId === 'AAAAAAAAAAA'));
    await pg.click('#drl-vpbar .drl-vb-nm'); await wait(150);
    await pg.fill('#drl-vpbar .drl-vb-inp', 'やめる名前'); await pg.press('#drl-vpbar .drl-vb-inp', 'Escape'); await wait(300);
    ck('⑧b Esc では変えない', (await store()).items[rnId].title === '帯で変えた名前');
  } else ck('⑧b ★ のブックマークの名前は帯では変えない（押せない）', await pg.evaluate(() => !document.querySelector('#drl-vpbar .drl-vb-nm.ed')));
  await pg.click('#drl-vpbar button[title="次の区間"]'); await wait(1200);
  vb = await pg.evaluate(() => ({ st: window.wkDrillNavState(), nm: document.querySelector('#drl-vpbar .drl-vb-nm')?.textContent }));
  ck('⑧b 帯の ⏭ で次の区間へ・名前も替わる', vb.st.id === order[1] && !!vb.nm, vb);
  await pg.evaluate(() => window.closeVPanel?.()); await wait(700);
  ck('⑧b パネルを閉じると帯の状態は消える', await pg.evaluate(() => !window.wkDrillNavState() && !document.getElementById('drl-vpbar')));
  ck('⑧b Picks 専用の「連続再生」ボタンは無い（一覧・カードの ⋯）', await pg.evaluate(() => !document.querySelector('#drillsTab .drl-seq-btn') && !window.wkDrillSeq));
  // 順に流す: ⚙ のリピートを「リスト全体」にする（v53.179・オーナー決定）
  const setRep = want => pg.evaluate(w => { for (let i = 0; i < 4 && window._vpDrillKit.repeat() !== w; i++) window.vpCycleRepeat(); return window._vpDrillKit.repeat(); }, want);
  await setRep('off');
  await pg.evaluate(id => window.wkDrillOpen(id), order[0]); await wait(1800);
  const kind0 = order[0].startsWith('bm|') ? 'star' : 'loop';
  let sq = await pg.evaluate(() => ({ st: window.wkDrillNavState(), loop: window._vpDrillKit.loopState().on, bar: document.getElementById('drl-vpbar')?.textContent || '', vt: document.querySelector('#drl-vpbar .drl-vb-vt')?.textContent || '', ttlShown: !!document.querySelector('#vpanel-title-area [id^="vp-title-text-"]')?.offsetParent }));
  ck('⑧c リピートがオフ: 今までどおり（ループはその区間をくり返す）・帯に「順に再生中」は出ない', sq.st && !sq.st.seq && (kind0 === 'star' || sq.loop) && !/順に再生中/.test(sq.bar), sq);
  ck('⑧c 帯の並び A: 名前の後ろに動画名を薄く・下の題名は隠す', sq.vt === '教則A' && !sq.ttlShown, sq);
  await setRep('list'); await wait(600);
  sq = await pg.evaluate(() => ({ st: window.wkDrillNavState(), loop: window._vpDrillKit.loopState().on, bar: document.getElementById('drl-vpbar')?.textContent || '' }));
  await shot(pg, '9-vpbar');
  ck('⑧c ⚙ のリピートを「リスト全体」にすると、くり返しを止めて順に流す（帯に「順に再生中」）', sq.st.seq && !sq.loop && /順に再生中/.test(sq.bar), sq);
  const rng = () => pg.evaluate(() => { const r = document.querySelector('#drl-vpbar .drl-vb-r').textContent.split('–').map(x => x.split(':').map(Number)).map(r => r.length === 3 ? r[0] * 3600 + r[1] * 60 + r[2] : r[0] * 60 + r[1]); return { a: r[0], b: r[1] }; });
  let r1 = await rng();
  await pg.evaluate(a => window._vpDrillKit.seek(a), r1.a); await wait(900);
  await pg.evaluate(b => { window.__yt.filter(p => !p.__st.dead).forEach(p => { p.__st.t = b - 1.2; }); }, r1.b); await wait(600);
  ck('⑧c 手で終わりの近くへ動かしただけでは次へ行かない', (await pg.evaluate(() => window.wkDrillNavState())).i === 0);
  await wait(2600);
  sq = await pg.evaluate(() => ({ st: window.wkDrillNavState(), n: document.querySelector('#drl-vpbar .drl-vb-n')?.textContent }));
  ck('⑧c 区間の終わりに着くと、次の区間へ進む（帯の件数も替わる）', sq.st && sq.st.seq && sq.st.i === 1 && sq.n === `2/${order.length}`, sq);
  // 回数: ループは ×2 にすると、1回は同じ区間の頭へ戻り、2回目の終わりで次へ（★ は1回で次へ）
  const isLoop1 = !order[1].startsWith('bm|');
  if (isLoop1) {
    await pg.click('#drl-vpbar .drl-vb-rep'); await wait(150);
    ck('⑧d 帯の ×1 を押すと ×2（この端末だけに覚える）', await pg.evaluate(() => /×2/.test(document.querySelector('#drl-vpbar .drl-vb-rep').textContent) && JSON.parse(localStorage.getItem('wk_drillPrefs')).seqRep === 2));
    const r2 = await rng();
    await pg.evaluate(a => window._vpDrillKit.seek(a), r2.a); await wait(900);
    await pg.evaluate(b => { window.__yt.filter(p => !p.__st.dead).forEach(p => { p.__st.t = b - 1.2; }); }, r2.b); await wait(3200);
    sq = await pg.evaluate(() => ({ st: window.wkDrillNavState(), t: window._vpDrillKit.now() }));
    ck('⑧d ×2: 1回目の終わりでは次へ行かず、同じ区間の頭へ戻る', sq.st && sq.st.i === 1 && sq.t < r2.b - 3, [sq, r2]);
    await pg.evaluate(b => { window.__yt.filter(p => !p.__st.dead).forEach(p => { p.__st.t = b - 1.2; }); }, r2.b); await wait(3200);
    ck('⑧d ×2: 2回目の終わりで次の区間へ', (await pg.evaluate(() => window.wkDrillNavState())).i === 2);
    await pg.evaluate(() => { while (JSON.parse(localStorage.getItem('wk_drillPrefs')).seqRep !== 1) window.wkDrillSeqRep(); }); await wait(100);
  } else ck('⑧d ★ の区間には ×回数 を出さない（1回で次へ）', await pg.evaluate(() => !document.querySelector('#drl-vpbar .drl-vb-rep')));
  await setRep('off'); await wait(600);
  ck('⑧c リピートをオフに戻すと、順に流すのをやめる（区間はそのまま・再生位置を動かさない）', await pg.evaluate(() => { const s = window.wkDrillNavState(); return s && !s.seq && !/順に再生中/.test(document.getElementById('drl-vpbar').textContent); }));
  vv = await pg.evaluate(() => ({ bms: window.videos[0].bookmarks, saves: window.__saveStacks.filter(x => !/openVPanel|closeVPanel/.test(x)).length }));
  ck('⑧c 帯・順に流すは動画のデータを書かない', JSON.stringify(vv.bms) === JSON.stringify(BMS) && vv.saves === 0, vv);
  await pg.evaluate(() => window.closeVPanel?.()); await wait(300);
  await pg.setViewportSize({ width: 390, height: 844 });
  ck('ページのエラーなし', errs.length === 0, errs);
  await ctx.close();
}

// ─────────────── 後半: 同期（本物の firebase.js・偽のクラウド・2端末） ───────────────
console.log('── ⑧ 同期 ──');
{
  const CLOUD = {};
  const DRILL_DOC = 'users/u1/data/drills';
  const OTHER = { 'users/u1/data/settings': { customViews: [], updatedAt: 'x' } };
  async function mkCtx(opt = {}) {
    const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, locale: 'ja-JP' });
    await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => r.abort());
    await ctx.exposeFunction('__fsAll', () => JSON.stringify(CLOUD));
    await ctx.exposeFunction('__fsSet', (p, dj, merge) => { const d = JSON.parse(dj); const cur = (merge && CLOUD[p]) || {};
      const deep = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = (merge && v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object') ? deep(a[k], v) : v; return o; };
      CLOUD[p] = deep(cur, d); });
    await ctx.exposeFunction('__fsUpdate', (p, dj) => { if (!CLOUD[p]) return 'not-found'; const d = JSON.parse(dj); const out = JSON.parse(JSON.stringify(CLOUD[p]));
      for (const [k, v] of Object.entries(d)) { const ks = k.split('.'); let o = out; for (const x of ks.slice(0, -1)) { if (!o[x] || typeof o[x] !== 'object') o[x] = {}; o = o[x]; } o[ks[ks.length - 1]] = v; }
      CLOUD[p] = out; return ''; });
    await ctx.exposeFunction('__fsLog', (p, kind, dj) => { (globalThis.__LOG ||= []).push({ p, kind, d: JSON.parse(dj) }); });
    await ctx.addInitScript(([uid, failRead, local]) => {
      if (local) localStorage.setItem('wk_drills', local);
      const all = async () => JSON.parse(await window.__fsAll());
      const doc = p => ({
        get: async () => { if (failRead && /data\/drills$/.test(p)) throw new Error('読めない'); const d = (await all())[p]; return { exists: d !== undefined, data: () => d && JSON.parse(JSON.stringify(d)), metadata: {} }; },
        set: async (d, o) => { await window.__fsLog(p, 'set', JSON.stringify(d)); await window.__fsSet(p, JSON.stringify(d), !!(o && o.merge)); },
        update: async d => { await window.__fsLog(p, 'update', JSON.stringify(d)); const r = await window.__fsUpdate(p, JSON.stringify(d)); if (r === 'not-found') { const e = new Error('No document to update'); e.code = 'not-found'; throw e; } },
        delete: async () => {},
        onSnapshot: cb => { let last, on = true; const tick = async () => { if (!on) return; const d = (await all())[p]; const j = JSON.stringify(d);
          if (j !== last) { last = j; try { cb({ exists: d !== undefined, data: () => d && JSON.parse(j), metadata: { hasPendingWrites: false } }); } catch (e) {} } setTimeout(tick, 300); };
          tick(); return () => { on = false; }; },
        collection: c => col(p + '/' + c),
      });
      const col = p => ({ doc: id => doc(p + '/' + id), get: async () => ({ docs: [], empty: true, forEach() {} }), where: () => col(p), orderBy: () => col(p), limit: () => col(p), onSnapshot: () => () => {} });
      const fsFn = () => ({ settings: () => {}, collection: c => col(c), doc: p => doc(p), enablePersistence: async () => {} });
      fsFn.FieldValue = { arrayUnion: (...a) => ({ __au: a }), arrayRemove: (...a) => ({ __ar: a }), serverTimestamp: () => 0, delete: () => null };
      const user = { uid, email: 'x@example.com', displayName: 'H', getIdToken: async () => 't' };
      const authFn = () => ({ onAuthStateChanged: cb => { setTimeout(() => cb(user), 50); return () => {}; }, currentUser: user, setPersistence: async () => {}, getRedirectResult: async () => ({}), signOut: async () => {} });
      authFn.GoogleAuthProvider = function () { this.addScope = () => {}; this.setCustomParameters = () => {}; };
      authFn.Auth = { Persistence: { LOCAL: 'local' } };
      const sref = p => ({ child: c => sref(p + '/' + c), getDownloadURL: async () => { const e = new Error('nf'); e.code = 'storage/object-not-found'; throw e; }, getMetadata: async () => ({ size: 1, customMetadata: {} }), put: async () => ({}) });
      window.firebase = { initializeApp: () => {}, auth: authFn, firestore: fsFn, storage: () => ({ ref: p => sref(p || '') }), apps: [] };
      localStorage.setItem('wk_lang', 'ja'); localStorage.setItem('wk_ob_done', '1');
    }, [opt.uid || 'u1', !!opt.failRead, opt.local || null]);
    const pg = await ctx.newPage(); pg.on('dialog', d => d.accept().catch(() => {}));
    await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' }); await wait(3500);
    return { ctx, pg };
  }
  const put = (pg, d) => pg.evaluate(d => { const S = window.wkDrills.raw(); S.items[d.id] = d; }, d);   // （使わない）
  Object.assign(CLOUD, JSON.parse(JSON.stringify(OTHER)));
  // 既にクラウドにある1本（ほかの端末で作った）
  CLOUD[DRILL_DOC] = { items: { drOld: { id: 'drOld', vid: 'v9', title: 'クラウドの1本', a: 10, b: 20, at: 1700000000000, created: 1700000000000, log: [], n: 3 } }, menus: {} };
  const A = await mkCtx();
  const B = await mkCtx();
  const list = pg => pg.evaluate(() => window.wkDrills.list().map(d => d.title).sort());
  ck('⑧ 開くとクラウドのループが出る（両方の端末）', JSON.stringify(await list(A.pg)) === '["クラウドの1本"]' && JSON.stringify(await list(B.pg)) === '["クラウドの1本"]', [await list(A.pg), await list(B.pg)]);
  globalThis.__LOG = [];
  // A でドリルを作る（画面の保存と同じ道: wkDrillSave は動画パネルが要るので、同じ put を通す wkDrills.importMerge ではなく、カードを開いて保存する）
  await A.pg.evaluate(() => { window.videos.length = 0; window.videos.push({ id: 'AAAAAAAAAAA', ytId: 'AAAAAAAAAAA', pt: 'youtube', title: '教則A', duration: 1800, bookmarks: [{ time: 60, label: 'フック' }, { time: 120, label: '次' }] }); });
  await A.pg.addScriptTag({ content: '(' + FAKE_YT.toString() + ')()' });
  await A.pg.evaluate(() => window.openVPanel('AAAAAAAAAAA')); await A.pg.waitForFunction(() => window._vpDrillKit.now() != null, null, { timeout: 8000 });
  await A.pg.evaluate(() => window.wkDrillFromBm('AAAAAAAAAAA', 0)); await wait(200);
  await A.pg.evaluate(() => window.wkDrillSave()); await wait(800);
  const writes = (globalThis.__LOG || []).filter(x => x.p === DRILL_DOC);
  const newId = Object.keys(CLOUD[DRILL_DOC].items).find(k => k !== 'drOld');
  ck('⑧ 書くのは作った1本だけ（update で items.{id} の1つ）', writes.length === 1 && writes[0].kind === 'update' && Object.keys(writes[0].d).filter(k => k.startsWith('items.')).join() === 'items.' + newId, writes);
  ck('⑧ クラウドの前からある1本はそのまま', JSON.stringify(CLOUD[DRILL_DOC].items.drOld) === JSON.stringify({ id: 'drOld', vid: 'v9', title: 'クラウドの1本', a: 10, b: 20, at: 1700000000000, created: 1700000000000, log: [], n: 3 }));
  ck('⑧ ほかの文書（設定）には触らない', JSON.stringify(CLOUD['users/u1/data/settings']) === JSON.stringify(OTHER['users/u1/data/settings']) || !(globalThis.__LOG || []).some(x => x.p === 'users/u1/data/settings' && /drill/i.test(JSON.stringify(x.d))));
  var t0 = Date.now(), got = false;
  while (Date.now() - t0 < 5000) { if ((await list(B.pg)).includes('フック')) { got = true; break; } await wait(250); }
  ck('⑧ 開いたままのほかの端末に届く（再読み込みなし）', got, await list(B.pg));
  // 列設定もほかの端末に届く（v52.992）
  await A.pg.evaluate(() => { window.switchTab('drills'); window.wkDrillView('table'); window.wkDrillColMenu(); }); await wait(200);
  globalThis.__LOG = [];
  await A.pg.click('#drl-col-menu-panel [data-cv-id="sp"] input'); await wait(600);
  const cw = (globalThis.__LOG || []).filter(x => x.p === DRILL_DOC);
  ck('⑧ 列設定は conf.cols の1件だけを書く', cw.length === 1 && Object.keys(cw[0].d).filter(k => !['savedBy', 'updatedAt'].includes(k)).join() === 'conf.cols', cw);
  t0 = Date.now(); got = false;
  while (Date.now() - t0 < 5000) { if ((await B.pg.evaluate(() => window.wkDrills.raw().conf?.cols?.hide || [])).includes('sp')) { got = true; break; } await wait(250); }
  ck('⑧ 列設定がほかの端末に届く', got);
  // 前の版で作ったドリル専用の列（v52.997〜998）: 列はやめたが、定義と値は受け取り・同期し続ける（どの端末でも消えない）
  await A.pg.evaluate(() => document.getElementById('drl-col-menu')?.remove());
  await A.pg.evaluate(id => { const d = window.wkDrills.raw().items[id];
    window.wkDrills.importMerge({ items: { [id]: { ...d, cf: { dc_old1: '左から' }, at: Date.now() + 5 } }, conf: { dc_old1: { id: 'dc_old1', type: 'text', label: 'メモ', created: 1, at: Date.now() + 5 } } }); }, newId);
  await wait(600);
  t0 = Date.now(); got = false;
  while (Date.now() - t0 < 5000) { const r = await B.pg.evaluate(id => ({ def: window.wkDrills.raw().conf?.dc_old1?.label, v: window.wkDrills.raw().items?.[id]?.cf?.dc_old1 }), newId); if (r.def === 'メモ' && r.v === '左から') { got = true; break; } await wait(250); }
  ck('⑧ 前の版のループ専用の列の定義と値は、ほかの端末にも届き消えない', got && CLOUD[DRILL_DOC].conf?.dc_old1?.label === 'メモ');
  // B で消す → A に届き、A がその後に何か保存しても復活しない
  await B.pg.evaluate(id => window.wkDrillDelete(id), newId); await wait(600);
  ck('⑧ 消すのは欄を消さず、消した印を書く', CLOUD[DRILL_DOC].items[newId]?.del === true);
  t0 = Date.now(); got = false;
  while (Date.now() - t0 < 5000) { if (!(await list(A.pg)).includes('フック')) { got = true; break; } await wait(250); }
  ck('⑧ 消したことがほかの端末に届く', got, await list(A.pg));
  await A.pg.evaluate(() => window.wkDrillRename && 0);
  await A.pg.reload({ waitUntil: 'domcontentloaded' }); await wait(3500);
  ck('⑧ 開き直しても復活しない', !(await list(A.pg)).includes('フック') && CLOUD[DRILL_DOC].items[newId]?.del === true, await list(A.pg));
  // クラウドを読めない端末は書かない
  const before = JSON.stringify(CLOUD[DRILL_DOC]);
  const C = await mkCtx({ failRead: true, local: JSON.stringify({ uid: 'u1', items: { drLocal: { id: 'drLocal', vid: 'v1', title: '手元だけ', a: 1, b: 5, at: Date.now() } }, menus: {} }) });
  await wait(800);
  ck('⑧ クラウドを読めなかった端末は、クラウドへ書かない', JSON.stringify(CLOUD[DRILL_DOC]) === before);
  await C.ctx.close();
  // この端末にだけあった分（ログアウト中に作った）は、ログイン後に送る
  const D = await mkCtx({ local: JSON.stringify({ uid: null, items: { drOff: { id: 'drOff', vid: 'v1', title: 'ログアウト中に作った', a: 1, b: 5, at: Date.now() } }, menus: {} }) });
  await wait(800);
  ck('⑧ ログアウト中に作った分は、ログイン後にクラウドへ足す（ほかは消さない）', CLOUD[DRILL_DOC].items.drOff?.title === 'ログアウト中に作った' && CLOUD[DRILL_DOC].items.drOld && CLOUD[DRILL_DOC].items[newId]?.del === true);
  await D.ctx.close();
  // ほかのアカウントの控えは送らない
  const E = await mkCtx({ local: JSON.stringify({ uid: 'u2', items: { drU2: { id: 'drU2', vid: 'v1', title: 'ほかのアカウント', a: 1, b: 5, at: Date.now() } }, menus: {} }) });
  await wait(800);
  ck('⑧ ほかのアカウントの控えは、このアカウントのクラウドへ送らない・画面にも出さない', !CLOUD[DRILL_DOC].items.drU2 && !(await list(E.pg)).includes('ほかのアカウント'), await list(E.pg));
  // バックアップ
  const bk = await E.pg.evaluate(async () => (await window._wazaCollectLightData?.())?.drills || null).catch(() => null);
  const hasBk = bk ? !!bk.items?.drOld : await E.pg.evaluate(() => !!window.wkDrills.raw().items.drOld);
  ck('⑧ バックアップに入る（data/drills 相当）', hasBk);
  await E.pg.evaluate(() => window.wkDrills.importMerge({ items: { drBk: { id: 'drBk', vid: 'v1', title: '復元した1本', a: 1, b: 9, at: Date.now() } }, menus: {} })); await wait(500);
  ck('⑧ 復元は足し合わせ（今あるループは消さない）・クラウドへも足す', (await list(E.pg)).includes('復元した1本') && (await list(E.pg)).includes('クラウドの1本') && CLOUD[DRILL_DOC].items.drBk?.title === '復元した1本');
  await A.ctx.close(); await B.ctx.close(); await E.ctx.close();
}

await b.close(); srv.close();
console.log(fail ? `\n❌ ${fail}件 失敗` : '\n✅ ループ: すべて通過');
process.exit(fail ? 1 : 0);
