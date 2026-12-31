// ═══ AI ボタン（v53.024・オーナー決定 mock-ai-menu.html）→ v53.118 から ⚙ の引き出しの「AI」（mock-vp-drawer.html） ═══
// v53.199: 「要約」（メモに入れる）は無くした（オーナー決定「AI にはメモには一切触らせない」）。3つ目は「ブックマークの説明」（字幕が無ければ押せない）
// v53.118: AI ボタンは ⚙ の引き出しの AI のかたまり（字幕生成・チャプター・要約）に入った。決まり（②〜⑦）は同じで、引き出しで踏む
// 使い方: node tools/ai-menu-check.mjs
// 動画パネルの「📑 自動チャプター」「✨ 要約」「💬 字幕生成」を、ブックマークの見出しの「AI」1つにまとめた。本物の index.html で:
//   ① AI ボタンがあり、前の3つのボタンは無い
//   ② 字幕生成 → 自動チャプター → 要約 の順・一言の説明。字幕が無い動画では、字幕が無いと進めない要約は押せない（オーナー指示）
//   ③ 字幕がある動画: 字幕生成に「〜の字幕がすでに存在しています。再度作成する場合は上書きされます。」・要約は押せる
//   ④ 字幕の有無を確かめられないときは「無い」と言わない（v52.988 の教訓）・ログインしていなければログインを案内・オーナーでなければ字幕生成の行は無い
//   ⑤ 実行は今までのボタンと同じ（字幕生成は今までの言語のメニューが AI ボタンのそばに出る）。字幕生成は窓が無いので、すぐ帯に出る
//   ⑥ 作成中の帯は1本。2件以上は「AI 2件 作成中」で、押すと1件ずつの一覧。行を押すとその窓に戻る
//   ⑦ 動画のデータを書かない
//   ⑧ 表示の大きさ（body.style.zoom 1.3・0.85）でも、AI のメニューと字幕の言語のメニューが画面の中・ボタンのそばに出る（v53.034）
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 90秒で打ち切り'); process.exit(3); }, 90000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8297;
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
  const doc=(id)=>({ get:()=>p(String(id||'').startsWith('ytsub_') && window.__ytSubs ? {exists:true,data:()=>({tracks:{ja:{srt:SRT}}})} : {exists:false,data:()=>({})}), set:()=>p(), update:()=>p(), delete:()=>p(), collection, onSnapshot:()=>noop });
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
await pg.evaluate(() => {
  window.videos.length = 0;
  window.videos.push({ id:'AAAAAAAAAAA', ytId:'AAAAAAAAAAA', pt:'youtube', title:'教則A', duration: 1200, tb:[], cat:[], pos:[], tags:[], memo:'<div>前のメモ</div>',
    bookmarks:[{time:0,label:'イントロ',note:''},{time:120,label:'姿勢',note:''},{time:300,label:'腕',note:''}] });
  window.__me = { uid:'u1', email:'okujournal@gmail.com', getIdToken: async () => 'tok' };
  window._firebaseCurrentUser = () => window.__me;
  window.debounceSave = () => {};
  window.wkSaveNow = async () => true;
  const orig = window.fetch.bind(window);
  // AI・字幕のサーバーは返さずに止めておく（作成中の帯を見るため）。YouTube のチャプターの下見は通す
  window.fetch = (u, o) => (String(u).startsWith('/api/') && !String(u).startsWith('/api/yt-videos')) ? new Promise(() => {}) : orig(u, o);
  window.__snap = JSON.stringify(window.videos);
});
const ID = 'AAAAAAAAAAA';
const openMenu = async () => { await pg.evaluate(() => window.wkVpDrawerClose?.()); await pg.click('#vp-more-btn'); await pg.waitForSelector('#vp-more-menu .vpd-g-ai .vpd-tile');
  for (let i = 0; i < 40; i++) { if (!await pg.evaluate(() => /確かめています/.test(document.getElementById('vp-more-menu')?.textContent || ''))) break; await pg.waitForTimeout(100); } };
const AIK = { '字幕生成': 'sub', '自動ブックマーク': 'chap', 'ブックマークの説明': 'desc', '解説ノート（Opus）': 'opus' };
const menu = () => pg.evaluate(AIK => { const notes = {};
  document.querySelectorAll('#vp-more-menu .vpd-g-ai .vpd-notes > div').forEach(d => { const k = AIK[d.querySelector('b')?.textContent]; if (k) notes[k] = d.textContent.replace(/^[^:]*:\s*/, ''); });
  return [...document.querySelectorAll('#vp-more-menu .vpd-g-ai .vpd-tile')].map(r => ({ k: r.dataset.k,
    dis: r.classList.contains('off'), btn: r.querySelector('.vpd-st')?.textContent.trim() || '', st: notes[r.dataset.k] || '' })); }, AIK);
const dock = () => pg.evaluate(() => document.getElementById('vp-ai-dock')?.textContent.replace(/\s+/g, ' ') || '');

await pg.evaluate(id => window.openVPanel(id), ID); await pg.waitForSelector('#vp-more-btn'); await pg.waitForTimeout(400);
console.log('── ① 入口 ──');
const b1 = await pg.evaluate(id => ({ ai: !!document.getElementById('vp-ai-' + id),
  old: ['vp-chapgen-', 'vp-sumrange-', 'vp-subgen-'].filter(p => document.getElementById(p + id)) }), ID);
ck('① ブックマークの見出しの「AI」も、前の「📑 自動ブックマーク」「✨ 要約」「💬 字幕生成」も無い（v53.118 から ⚙ の引き出し）', !b1.ai && !b1.old.length, b1);

console.log('── ② 並び・説明・字幕が無いとき ──');
await openMenu();
let m = await menu();
ck('② ⚙ の引き出しの AI に 字幕生成 → 自動ブックマーク → ブックマークの説明 → 解説ノート（Opus） の順（要約・Opus でない解説ノートは無い）', m.map(r => r.k).join() === 'sub,chap,desc,opus', m);
const op0 = m.find(r => r.k === 'opus');
ck('② 字幕が無い: 解説ノート（Opus）は押せず「先に字幕生成が必要です」（v53.265）', op0 && op0.dis && /先に字幕生成が必要です/.test(op0.st), op0);
const sum0 = m.find(r => r.k === 'desc'), chap0 = m.find(r => r.k === 'chap'), sub0 = m.find(r => r.k === 'sub');
ck('② 字幕が無い: ブックマークの説明は押せず「先に字幕生成が必要です」', sum0.dis && /先に字幕生成が必要です/.test(sum0.st), sum0);
ck('② 字幕が無い: 自動ブックマークは押せる・「字幕を作ってからブックマークを検出します」と書く（v53.086）', !chap0.dis && /字幕を作ってからブックマークを検出します/.test(chap0.st), chap0);
ck('② 字幕が無い: 字幕生成は押せる・上書きの注意は出ない', !sub0.dis && !/上書き/.test(sub0.st), sub0);

