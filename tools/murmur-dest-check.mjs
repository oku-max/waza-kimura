// つぶやきの行き先（v53.360・オーナー決定 mock-murmur-flow.html）。本物の index.html で、行き先を選ぶ・解決する・戻す・動画パネル・Dashboard を踏む。
// 使い方: node tools/murmur-dest-check.mjs   （SHOT=ディレクトリ で PC とスマホの画面を撮る）
// 本物の index.html で（AI のサーバーは偽物）: ① オーナーだけタブが出る ② 並べ替え・大きさ・隠す・足す（変えた欄だけ送る）
// ③ 自由なパーツ ④ つぶやきのまとめ（頻度4つ・保存・作り直しは増えたときだけ・根拠の番号）⑤ 見た日の記録 ⑥ 新しい方を採る ⑦ スマホ
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 120秒で打ち切り'); process.exit(3); }, 120000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8391;
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const DESC = { AAAAAAAAAAA: '0:00 Intro\n1:30 Grip\n3:05 Sweep\n', BBBBBBBBBBB: 'no chapters here' };
let apiCalls = [];
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  if (p === '/api/yt-videos') {
    const ids = new URL(q.url, 'http://x').searchParams.get('ids') || ''; apiCalls.push(ids);
    if (ids === 'CCCCCCCCCCC') { r.writeHead(500); return r.end('{}'); }
    const items = ids.split(',').filter(id => DESC[id] != null).map(id => ({ id, title: id, channel: '', thumb: '', duration: '', desc: DESC[id] }));
    r.writeHead(200, {'Content-Type':'application/json'}); return r.end(JSON.stringify({ items })); }
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, {'Content-Type': MIME[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, locale: 'ja-JP' });
let googleCalls = 0;
await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => { if (/googleapis\.com\/youtube/.test(r.request().url())) googleCalls++; r.abort(); });
const FB_STUB = `(function(){ if (window.firebase) return;
  const noop=()=>{}; const p=(v)=>Promise.resolve(v);
  const SRT='1\\n00:00:01,000 --> 00:00:04,000\\nこんにちは\\n\\n2\\n00:00:05,000 --> 00:00:09,000\\nグリップの話\\n';
  const doc=(id)=>({ get:()=>p(String(id||'').startsWith('ytsub_') && (window.__subIds||[]).some(x=>String(id).includes(x)) ? {exists:true,data:()=>({tracks:{ja:{srt:SRT}}})} : {exists:false,data:()=>({})}), set:()=>p(), update:()=>p(), delete:()=>p(), collection, onSnapshot:()=>noop });
  function collection(){ return { doc, get:()=>p({empty:true,docs:[],forEach:noop}), where(){return this}, orderBy(){return this}, limit(){return this}, onSnapshot:()=>noop }; }
  const auth=()=>({ onAuthStateChanged:(cb)=>{ setTimeout(()=>cb(null),0); return noop; }, signInWithPopup:()=>p({user:null}), signOut:()=>p(), currentUser:null });
  auth.GoogleAuthProvider=function(){ this.addScope=noop; this.setCustomParameters=noop; };
  const firestore=()=>({ collection, doc, settings:noop, batch:()=>({set:noop,update:noop,delete:noop,commit:()=>p()}), enablePersistence:()=>p(), runTransaction:()=>p() });
  firestore.FieldValue={ arrayUnion:(...a)=>a, arrayRemove:(...a)=>a, serverTimestamp:()=>new Date(), delete:()=>null };
  window.firebase={ initializeApp:()=>({}), apps:[], auth, firestore, storage:()=>({ ref:()=>({ put:()=>p(), getDownloadURL:()=>p('') }) }) };
 })();`;