console.log('── ③ 字幕があるとき ──');
await pg.evaluate(() => { window.__ytSubs = true; });
await openMenu(); m = await menu();
const sub1 = m.find(r => r.k === 'sub'), sum1 = m.find(r => r.k === 'desc'), chap1 = m.find(r => r.k === 'chap');
ck('③ 字幕がある: 字幕生成に「日本語 の字幕がすでに存在しています。再度作成する場合は上書きされます。」', !sub1.dis && /日本語 の字幕がすでに存在しています。再度作成する場合は上書きされます。/.test(sub1.st), sub1);
ck('③ 字幕がある: ブックマークの説明は押せる・「説明が空のブックマークが3件あります」', !sum1.dis && /説明が空のブックマークが3件あります/.test(sum1.st), sum1);
ck('③ 字幕がある: 自動ブックマークに「字幕を作ってから」は出ない', !/字幕を作ってから/.test(chap1.st), chap1);
const op1 = m.find(r => r.k === 'opus');
ck('③ 字幕がある: 解説ノート（Opus）は押せる（v53.265）', op1 && !op1.dis, op1);
// 送る（v53.265）: Drive の認証が無いので、同じ JSON をクリップボードに入れてページを開く。動画のデータは書かない
await pg.evaluate(() => window.wkVpDrawerClose?.());
const op2 = await pg.evaluate(async id => {
  const before = JSON.stringify((window.videos || []).find(v => v.id === id));
  let clip = '', opened = [];
  const ow = window.open; window.open = (u) => { opened.push(u); return { close() {}, location: { set href(x) { opened.push(x); } } }; };
  const cw = navigator.clipboard.writeText; navigator.clipboard.writeText = async t => { clip = t; };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => null;
  let r; try { r = await window.vpOpusNoteSend(id); document.querySelector('#vp-ai-dock [data-go="opus"]')?.click(); } finally { window.open = ow; navigator.clipboard.writeText = cw; window.getDriveTokenIfAvailable = tk; }
  let pack = null; try { pack = JSON.parse(clip); } catch (_) {}
  return { ok: r && r.ok, how: r && r.how, opened, kind: pack && pack.kind, nBm: pack && pack.bookmarks.length, tr: !!(pack && /^\[\d+:\d\d\]/.test(pack.transcript)), lines: pack && pack.transcript, roles: pack && pack.roles,
    same: before === JSON.stringify((window.videos || []).find(v => v.id === id)) };
}, ID);
ck('③ 解説ノート（Opus）へ送る: Drive の認証が無ければ字幕・ブックマークの JSON をクリップボードへ・ページを開く・動画のデータは1文字も変えない（v53.265）',
  op2.ok && op2.how === 'clip' && op2.kind === 'waza-ainote-request' && op2.nBm === 3 && op2.tr && op2.opened.includes('https://claude.ai/artifact/6jSFUC6KuyAA9QF8A4bFUg') && op2.same, op2);
ck('③ 解説ノート（Opus）へ送る: 字幕は1行ごとの時刻つき（まとめた塊にしない）・YouTube は講師の上下を「取れません」と書いて渡す（v53.275）',
  op2.lines === '[0:01] こんにちは\n[0:05] グリップの話' && op2.roles && op2.roles.src === 'none' && /YouTube/.test(op2.roles.why), { lines: op2.lines, roles: op2.roles });
// Drive の認証があるとき: マイドライブ直下の「WAZA_解説ノート依頼.json」1つだけを作り、2回目は同じファイルに上書きする（ほかのファイルには書かない）
const op3 = await pg.evaluate(async id => {
  // 偽のドライブは名前ごとにファイルを持つ（v53.342 から読み込み結果・その一覧も同じフォルダに書くので）。依頼のファイルの id は F1
  const calls = [], files = {}; let dirMade = false, nid = 1;
  const of = window.fetch; window.fetch = async (u, o = {}) => { u = String(u);
    if (/googleapis\.com\/drive\/v3\/files\?q=/.test(u)) { const d = decodeURIComponent(u); calls.push(['list', d]);
      if (/name='WAZA_解説ノート' and mimeType='application\/vnd\.google-apps\.folder' and 'root' in parents/.test(d)) return new Response(JSON.stringify({ files: dirMade ? [{ id: 'D1' }] : [] }), { status: 200 });
      const nm = (d.match(/name='([^']+)'/) || [])[1]; const f = nm && /'D1' in parents/.test(d) ? files[nm] : null;
      return new Response(JSON.stringify({ files: f ? [{ id: f.id }] : [] }), { status: 200 }); }
    if (/googleapis\.com\/drive\/v3\/files\/[^?]+\?alt=media/.test(u)) { const id = decodeURIComponent(u.match(/files\/([^?]+)/)[1]); const f = Object.values(files).find(x => x.id === id);
      return f ? new Response(f.text, { status: 200 }) : new Response('', { status: 404 }); }
    if (/googleapis\.com\/drive\/v3\/files\?fields=id/.test(u) && o.method === 'POST') { calls.push(['mkdir', String(o.body)]); dirMade = true; return new Response(JSON.stringify({ id: 'D1' }), { status: 200 }); }
    if (/upload\/drive\/v3\/files/.test(u)) { const body = o.body instanceof Blob ? await o.body.text() : String(o.body);
      const parts = body.split(/--wkbnd\w+/); const meta = JSON.parse((parts[1] || '').split('\r\n\r\n')[1] || '{}'); const text = (parts[2] || '').split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, '');
      let f; if (o.method === 'PATCH') { const id = decodeURIComponent(u.match(/files\/([^?]+)/)[1]); f = Object.values(files).find(x => x.id === id); f.text = text; }
      else { const id = meta.name === 'WAZA_解説ノート依頼.json' ? 'F1' : 'T' + (nid++); f = files[meta.name] = { id, text }; }
      calls.push([o.method, u.replace(/\?.*$/, ''), /"name":"WAZA_解説ノート依頼\.json"/.test(body), /"parents":\["D1"\]/.test(body), /"kind":"waza-ainote-request"/.test(body), f.id]);
      return new Response(JSON.stringify({ id: f.id, name: 'x' }), { status: 200 }); }
    return of(u, o); };
  const ow = window.open; window.open = () => ({ close() {}, location: {} });
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => 'tok';
  let r1, r2; try { r1 = await window.vpOpusNoteSend(id); r2 = await window.vpOpusNoteSend(id); } finally { window.fetch = of; window.open = ow; window.getDriveTokenIfAvailable = tk; }
  return { h1: r1 && r1.how, h2: r2 && r2.how, calls, names: Object.keys(files) };
}, ID);
// 依頼のファイル（F1）への書き込みだけを見る。ほかに書いてよいのは、読み込み結果とその一覧だけ（v53.342）
const up = op3.calls.filter(c => c[0] !== 'list' && c[0] !== 'mkdir' && (c[2] || c[5] === 'F1'));
ck('③ 解説ノート（Opus）へ送る: 依頼のほかに書くのは「WAZA_解説ノート読み込み_<動画>.json」と「WAZA_解説ノート読み込み一覧.json」だけ（v53.342）',
  op3.names.length === 3 && op3.names.includes('WAZA_解説ノート依頼.json') && op3.names.includes('WAZA_解説ノート読み込み_AAAAAAAAAAA.json') && op3.names.includes('WAZA_解説ノート読み込み一覧.json'), op3.names);
ck('③ 解説ノート（Opus）へ送る: Drive のフォルダ「WAZA_解説ノート」（無ければ1回だけ作る）に「WAZA_解説ノート依頼.json」を1つ作り、2回目は同じファイルに上書き（v53.265・v53.315）',
  op3.h1 === 'drive' && op3.h2 === 'drive' && up.length === 2 && up[0][0] === 'POST' && up[0][2] && up[0][3] && up[0][4] && up[1][0] === 'PATCH' && /files\/F1$/.test(up[1][1]) && up[1][4]
  && op3.calls.filter(c => c[0] === 'mkdir').length === 1 && /"parents":\["root"\]/.test(op3.calls.find(c => c[0] === 'mkdir')[1])
  && op3.calls.filter(c => c[0] === 'list' && /WAZA_解説ノート依頼/.test(c[1])).every(c => /name='WAZA_解説ノート依頼\.json' and '(D1|root)' in parents and trashed=false/.test(c[1])), op3);
// v53.315: 直下に残った WAZA_解説ノート… のファイル（依頼・結果・取込済_）だけをフォルダへ移す。ほかのファイル・名前・中身には触らない
const op3t = await pg.evaluate(async () => {
  const moves = [], other = [];
  const of = window.fetch; window.fetch = async (u, o = {}) => { u = String(u); const d = decodeURIComponent(u);
    if (/drive\/v3\/files\?q=/.test(u) && /'root' in parents and mimeType != /.test(d)) return new Response(JSON.stringify({ files: [
      { id: 'A', name: 'WAZA_解説ノート依頼.json' }, { id: 'B', name: '取込済_WAZA_解説ノート結果_gd-1_x_1.json' }, { id: 'C', name: 'WAZA_解説ノートテーマ結果_1.json' }, { id: 'X', name: '警視庁 予約.pdf' }, { id: 'Y', name: 'メモ WAZA_解説ノート.txt' }] }), { status: 200 });
    if (/drive\/v3\/files\/[A-Z]\?addParents=/.test(u)) { moves.push([u.match(/files\/([A-Z])\?/)[1], /addParents=D1&removeParents=root/.test(u), o.method, o.body]); return new Response('{"id":"x"}', { status: 200 }); }
    other.push([o.method || 'GET', u]); return new Response('{"files":[{"id":"D1"}]}', { status: 200 }); };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => 'tok';
  let n; try { n = await window._opusTidy(true); } finally { window.fetch = of; window.getDriveTokenIfAvailable = tk; }
  return { n, moves, other };
});
ck('③ 片付け（v53.315）: 直下の WAZA_解説ノート…・取込済_WAZA_解説ノート… だけをフォルダへ移す（名前・中身は送らない・ほかのファイルは触らない）',
  op3t.n === 3 && op3t.moves.map(m => m[0]).join() === 'A,B,C' && op3t.moves.every(m => m[1] && m[2] === 'PATCH' && m[3] === '{}') && !op3t.other.some(x => x[0] !== 'GET'), op3t);
// Drive の動画（v53.275）: 映像から講師の上下を取り（サーバーの vrole・Drive の動画の id とトークンを渡す）、依頼ファイルに roles として入れる。字幕は1行ずつ
const op3v = await pg.evaluate(async () => {
  const v = { id: 'gd-VID1', title: 'v', pt: 'gdrive', duration: 60, tb: [], cat: [], pos: [], tags: [], bookmarks: [] }; window.videos.push(v);
  const before = JSON.stringify(v); let pack = null, vr = null;
  const SRT = '1\n00:00:02,000 --> 00:00:04,000\n一つ目\n\n2\n00:00:06,000 --> 00:00:08,000\n二つ目\n';
  const of = window.fetch; window.fetch = async (u, o = {}) => { u = String(u);
    if (/googleapis\.com\/drive\/v3\/files\/VID1\?/.test(u)) return new Response(JSON.stringify({ name: 'v.mp4', parents: ['P1'] }), { status: 200 });
    if (/googleapis\.com\/drive\/v3\/files\?q=.*P1/.test(decodeURIComponent(u))) return new Response(JSON.stringify({ files: [{ id: 'S1', name: 'v.srt' }] }), { status: 200 });
    if (/googleapis\.com\/drive\/v3\/files\?q=/.test(u)) return new Response(JSON.stringify({ files: [] }), { status: 200 });
    if (/\/api\/drive\?fileId=S1/.test(u)) return new Response(new TextEncoder().encode(SRT), { status: 200 });
    if (/\/api\/ai-summary/.test(u)) { vr = JSON.parse(o.body); if (W) { waitTxt = W.document.body.textContent; if (closeIt) W.closed = true; } return new Response(JSON.stringify({ step: 'vrole', json: { instructor: '白', partner: '青', segments: [{ t: '0:00', e: '0:30', position: 'bottom', see: '仰向け' }] }, costUsd: 0.01 }), { status: 200 }); }
    if (/upload\/drive\/v3\/files/.test(u)) { pack = JSON.parse((o.body instanceof Blob ? await o.body.text() : String(o.body)).match(/\{"kind":"waza-ainote-request"[\s\S]*\}(?=\s*\r?\n--)/)[0]); return new Response(JSON.stringify({ id: 'F2' }), { status: 200 }); }
    return of(u, o); };
  // 開いた窓（偽物）: 待つ間に何をしているかが書かれる・終わったらページへ。2回目は待つ間に閉じられた形
  let W, waitTxt = '', closeIt = false; const opened = [];
  const mkW = () => { W = { closed: false, close() { this.closed = true; }, document: { title: '', body: { style: {}, textContent: '' } }, href: '' };
    Object.defineProperty(W, 'location', { value: { set href(x) { W.href = x; } } }); return W; };
  const ow = window.open; window.open = (u) => { if (u === 'about:blank') return mkW(); opened.push(u); return null; };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => 'tok';
  let r, r2, href1 = '', wait1 = '', btn = null, btnTxt = '';
  try {
    r = await window.vpOpusNoteSend('gd-VID1'); href1 = W ? W.href : ''; wait1 = waitTxt;
    closeIt = true; r2 = await window.vpOpusNoteSend('gd-VID1');
    btn = document.querySelector('#vp-ai-dock [data-go="opus"]'); btnTxt = btn ? btn.textContent : ''; btn?.click();
  } finally { window.fetch = of; window.open = ow; window.getDriveTokenIfAvailable = tk; }
  window.videos.splice(window.videos.indexOf(v), 1);
  return { ok: r && r.ok, how: r && r.how, vr: vr && { step: vr.step, src: vr.source, id: vr.gdFileId, tok: vr.accessToken }, lines: pack && pack.transcript, roles: pack && pack.roles, same: before === JSON.stringify(v), err: r && r.error,
    href1, wait1, ok2: r2 && r2.ok, closedHref: W ? W.href : '', btnTxt, opened };
});
ck('③ 解説ノート（Opus）へ送る: Drive の動画は映像から講師の上下を取って roles に入れる（vrole に動画の id とトークン）・字幕は1行ずつ・動画のデータは変えない（v53.275）',
  op3v.ok && op3v.how === 'drive' && op3v.vr && op3v.vr.step === 'vrole' && op3v.vr.src === 'ainote2' && op3v.vr.id === 'VID1' && op3v.vr.tok === 'tok'
  && op3v.lines === '[0:02] 一つ目\n[0:06] 二つ目' && op3v.roles && op3v.roles.src === 'video' && op3v.roles.segments[0].position === 'bottom' && op3v.roles.instructor === '白' && op3v.same, op3v);
ck('③ 解説ノート（Opus）へ送る: PC でも先に空の窓を開かない（v53.302・一括と同じ。準備の後にプログラムが窓を移すと、そこで止まっていた）・左下の帯の「ページを開く」を押すと開く',
  !op3v.href1 && !op3v.wait1 && op3v.ok2 && op3v.btnTxt === 'ページを開く' && op3v.opened.length === 1 && /6jSFUC6KuyAA9QF8A4bFUg/.test(op3v.opened[0]), op3v);