await ctx.route(/gstatic\.com\/firebasejs/i, r => r.fulfill({ status:200, contentType:'text/javascript', body: FB_STUB }));
await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now())); });
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.dismiss().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 400) : '')); if (!ok) fail++; };
const wait = ms => pg.waitForTimeout(ms);
const LASTMONTH = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() - 1, 10, 12).toISOString(); })();
const days = n => new Date(Date.now() - n * 86400000).toISOString();
await pg.evaluate(({ LASTMONTH }) => {
  window.videos.length = 0;
  const yt = (id, title, x) => ({ id, ytId: id, pt: 'youtube', title, duration: 600, tb: ['トップ'], cat: [], pos: ['ハーフガード'], tags: [], bookmarks: [], addedAt: '2025-01-01T00:00:00Z', ...x });
  window.videos.push(yt('AAAAAAAAAAA', '教則A', { playCount: 9, lastPlayed: Date.now() - 3600e3 }), yt('BBBBBBBBBBB', '教則B', { playCount: 3, lastPlayed: Date.now() - 86400e3 * 2 }),
    yt('CCCCCCCCCCC', '教則C（まだ見ていない）', {}), yt('DDDDDDDDDDD', 'アーカイブ', { archived: true, playCount: 99 }));
  window.__me = { uid: 'u1', email: 'okujournal@gmail.com', getIdToken: async () => 'tok' };
  window._firebaseCurrentUser = () => window.__me;
  window.__push = []; window.__pushAll = []; window._dashPush = (p, v) => { const x = [p.join('.'), JSON.parse(JSON.stringify(v))]; window.__push.push(x); window.__pushAll.push(x); return true; };
  window._dashCloudReady = () => true; window._murmursIsReady = () => true;
  window.__toasts = []; window.toast = m => window.__toasts.push(String(m));
  window.__calls = []; window.__reply = null;
  const orig = window.fetch.bind(window);
  window.fetch = async (u, o) => { if (String(u) !== '/api/ai-summary') return orig(u, o);
    const body = JSON.parse(o.body); window.__calls.push(body);
    const rep = typeof window.__reply === 'function' ? window.__reply(body) : window.__reply;
    return { ok: !rep?.error, status: rep?.error ? 502 : 200, json: async () => rep || { error: 'x' } }; };
  const M = window._murmursGetData(); M.length = 0;
  M.push({ id: 'm1', ts: LASTMONTH, body: 'ハーフの下でアンダーフックを取られて潰される', tags: ['ハーフガード'], kinds: ['k_problem'] },
         { id: 'm2', ts: LASTMONTH, body: 'ショルダードライブでパスできた', tags: [], kinds: ['k_good'] },
         { id: 'm3', ts: LASTMONTH, body: 'やっぱりハーフで潰される', tags: ['ハーフガード'] });
}, { LASTMONTH });
const before = await pg.evaluate(() => JSON.stringify(window.videos));


await pg.setViewportSize({ width: 1300, height: 900 });
await pg.evaluate(() => {
  const A = window.videos.find(v => v.id === 'AAAAAAAAAAA'); A.bookmarks = [{ time: 30, label: '襟を引く' }, { time: 90, label: '頭を入れる' }];
  const M = window._murmursGetData(); M[0].ref = { vid: 'AAAAAAAAAAA', t: 35, title: '教則A' };
  M.push({ id: 'm4', ts: new Date().toISOString(), body: 'タグが壊れた記録', tags: [{ label: 'デラヒーバ', terms: [] }] });
  window.__saves = []; window._firebaseSaveMurmurs = p => window.__saves.push(JSON.parse(JSON.stringify(p)));
  window._murmursLoadFromRemote({ data: M.slice(), tpls: [] });
  window.toastUndo = (m, fn) => { window.__toasts.push(m); window.__undo = fn; };
  window.wkDash.applyRemote({ conf: { freq: 'manual', at: 1 }, sums: { m_1: { id: 'm_1', label: '先月', at: 5, to: 5, from: 1, n: 3, upTo: 5, mode: 'month', problems: [{ text: 'ハーフで潰される（2回）', refs: ['m1'] }], wins: [], changes: [] } },
    cards: { g1: { id: 'g1', title: '覚えたいこと', items: [{ id: 'a', type: 'star', text: 'あ', n: 2 }], at: 5 } } }, 'u1', false);
  window.switchTab('murmurs'); });