// スマホ（指で触る端末）は先に空の窓を開かない（2026-12-13）。claude.ai の /artifact/* は Claude アプリで開くリンクで、
// Chrome（Android）は指で押したその瞬間の移動しかアプリに渡さない。準備の後にプログラムが窓を移すと、窓が最初の文のまま残っていた。
// 準備ができたら「ページを開く」を出し、押した瞬間に開く
const opTouch = await pg.evaluate(async id => {
  const opened = []; let clip = '';
  const ow = window.open; window.open = (u) => { opened.push(u); return null; };
  const mm = window.matchMedia; window.matchMedia = q => /pointer:\s*coarse/.test(q) ? { matches: true } : mm.call(window, q);
  const cw = navigator.clipboard.writeText; navigator.clipboard.writeText = async t => { clip = t; };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => null;
  let r, before = [], btnTxt = '', seen = null, toastBtn = null;
  try {
    r = await window.vpOpusNoteSend(id); before = opened.slice();
    // 知らせは字幕生成と同じ左下の帯（#vp-ai-dock）の「ページを開く」（2026-12-13）。大きなお知らせ（#toast）にボタンは出さない
    toastBtn = !!document.querySelector('#toast.show .toast-undo-btn');
    const btn = document.querySelector('#vp-ai-dock [data-go="opus"]'); btnTxt = btn ? btn.textContent : '';
    // 動画パネルを開いたまま、ボタンが本当に見えて押せるか（.main-area ごと隠れていた・2026-12-13）
    if (btn) { const r0 = btn.getBoundingClientRect(); const e = document.elementFromPoint(r0.left + r0.width / 2, r0.top + r0.height / 2);
      seen = { vis: getComputedStyle(btn).visibility, hit: !!(e && btn.contains(e)), panel: !!document.querySelector('.main-area.vpanel-main-blur') }; }
    btn?.click();
  } finally { window.open = ow; window.matchMedia = mm; navigator.clipboard.writeText = cw; window.getDriveTokenIfAvailable = tk; }
  return { ok: r && r.ok, before, btnTxt, opened, seen, toastBtn, left: !!document.querySelector('#vp-ai-dock [data-ai-kind="opus"]') };
}, ID);
ck('③ 解説ノート（Opus）へ送る: スマホは先に窓を開かず（about:blank を開かない）、準備ができたら字幕生成と同じ左下の帯に「ページを開く」を出し、押した瞬間にページを開く・大きなお知らせは出さない・押したら帯は消える（2026-12-13）',
  opTouch.ok && opTouch.before.length === 0 && opTouch.toastBtn === false && !opTouch.left && opTouch.btnTxt === 'ページを開く' && opTouch.opened.length === 1 && /6jSFUC6KuyAA9QF8A4bFUg/.test(opTouch.opened[0]), opTouch);
ck('③ 動画パネルを開いたままでも「ページを開く」が見えて押せる（お知らせが .main-area ごと隠れていた・2026-12-13）',
  opTouch.seen && opTouch.seen.panel && opTouch.seen.vis === 'visible' && opTouch.seen.hit, opTouch.seen);