await wait(300);
const D = () => pg.evaluate(() => Object.fromEntries(window._murmursGetData().map(m => [m.id, m.dest || null])));
const ids = () => pg.evaluate(() => [...document.querySelectorAll('#mm-list [data-mm-row]')].map(x => x.dataset.mmRow).join());
const tabs = () => pg.evaluate(() => [...document.querySelectorAll('#mm-dtabs button')].map(b => b.textContent.trim()).join('|'));
const row = id => `#mm-list [data-mm-row="${id}"]`;
const opt = t => pg.locator('#mm-modal.open .mm-dopt', { hasText: t }).first().click();
const strip = () => pg.evaluate(() => JSON.stringify(window._murmursGetData().map(({ dest, updatedAt, ...m }) => m)));
const s0 = await strip();
console.log('── ① 未整理 ──');
ck('① 前からのつぶやきは未整理に入る・開いただけでは保存しない', (await tabs()) === '未整理4|追っている課題|すべて' && (await pg.evaluate(() => window.__saves.length)) === 0, await tabs());
ck('① 前の版で壊れたタグは名前で読む', await pg.evaluate(() => window._murmursGetData().find(m => m.id === 'm4').tags.join() === 'デラヒーバ'));
if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/md-pc.png' });
console.log('── ② 課題として追う ──');
await pg.click(`${row('m1')} [data-mm-d="issue"]`); await wait(100);
ck('② 一覧から消えて「追っている課題」と右に出る', !(await ids()).includes('m1') && (await tabs()) === '未整理3|追っている課題 1|すべて' && await pg.evaluate(() => document.querySelector('#mm-side .mm-scard-iss').textContent.includes('潰される')), await tabs());
await pg.evaluate(() => window.__undo()); await wait(50);
ck('② 取り消すと未整理に戻る', (await D()).m1 === null);
await pg.click(`${row('m1')} [data-mm-d="issue"]`); await pg.click('#mm-dtabs [data-mm-tab="issue"]'); await wait(80);
ck('② タブに出る', (await ids()) === 'm1');
await pg.click(`${row('m1')} [data-mm-d="solve"]`); await wait(80);
ck('② 解決した・まだ追う', (await D()).m1.done > 0 && (await tabs()).includes('追っている課題|'), await tabs());
await pg.click(`${row('m1')} [data-mm-d="unsolve"]`); await wait(80);
ck('② まだ追う で戻る', (await D()).m1.k === 'issue' && !(await D()).m1.done);
await pg.evaluate(() => { window.switchTab('dashboard'); window.renderDashboard(); }); await wait(200);
await pg.click('.db-w[data-k="issues"] [data-act="msolve"]'); await wait(100);
ck('② Dashboard の「追っている課題」からも解決できる', (await D()).m1.done > 0 && await pg.evaluate(() => !document.querySelector('.db-w[data-k="issues"] [data-act="msolve"]') && !document.querySelector('.db-w[data-k="todo"]').textContent.includes('アンダーフック')));
console.log('── ③ AI のまとめの課題 ──');
await pg.click('.db-w[data-k="aisum"] [data-act="aitrack"]'); await wait(150);
const ai = await pg.evaluate(() => { const m = window._murmursGetData()[0]; return { body: m.body, k: m.dest?.k, src: m.src, n: window._murmursGetData().length, btn: !!document.querySelector('.db-w[data-k="aisum"] [data-act="aitrack"]') }; });
ck('③ 課題の記録が1件できて追う・二度は作らない', ai.body === 'ハーフで潰される（2回）' && ai.k === 'issue' && ai.src.sum === 'm_1' && ai.n === 5 && !ai.btn, ai);
await pg.evaluate(() => { window.__reply = { summary: '{"lead":"","problems":[],"wins":[],"changes":[]}' }; window.__calls.length = 0; const n = Date.now(); return window.wkDash._make({ id: 'x_1', from: 0, to: n + 1, label: 'x' }, 'manual'); });
ck('③ AI が書いた課題は、次の AI のまとめに渡さない', await pg.evaluate(() => window.__calls[0].items.length === 4 && !window.__calls[0].items.some(x => x.b.includes('（2回）'))));
console.log('── ④ 動画に結びつける ──');
await pg.evaluate(() => { const m = window._murmursGetData().find(x => x.id === 'm1'); window.switchTab('murmurs'); }); await pg.click('#mm-dtabs [data-mm-tab="todo"]'); await wait(100);
await pg.click(`${row('m2')} [data-mm-d="open"]`); await wait(80);
if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/md-pick.png' });
await opt('動画・ブックマークに結びつける'); await wait(300);
await pg.locator('#uni-popup .uni-vc-row[onclick*="AAAAAAAAAAA"]').first().click(); await wait(400);
await opt('1:30 頭を入れる'); await wait(100);
ck('④ 動画とブックマークの時刻が付く', JSON.stringify({ ...(await D()).m2, at: 0 }) === JSON.stringify({ k: 'vid', at: 0, vid: 'AAAAAAAAAAA', t: 90, title: '教則A', label: '頭を入れる' }), (await D()).m2);
await pg.evaluate(() => window.openVPanel('AAAAAAAAAAA')); await wait(900);
ck('④ 動画パネルのブックマークの下に出る', await pg.evaluate(() => { const e = document.getElementById('vp-murs-AAAAAAAAAAA'); return !!e && e.textContent.includes('ショルダードライブ') && e.textContent.includes('1:30'); }));
if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/md-vp.png' });
await pg.evaluate(() => window.closeVPanel()); await wait(300);
console.log('── ⑤ ループにする ──');
await pg.evaluate(() => window.switchTab('murmurs')); await wait(100);
const loops0 = await pg.evaluate(() => window.wkDrills.list().length);
const mkLoop = async () => { await pg.click(`${row('m3')} [data-mm-d="open"]`); await opt('ループにする'); await wait(300); await pg.locator('#uni-popup .uni-vc-row[onclick*="AAAAAAAAAAA"]').first().click(); await wait(400); await opt('0:30 襟を引く'); await pg.waitForSelector('#vp-drill-slot .dr-card', { timeout: 6000 }); };
await mkLoop();
ck('⑤ いつものループを作るカードが、その区間と本文の名前で出る', await pg.evaluate(() => document.getElementById('vp-drill-name').value === 'やっぱりハーフで潰される' && document.getElementById('vp-drill-a').textContent === '0:30' && document.getElementById('vp-drill-b').textContent === '1:30'));
await pg.evaluate(() => window.wkDrillCancel()); await wait(80);
ck('⑤ やめると行き先は付かない・ループも増えない', (await D()).m3 === null && (await pg.evaluate(() => window.wkDrills.list().length)) === loops0);
await pg.evaluate(() => { window.closeVPanel(); window.switchTab('murmurs'); }); await wait(300);
await mkLoop(); await pg.evaluate(() => window.wkDrillSave()); await wait(150);
const d5 = (await D()).m3;
ck('⑤ 保存するとループが1件できて行き先になる', d5?.k === 'loop' && await pg.evaluate(id => window.wkDrills.item(id)?.a === 30, d5?.did), d5);
await pg.evaluate(() => { window.closeVPanel(); window.switchTab('murmurs'); }); await pg.click('#mm-dtabs [data-mm-tab="all"]'); await wait(200);
await pg.click(`${row('m3')} [data-mm-d="undo"]`); await wait(80);
ck('⑤ 元に戻すは行き先だけ・ループは残る', (await D()).m3 === null && (await pg.evaluate(() => window.wkDrills.list().length)) === loops0 + 1);
console.log('── ⑥ 目標・覚えたいこと／済み ──');
await pg.click(`${row('m3')} [data-mm-d="open"]`); await opt('目標・覚えたいことに入れる'); await wait(80); await opt('覚えたいこと'); await wait(100);
ck('⑥ 自由なパーツに1項目足す（前の項目は残る・星の項目）', await pg.evaluate(() => { const c = window.wkDash.raw().cards.g1.items; return c.length === 2 && c[0].text === 'あ' && c[0].n === 2 && c[1].type === 'star' && c[1].text === 'やっぱりハーフで潰される'; }) && (await D()).m3.k === 'goal');
await pg.click(`${row('m4')} [data-mm-d="close"]`); await wait(50);
ck('⑥ 済み', (await D()).m4.k === 'close');
const s1 = await strip();
ck('⑥ 本文・タグ・種類は1文字も変わらない（増えたのは AI の課題の1件だけ）', JSON.stringify(JSON.parse(s1).slice(1)) === s0);
ck('⑥ 保存に行き先が入る', await wait(700).then(() => pg.evaluate(() => window.__saves.at(-1).data.length === 5 && window.__saves.at(-1).data.find(m => m.id === 'm4').dest.k === 'close')));
if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/md-all.png' });
console.log('── ⑦ オーナー以外・シート・スマホ ──');
await pg.evaluate(() => { window.__me = { uid: 'u2', email: 'other@example.com', getIdToken: async () => 't' }; window.renderMurmurs(); }); await wait(80);
await pg.click(`${row('m4')} [data-mm-d="undo"]`); await pg.click(`${row('m4')} [data-mm-d="open"]`); await wait(80);
ck('⑦ オーナー以外には Dashboard への行き先と AI のまとめを出さない', await pg.evaluate(() => document.querySelectorAll('#mm-modal .mm-dopt').length === 4 && !document.querySelector('.mm-scard-ai')));
await pg.evaluate(() => window._murmursCloseModal());
await pg.click('.mm-bar [data-mm-view="sheet"]'); await wait(80);
ck('⑦ シートでも行き先を選べる', await pg.evaluate(() => !!document.querySelector('#mm-list tr[data-mm-row="m4"] [data-mm-d="open"]')));
await pg.click('.mm-bar [data-mm-view="list"]');
await pg.evaluate(() => { window.__me = { uid: 'u1', email: 'okujournal@gmail.com', getIdToken: async () => 'tok' }; window.renderMurmurs(); });
await pg.setViewportSize({ width: 390, height: 844 }); await wait(200);
ck('⑦ 390px で横にはみ出さない', await pg.evaluate(() => document.documentElement.scrollWidth <= 391));
if (process.env.SHOT) { await pg.evaluate(() => scrollTo(0, 0)); await pg.screenshot({ path: process.env.SHOT + '/md-sp.png' }); await pg.click('#mm-dtabs [data-mm-tab="issue"]'); await wait(100); await pg.screenshot({ path: process.env.SHOT + '/md-sp2.png' }); }
ck('JSエラーなし', errs.length === 0, errs);
await b.close(); srv.close();
console.log(fail ? `✗ ${fail}件` : '✓ つぶやきの行き先: 問題なし');
process.exit(fail ? 1 : 0);