// 解説ノート（Opus）の結果をメモに入れる（v53.266・オーナー「WAZA に自動で入れる」「解説ではなくメモ」「上書きしないように。もとのメモを」）
const op4 = await pg.evaluate(async id => {
  const v = window.videos.find(x => x.id === id);
  const memo0 = v.memo, has0 = Object.prototype.hasOwnProperty.call(v, 'memo'), el0 = document.getElementById('vp-memo-' + id)?.innerHTML;
  const note = { title: '両肩をフレームする', lead: '片方だけだと回られる。', sections: [{ type: 'procedure', name: '両肩のフレーム', why: '回転で抜けられる', steps: [['前腕で片方の肩', '0:36', '0:45']], ng: [['膝に当てる', '1:56', '2:02']] }] };
  const pack = vid => JSON.stringify({ kind: 'waza-ainote-result', v: 1, vid, title: 't', items: [{ a: 36, b: 120, label: '両肩', model: 'claude-opus-5-5', note }] });
  const files = [{ id: 'R1', name: 'WAZA_解説ノート結果_' + id + '_1.json' }, { id: 'R2', name: 'WAZA_解説ノート結果_ほかの動画_2.json' }];
  const calls = [];
  const of = window.fetch; window.fetch = async (u, o = {}) => { u = String(u);
    if (/drive\/v3\/files\?q=/.test(u)) { calls.push('list'); return new Response(JSON.stringify({ files }), { status: 200 }); }
    if (/files\/R1\?alt=media/.test(u)) { calls.push('get R1'); return new Response(pack(id), { status: 200 }); }
    if (/files\/R2\?alt=media/.test(u)) { calls.push('get R2'); return new Response(pack('ほかの動画'), { status: 200 }); }
    if (/files\/R1\?fields/.test(u) && o.method === 'PATCH') { calls.push('rename ' + JSON.parse(o.body).name); return new Response('{}', { status: 200 }); }
    return of(u, o); };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => 'tok';
  const res = {};
  try {
    // A) リッチなメモ
    const orig = '<div>元のメモ <a class="ts-link" contenteditable="false" data-sec="5">▶ 0:05</a></div><div>2行目</div>';
    v.memo = orig; const el = document.getElementById('vp-memo-' + id); if (el) el.innerHTML = orig;
    const r1 = await window.vpOpusNoteImport(id), r2 = await window.vpOpusNoteImport(id);
    res.a = { r1, r2, keep: v.memo.startsWith(orig), n: (v.memo.match(/data-opus="R1"/g) || []).length, other: /data-opus="R2"/.test(v.memo),
      ts: /data-sec="36"/.test(v.memo) && /data-sec="116"/.test(v.memo), txt: /両肩をフレームする/.test(v.memo) && /前腕で片方の肩/.test(v.memo), el: !!el && el.innerHTML.includes('data-opus="R1"') };
    // B) プレーンテキストのメモ（表示と同じ HTML に直してから足す・元の文と時刻のリンクは残る）
    v.memo = '元のメモ\n[0:30] 2行目';
    const r3 = await window.vpOpusNoteImport(id);
    res.b = { r3, keep: /^元のメモ<br>/.test(v.memo) && /data-sec="30"/.test(v.memo) && /2行目/.test(v.memo), n: (v.memo.match(/data-opus="R1"/g) || []).length };
    res.a.loop = /class="ts-link ts-loop"[^>]*data-sec="36" data-end="45"/.test(v.memo) && /data-sec="116" data-end="122"/.test(v.memo)
      && /class="memo-sum-t" data-opus="R1"/.test(v.memo) && /class="memo-sum-ch"/.test(v.memo) && /class="memo-sum-lb">なぜ/.test(v.memo);
    // 区間の札を押すとその区間をくり返す・もう一度押しても切れない（v53.357）
    { const K = window._vpDrillKit; K.loopStop?.(); const a = el && el.querySelector('a.ts-loop[data-sec="36"]');
      a?.click(); const s1 = K.loopState(); a?.click(); const s2 = K.loopState(); res.a.click = { s1, s2, ok: !!a && s1.on && s1.a === 36 && s1.b === 45 && s2.on && s2.a === 36 && s2.b === 45 }; K.loopStop?.(); }
    // 長い段落は1〜2文ずつに分ける・文の中の「1:17〜1:28」もくり返しの札
    { const h = window._vpOpusKit.html({ a: 0, b: 60, note: { title: 'T', sections: [{ name: 'N', why: '一文目です。二文目です（0:40〜0:52）。三文目です。四文目です。' }] } }, 'Z');
      const d = document.createElement('div'); d.innerHTML = h; const tx = [...d.querySelectorAll('.memo-sum-tx')].map(x => x.textContent);
      res.a.para = { tx, ok: tx.length === 2 && /0:40–0:52/.test(tx[0]) && !!d.querySelector('a.ts-loop[data-sec="40"][data-end="52"]') }; }
    // 元の見本と同じ形（v53.271）: 場面の区間 clips・失敗は1つ（["文",a,b]）・表・ノート全体の間違えやすい点／理解チェック／共通点
    { const h = window._vpOpusKit.html({ a: 0, b: 600, note: { title: 'T', lead: 'L。', table: { cols: ['相手', '閉め方'], rows: [['上を回る', '膝を肩へ']] },
        sections: [{ type: 'theory', name: '主張', shot: '1:00', why: 'なぜ。', check: [{ q: '問い', a: '答え' }], clips: [['1:00', '1:20', '膝を開く'], ['2:00', '2:10', '実戦']], ng: ['失敗の文', '1:30', '1:40'] }],
        pitfalls: ['間違い1', '間違い2'], check: [{ q: '問い', a: '答え' }], common: ['共通1'] } }, 'N71');
      const d = document.createElement('div'); d.innerHTML = h; const T = d.textContent;
      const heads = [...d.querySelectorAll('.memo-sum-ch')].map(x => x.textContent);
      res.a.v71 = { heads, ok: !!d.querySelector('a.ts-loop[data-sec="60"][data-end="80"]') && /膝を開く/.test(T) && !!d.querySelector('a.ts-loop[data-sec="120"][data-end="130"]')
        && !!d.querySelector('a.ts-loop[data-sec="90"][data-end="100"]') && /✕ 失敗の文/.test(T) && [...d.querySelectorAll('table.memo-tbl th')].map(x => x.textContent).join('|') === '相手|閉め方' && [...d.querySelectorAll('table.memo-tbl td')].map(x => x.textContent).join('|') === '上を回る|膝を肩へ' && !/｜/.test(T)
        && heads.includes('講師が挙げた失敗') && /✕ 間違い2/.test(T) && heads.includes('理解チェック') && /Q\. 問い/.test(T) && heads.includes('全体を通しての共通点') && /・共通1/.test(T) }; }
    // 参考の解説ノートと同じ形（v53.274）: 立ち位置・実演の回・本文の段落・AI の補足の印・パートの表・場面の区間2つ以上・講師が挙げた失敗・字幕の読み替え
    { const h = window._vpOpusKit.html({ a: 0, b: 232, note: { title: 'T', lead: '**抜かずに**返す。', who: '講師が下', runs: [['0:01', '1:21', '1回目：全体の流れ']],
        sections: [{ name: '肩を寄せる', shot: '0:52', body: '肩を寄せる。{{寄せると届く。}}\n右手で袖口。', table: { cols: ['手', '右手'], rows: [['膝の上', '袖口']] },
          clips: [['1:37', '1:41', '肩を寄せる'], ['0:26', '0:54', '袖口']], ng: [['全部抜く', '2:09', '2:21']] }],
        pitfalls: [['掴んだまま返す', '2:44', '2:57']], check: [['なぜ抜かない？', '抜きにくいから']],
        unclear: [['2:10', '十四歩左足', '重要なのは左足']] } }, 'N74');
      const d = document.createElement('div'); d.innerHTML = h; const T = d.textContent;
      const heads = [...d.querySelectorAll('.memo-sum-ch')].map(x => x.textContent);
      const tx = [...d.querySelectorAll('.memo-sum-tx')].map(x => x.textContent);
      res.a.v74 = { heads, tx, ok: !!d.querySelector('b') && /講師が下/.test(T) && !!d.querySelector('a.ts-loop[data-sec="1"][data-end="81"]') && /1回目：全体の流れ/.test(T)
        && [...d.querySelectorAll('span.memo-add')].some(x => x.textContent === '寄せると届く。') && tx.includes('右手で袖口。') && [...d.querySelectorAll('table.memo-tbl td')].map(x => x.textContent).join('|') === '膝の上|袖口'
        && !!d.querySelector('a.ts-loop[data-sec="97"][data-end="101"]') && !!d.querySelector('a.ts-loop[data-sec="26"][data-end="54"]') && [...d.querySelectorAll('.memo-clip')].filter(x => x.querySelectorAll('a.ts-loop').length === 1).length === 3 && /✕ 全部抜く/.test(T)
        && heads.includes('字幕で聞き取れていなかった所') && /「十四歩左足」→ 重要なのは左足/.test(T) && /点線の下線/.test(T) && !/\{\{|\*\*/.test(T)
        && heads.includes('講師が挙げた失敗') && !!d.querySelector('a.ts-loop[data-sec="164"][data-end="177"]') && /✕ 掴んだまま返す/.test(T) && heads.includes('理解チェック') && /Q\. なぜ抜かない？A\. 抜きにくいから/.test(T) }; }
    // 前の形の表（「A ｜ B」の行）と1行に並んだ場面の区間を、文字を変えずに今の形に直す（2026-12-12）
    { const L = (a, b) => `<a class="ts-link ts-loop" contenteditable="false" data-sec="${a}" data-end="${b}">↻ x</a>`;
      const old = `<div>自分のメモ A ｜ B</div><div class="memo-sum-t" data-opus="F9">📘 題</div><div class="memo-sum-tx"><b>手 ｜ 右手</b></div><div class="memo-sum-tx">膝の上 ｜ 袖口</div><div class="memo-sum-tx">襟 ｜ 肘</div>`
        + `<div class="memo-sum-tx">${L(1, 5)}&nbsp;一つ目&nbsp;&nbsp;${L(6, 9)}&nbsp;二つ目</div><div class="memo-sum-tx">段落 ${L(3, 4)} と ${L(7, 8)} の話。</div>`;
      const d = document.createElement('div'); d.innerHTML = old; const T0 = d.textContent.replace(/[\s\u00a0｜]/g, '');
      const ch = window._vpOpusKit.upgrade(d); const ch2 = window._vpOpusKit.upgrade(d);
      const cl = [...d.querySelectorAll('.memo-clip')].map(x => x.textContent.trim());
      res.a.upg = { ch, ch2, cl, html: d.innerHTML.slice(0, 600), ok: ch && !ch2
        && [...d.querySelectorAll('table.memo-tbl th')].map(x => x.textContent).join('|') === '手|右手'
        && [...d.querySelectorAll('table.memo-tbl td')].map(x => x.textContent).join('|') === '膝の上|袖口|襟|肘'
        && cl.length === 2 && cl[0] === '↻ x\u00a0一つ目' && cl[1] === '↻ x\u00a0二つ目'
        && d.firstElementChild.textContent === '自分のメモ A ｜ B' && !d.firstElementChild.querySelector('table')
        && [...d.children].some(x => /^段落 ↻ x と ↻ x の話。$/.test(x.textContent) && !x.classList.contains('memo-clip'))
        && d.textContent.replace(/[\s\u00a0｜]/g, '') === T0 }; }
    // D) v53.266 の形で入っている解説（作ったときのまま）は新しい形に置き換える。前のメモはそのまま
    { const item = { a: 36, b: 120, label: '両肩', note };
      const v1 = window._vpOpusKit.htmlV1(item, 'R1');
      v.memo = orig + v1; if (el) el.innerHTML = v.memo;
      const r5 = await window.vpOpusNoteImport(id);
      res.d = { r5, keep: v.memo.startsWith(orig), gone: !/memo-opus-h/.test(v.memo), now: (v.memo.match(/class="memo-sum-t" data-opus="R1"/g) || []).length === 1 && /ts-loop/.test(v.memo),
        el: !!el && !el.querySelector('.memo-opus-h') && !!el.querySelector('.memo-sum-t') };
      // E) 手で直してあれば置き換えない（メモは1文字も変えない）
      const v1e = v1.replace('片方だけだと回られる。', '片方だけだと回られる。自分で書き足した');
      v.memo = orig + v1e; if (el) el.innerHTML = v.memo;
      const r6 = await window.vpOpusNoteImport(id);
      res.e = { r6, same: v.memo === orig + v1e }; }
    // F) Drive の動画は、各パートの写真を選んで（v53.228 の決まり）スナップショットに保存し、見出しのすぐ下に入れる
    { const pt0 = v.pt, nk = window._vpNoteKit.gdVideo, pk = window._wkAiNoteKit.pickShot, sa = window.snapAddBlob, shots = [], snaps = [];
      v.pt = 'gdrive'; v.memo = orig; if (el) el.innerHTML = orig;
      window._vpNoteKit.gdVideo = async () => ({ duration: 300, pause() {}, removeAttribute() {}, load() {}, remove() {} });
      window._wkAiNoteKit.pickShot = async (vel, t0, dur, s) => { shots.push([t0, s.name, s.steps.length]); const c = document.createElement('canvas'); c.width = 96; c.height = 54; c.getContext('2d').fillRect(0, 0, 96, 54); return { t: t0 + 2, by: 'ai', canvas: c }; };
      window.snapAddBlob = async (vid, blob, t) => { snaps.push([vid, t, blob?.type]); return 'S' + snaps.length; };
      const note2 = Object.assign({}, note, { sections: [Object.assign({}, note.sections[0], { shot: '0:40' })] });
      const pack2 = JSON.stringify({ kind: 'waza-ainote-result', v: 1, vid: id, title: 't', items: [{ a: 36, b: 120, label: '両肩', note: note2 }] });
      const f0 = window.fetch; window.fetch = async (u, o = {}) => { u = String(u);
        if (/drive\/v3\/files\?q=/.test(u)) return new Response(JSON.stringify({ files: [{ id: 'R9', name: 'WAZA_解説ノート結果_' + id + '_9.json' }] }), { status: 200 });
        if (/files\/R9\?alt=media/.test(u)) return new Response(pack2, { status: 200 });
        if (/files\/R9\?fields/.test(u)) return new Response('{}', { status: 200 });
        return f0(u, o); };
      try { const r7 = await window.vpOpusNoteImport(id); const textFirst = /class="memo-sum-ch"/.test(v.memo) && !/snap-ref/.test(v.memo);
        const sh = await r7.shots; const sh2 = await window._vpOpusKit.shots(id, 'tok'); const d = document.createElement('div'); d.innerHTML = v.memo;
        const ch = d.querySelector('.memo-sum-ch'), nx = ch && ch.nextElementSibling, img = nx && nx.querySelector('img.snap-ref');
        res.f = { r7, sh, sh2, textFirst, shots, snaps, ok: textFirst && sh?.n === 1 && sh2?.n === 0 && ch?.dataset.opusPh === '1' && r7.added === 1 && shots.length === 1 && shots[0][0] === 40 && snaps.length === 1 && snaps[0][1] === 42 && snaps[0][2] === 'image/jpeg'
          && !!img && img.dataset.snapId === 'S1' && img.dataset.sec === '42' && /^data:image\/jpeg/.test(img.getAttribute('src')) && v.memo.startsWith(orig) };
        // H) v53.267 で入った見出し（data-opus-s が無い）にも写真を入れる
        { const h67 = window._vpOpusKit.html({ a: 0, b: 60, note: { title: 'H', sections: [{ name: 'N1', shot: '0:10', why: 'x。' }, { name: 'N2', shot: '0:20', why: 'y。' }] } }, 'RH').replace(/ data-opus-s="[^"]*"/g, '');
          v.memo = orig + h67; if (el) el.innerHTML = v.memo; shots.length = 0; snaps.length = 0;
          const hh = await window._vpOpusKit.shots(id, 'tok'); const d2 = document.createElement('div'); d2.innerHTML = v.memo;
          const chs = [...d2.querySelectorAll('.memo-sum-ch')]; const ok2 = chs.every(c => c.dataset.opusPh === '1' && c.nextElementSibling?.querySelector('img.snap-ref'));
          res.h = { hh, shots: shots.slice(), ok: hh.n === 2 && chs.length === 2 && ok2 && v.memo.startsWith(orig) }; }
        // G) 動画を読めないときは黙らずに知らせ、見出しに印を付けない（次に開いたときもう一度試す）
        { const memoG = window._vpOpusKit.html({ a: 0, b: 60, note: { title: 'G', sections: [{ name: 'NG', shot: '0:10', why: 'x。' }] } }, 'RG');
          v.memo = orig + memoG; if (el) el.innerHTML = v.memo; const toasts = []; const tw = window.toast; window.toast = (m) => toasts.push(String(m));
          window._vpNoteKit.gdVideo = async () => null;
          const g = await window._vpOpusKit.shots(id, 'tok'); window.toast = tw;
          const dk = window.wkAiJobs?.get('opusph'); toasts.push(dk ? dk.head + ' ' + dk.label : ''); window.wkAiJobs?.clear('opusph');
          res.g = { g, toasts, ok: g.error === 'video' && toasts.some(m => /動画を読み込めなかった/.test(m)) && !/data-opus-ph/.test(v.memo) }; }
      } finally { window.fetch = f0; v.pt = pt0; window._vpNoteKit.gdVideo = nk; window._wkAiNoteKit.pickShot = pk; window.snapAddBlob = sa; } }
    // C) メモに入力中は入れない
    v.memo = 'X'; if (el) { el.innerHTML = 'X'; window.vpMemoEdit(id, true); el.focus(); }
    const r4 = await window.vpOpusNoteImport(id);
    res.c = { r4, memo: v.memo };
    el && el.blur();
  } finally { window.fetch = of; window.getDriveTokenIfAvailable = tk;
    if (has0) v.memo = memo0; else delete v.memo;   // ⑦（動画のデータを書かない）の比べのため、試しで変えたメモを元に戻す
    const el1 = document.getElementById('vp-memo-' + id); if (el1 && el0 != null) el1.innerHTML = el0; }
  res.calls = calls; return res;
}, ID);
ck('③ 解説ノート（Opus）の結果: 元のメモの最後に足す（元のメモは1文字も変えない）・時刻はリンク・ほかの動画の分は入れない・同じファイルは二度入れない・取り込んだら名前の頭に「取込済_」（v53.266）',
  op4.a.r1.added === 1 && op4.a.r2.added === 0 && op4.a.keep && op4.a.n === 1 && !op4.a.other && op4.a.ts && op4.a.txt && op4.a.el && op4.calls.includes('rename 取込済_WAZA_解説ノート結果_' + ID + '_1.json'), op4);
ck('③ 解説ノート（Opus）の結果: 前の要約と同じ部品（題・番号の見出し・小見出し）で入り、区間のある行は「↻ はじめ–おわり」のくり返しの札（v53.267）', op4.a.loop, op4.a);
ck('③ 解説ノート（Opus）の結果: くり返しの札を押すとその区間をくり返し、もう一度押しても切れない（v53.267・v53.357）', op4.a.click?.ok, op4.a.click);
ck('③ 解説ノート（Opus）の結果: 長い段落は1〜2文ずつに分け、文の中の区間もくり返しの札（v53.267）', op4.a.para?.ok, op4.a.para);
ck('③ 解説ノート（Opus）の結果: 元の見本と同じ形（場面の区間・失敗は1つ・表・全体の共通点）をメモに入れる（v53.271。失敗の一覧・理解チェックは v53.272 で外し v53.275 で戻した）', op4.a.v71?.ok, op4.a.v71);
ck('③ 解説ノート（Opus）: 前の形の表（「A ｜ B」）と1行に並んだ場面の区間を、文字を変えずに表・1行ずつに直す・解説の外と段落は触らない・2回目は何もしない（2026-12-12）', op4.a.upg?.ok, op4.a.upg);
ck('③ 解説ノート（Opus）の結果: 参考の解説ノートと同じ形（立ち位置・実演の回・段落・AI の補足の印・パートの表・場面の区間・失敗・字幕の読み替え）でメモに入る（v53.274）', op4.a.v74?.ok, op4.a.v74);
ck('③ 解説ノート（Opus）の結果: v53.266 の形で入った解説は、作ったときのままなら新しい形に置き換える（前のメモは変えない）（v53.267）', op4.d.r5.redone === 1 && op4.d.keep && op4.d.gone && op4.d.now && op4.d.el, op4.d);
ck('③ 解説ノート（Opus）の結果: 手で直してある前の形の解説は置き換えない（メモは1文字も変えない）（v53.267）', op4.e.r6.kept === 1 && op4.e.r6.redone === 0 && op4.e.same, op4.e);
ck('③ 解説ノート（Opus）の結果: 文字は先にすぐ入り、Drive の動画は後からパートごとに写真を選んでスナップショットに保存し、見出しのすぐ下に入れる・同じ見出しに二度入れない（v53.268）', op4.f.ok, op4.f);
ck('③ 解説ノート（Opus）の写真: v53.267 で入った見出し（印が無い）にも写真を入れる（v53.270）', op4.h?.ok, op4.h);
ck('③ 解説ノート（Opus）の写真: 動画を読めないときは画面に知らせ、見出しに印を付けない（次に開いたときもう一度試す）（v53.269）', op4.g?.ok, op4.g);
ck('③ 解説ノート（Opus）の結果: プレーンテキストのメモも元の文と時刻のリンクを残して最後に足す（v53.266）', op4.b.r3.added === 1 && op4.b.keep && op4.b.n === 1, op4.b);
ck('③ 解説ノート（Opus）の結果: メモに入力中は入れない（v53.266）', op4.c.r4.skipped && op4.c.memo === 'X', op4.c);

console.log('── ④ 確かめられないとき・ログインしていないとき・オーナーでないとき ──');
await pg.evaluate(() => { window.__subsSave = window._vpAiKit.subsOf; window._vpAiKit.subsOf = async () => ({ ok: false, why: 'error' }); });
await openMenu(); m = await menu();
ck('④ 字幕の有無を確かめられない: 「無い」と言わずブックマークの説明は押せる', !m.find(r => r.k === 'desc').dis && !/必要です/.test(m.find(r => r.k === 'desc').st) && /確かめられませんでした/.test(m.find(r => r.k === 'sub').st), m);
await pg.evaluate(() => { window._vpAiKit.subsOf = window.__subsSave; window.__meSave = window.__me; window.__me = null; });
await openMenu(); m = await menu();
ck('④ ログインしていない: どれも押せず「Googleにログインしてください」（字幕が無いとは言わない）', m.every(r => r.dis && /ログイン/.test(r.st) && !/字幕生成が必要/.test(r.st)), m);
await pg.evaluate(() => { window.__me = { uid:'u1', email:'someone@example.com', getIdToken: async () => 'tok' }; });
await openMenu(); m = await menu();
ck('④ オーナーでない: 字幕生成・ブックマークの説明・解説ノート（Opus）の行は無い（AI を使うものはオーナーだけ）', m.map(r => r.k).join() === 'chap', m);
await pg.evaluate(() => { window.__me = window.__meSave; window.__ytSubs = false; });
await pg.evaluate(() => window.wkVpDrawerClose?.());

console.log('── ⑧ 表示の大きさ（body.style.zoom）を変えても、メニューが画面の中・ボタンのそばに出る（v53.034）──');
// オーナーの画面（表示の大きさ 1.3 くらい・幅 901）で字幕の言語のメニューが右下にずれて見切れた。
// ボタンの位置（拡大後の値）をそのまま拡大前の座標に置いていたので、倍率ぶんずれていた
for (const z of ['1.3', '0.85']) {
  await pg.setViewportSize({ width: 901, height: 1000 });
  await pg.evaluate((z) => { document.body.style.zoom = z; }, z); await pg.waitForTimeout(300);
  await openMenu();
  const m8 = await pg.evaluate(() => { const r = document.getElementById('vp-more-menu').getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, vw: innerWidth, vh: innerHeight }; });
  ck(`⑧ zoom ${z}: ⚙ の引き出しが画面の中`, m8.l >= 0 && m8.t >= 0 && m8.r <= m8.vw + 1 && m8.b <= m8.vh + 1, m8);
  await pg.click('#vp-more-menu [data-k="sub"]'); await pg.waitForSelector('#vp-subgen-menu'); await pg.waitForTimeout(150);
  const p8 = await pg.evaluate((id) => { const a = document.getElementById('vp-more-btn').getBoundingClientRect(), r = document.getElementById('vp-subgen-menu').getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, vw: innerWidth, vh: innerHeight, near: Math.min(Math.abs(r.top - a.bottom), Math.abs(a.top - r.bottom)) }; }, ID);
  ck(`⑧ zoom ${z}: 字幕の言語のメニューが画面の中・⚙ のそば`, p8.l >= 0 && p8.t >= 0 && p8.r <= p8.vw + 1 && p8.b <= p8.vh + 1 && p8.near < 20, p8);
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
}
await pg.evaluate(() => { document.body.style.zoom = ''; }); await pg.setViewportSize({ width: 1300, height: 900 }); await pg.waitForTimeout(200);

console.log('── ⑤ 実行は今までのボタンと同じ・帯は1本 ──');
await openMenu();
await pg.click('#vp-more-menu [data-k="sub"]');
await pg.waitForSelector('#vp-subgen-menu');
const pos = await pg.evaluate(id => { const a = document.getElementById('vp-more-btn').getBoundingClientRect(), m = document.getElementById('vp-subgen-menu').getBoundingClientRect();
  return { near: Math.abs(m.top - a.bottom) < 20 || Math.abs(a.top - m.bottom) < 20, langs: document.getElementById('vp-subgen-menu').textContent.replace(/\s+/g, ' ') }; }, ID);
ck('⑤ 字幕生成: 今までと同じ言語のメニュー（日本語／原語のまま）が ⚙ のそばに出る', pos.near && /日本語/.test(pos.langs) && /原語のまま/.test(pos.langs), pos);
await pg.click('#vp-subgen-menu .vp-subgen-item[data-lang="ja"]');
await pg.waitForFunction(() => /字幕を作成中/.test(document.getElementById('vp-ai-dock')?.textContent || ''), null, { timeout: 8000 });
let d = await dock();
ck('⑤ 字幕生成は窓が無いので、すぐ左下の AI の帯に「字幕を作成中・経過・段階・動画名」', /字幕を作成中 · \d:\d\d/.test(d) && /教則A/.test(d) && /確認中|YouTube/.test(d), d);
ck('⑤ ⚙ に作成中の件数', /^1$/.test(await pg.evaluate(() => document.querySelector('#vp-more-btn .vp-gear-ai').textContent.trim())));
await openMenu(); m = await menu();
ck('⑤ 作成中の字幕生成は押せない（経過が出る）', m.find(r => r.k === 'sub').dis && /\d:\d\d/.test(m.find(r => r.k === 'sub').btn), m);
// ブックマークの説明も始める → 帯は「AI 2件 作成中」の1本
await pg.evaluate(() => { window.__ytSubs = true; window._vpAiKit.subsOf = async () => ({ ok: true, labels: ['日本語'] }); });
await openMenu();
await pg.click('#vp-more-menu [data-k="desc"]'); await pg.waitForSelector('#vp-bmdesc-ok');
await pg.click('#vp-bmdesc-ok'); await pg.waitForTimeout(500);
d = await dock();
const n = await pg.evaluate(() => ({ docks: document.querySelectorAll('#vp-ai-dock').length, rows: document.querySelectorAll('#vp-ai-dock [data-ai-kind]').length, old: ['vsr-chip', 'vp-chap-chip'].filter(x => document.getElementById(x)) }));
ck('⑥ 2件になると帯は1本の「AI 2件 作成中」（別々の帯は出さない）', /AI 2件 作成中/.test(d) && n.docks === 1 && n.rows === 0 && !n.old.length, { d, n });
await pg.click('#vp-ai-dock [data-toggle]'); await pg.waitForTimeout(100);
const rows = await pg.evaluate(() => [...document.querySelectorAll('#vp-ai-dock [data-ai-kind]')].map(r => r.dataset.aiKind + ':' + r.textContent.replace(/\s+/g, ' ')));
ck('⑥ 押すと一覧が開き、1件ずつ（字幕生成・ブックマークの説明）が出る', rows.length === 2 && /^sub:.*字幕を作成中/.test(rows[0]) && /^desc:.*説明を作成中/.test(rows[1]), rows);
const gone = await pg.evaluate(() => ({ fn: typeof window.vpSumRangeOpen, ov: !!document.getElementById('vsr-ov'), tile: !!document.querySelector('#vp-more-menu [data-k="sum"]'),
  kit: Object.keys(window._vpSumKit || {}).filter(k => /memo/i.test(k)) }));
ck('⑥ 要約は無い（窓・入口・AI がメモに書き足す口）', gone.fn === 'undefined' && !gone.ov && !gone.tile && !gone.kit.length, gone);
const diff = await pg.evaluate(() => { const a = JSON.parse(window.__snap)[0], b = window.videos[0]; return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])); });
console.log('    変わった欄:', JSON.stringify(diff));
ck('⑦ メニュー・帯を使っても動画のデータ（ブックマーク・メモ・タグ等）を書かない（パネルを開いた記録は別）', diff.every(k => /^(lastPlayed|lastViewed|playCount|views|lastOpened|watched|lastWatched)/.test(k)), diff);
// ⑨ 作成中の知らせは画面の一番上の細い1行で、何にも重ならない（v53.323・オーナー「プロセス示すウィンドウが邪魔」「相変わらず邪魔」・決定 C）。
// ページ（上のバー）と動画パネルはその高さぶん下がる。ライブラリ・動画パネル・⚙ の引き出し・Notes で、帯に重なるボタン・動画が無いか
await pg.evaluate(() => ['sub', 'chap', 'desc', 'note', 'bulk', 'opus', 'opusph'].forEach(k => window.wkAiJobs.clear(k)));
const lineOv = () => pg.evaluate(() => {
  const d = document.getElementById('vp-ai-dock'); if (!d) return { none: true };
  const r = d.getBoundingClientRect();
  const hit = [...document.querySelectorAll('button,a[href],a[onclick],input,select,textarea,[role="button"],[onclick],video,iframe')].filter(e => !d.contains(e) && e.getClientRects().length).filter(e => {
    const q = e.getBoundingClientRect(); if (!q.width || !q.height) return false;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden') return false;
    return q.right > r.left && q.left < r.right && q.bottom > r.top + 0.5 && q.top < r.bottom - 0.5;
  }).map(e => (e.id || e.textContent || e.tagName).trim().slice(0, 16));
  return { r: [r.left, r.top, r.right, r.bottom].map(Math.round), hit, h: Math.round(r.height), cls: document.documentElement.className };
});
for (const [w, h] of [[1300, 900], [390, 700]]) {
  await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(200);
  await pg.evaluate(() => window.wkAiJobs.set('opusph', { phase: 'run', head: '解説ノート（Opus）の写真を選んでいます', label: '1/5', start: Date.now() }));
  await pg.waitForTimeout(150);
  const res = {};
  await pg.evaluate(() => { window.closeVPanel?.(); window.switchTab?.('home'); }); await pg.waitForTimeout(250); res.lib = await lineOv();
  await pg.evaluate(id => window.openVPanel(id), ID); await pg.waitForTimeout(500); res.vp = await lineOv();
  await pg.evaluate(() => { document.getElementById('vp-more-menu') || document.getElementById('vp-more-btn')?.click(); }); await pg.waitForTimeout(300); res.drawer = await lineOv();
  await pg.evaluate(() => { document.getElementById('vp-more-btn')?.click(); window.closeVPanel?.(); window.switchTab?.('notes'); }); await pg.waitForTimeout(300); res.notes = await lineOv();
  ck(`⑨ ${w}×${h}: 作成中の知らせは一番上の1行（高さ22px・幅いっぱい）で、ライブラリ・動画パネル・⚙ の引き出し・Notes のどのボタン・動画にも重ならない`,
    Object.values(res).every(x => !x.none && x.h === 22 && x.r[1] === 0 && x.r[0] === 0 && x.r[2] === w && !x.hit.length && /wk-ai-line/.test(x.cls)), res);
  await pg.evaluate(() => { window.wkAiJobs.clear('opusph'); window.switchTab?.('home'); }); await pg.waitForTimeout(100);
  const off = await pg.evaluate(() => ({ dock: !!document.getElementById('vp-ai-dock'), cls: document.documentElement.classList.contains('wk-ai-line'), pad: getComputedStyle(document.body).paddingTop }));
  ck(`⑨ ${w}×${h}: 終わって消えたら、ページは元の位置に戻る`, !off.dock && !off.cls && off.pad === '0px', off);
}
// ⑨c 1行が出ている間も、各タブの画面は上のバーの下の端から始まる（v53.339・オーナーのスマホ「見切れてる上が」。
// ページの上のバーは1行ぶん下がるのに、固定で置いた各タブの画面（top: --topbar-h）は下がらず、上の段がバーの裏に入っていた）
for (const [w, h] of [[1300, 900], [390, 700]]) {
  await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(200);
  for (const on of [true, false]) {
    if (on) await pg.evaluate(() => window.wkAiJobs.set('opusph', { phase: 'run', head: '解説ノート（Opus）の写真を選んでいます', label: '1/5', start: Date.now() }));
    else await pg.evaluate(() => window.wkAiJobs.clear('opusph'));
    const res = {};
    for (const t of ['home', 'notes', 'drills', 'search']) {
      await pg.evaluate(t => { window.closeVPanel?.(); window.switchTab?.(t); }, t); await pg.waitForTimeout(250);
      res[t] = await pg.evaluate(() => {
        const tb = [...document.querySelectorAll('.topbar')].find(e => e.getClientRects().length && getComputedStyle(e).display !== 'none');
        const p = document.querySelector('.tab-panel.active');
        if (!tb || !p) return { none: true };
        return { bar: Math.round(tb.getBoundingClientRect().bottom), top: Math.round(p.getBoundingClientRect().top), id: p.id, pos: getComputedStyle(p).position };
      });
    }
    ck(`⑨c ${w}×${h} 1行${on ? 'あり' : 'なし'}: ライブラリ・Notes・Picks・Search の画面が上のバーの裏に入らない`,
      Object.values(res).every(x => x.none || x.pos !== 'fixed' || x.top >= x.bar - 1), res);
  }
}
await pg.evaluate(() => window.switchTab?.('home'));
await pg.setViewportSize({ width: 1300, height: 900 });
await pg.evaluate(id => window.openVPanel(id), ID); await pg.waitForSelector('#vp-more-btn'); await pg.waitForTimeout(300);
ck('JSエラーなし', errs.length === 0, errs);
console.log(fail ? `\n✗ ${fail}件ずれ` : '\n✓ AI ボタン: 問題なし');
await b.close(); srv.close(); process.exit(fail ? 1 : 0);
