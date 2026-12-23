// ═══ 読み込んだトラックを Drive に残す（v53.342・オーナー「一回読み込んだトラックを違う解説ノートを作るときにまた読み込むのは手間。Google ドライブに保存」・決定 1B 2A）═══
// 使い方: node tools/opus-track-check.mjs
// 本物の index.html と本物の docs/ainote-opus/index.html・docs/ainote-theme/index.html を、Google ドライブと Claude と AI を偽物にして踏む:
//   ① 送ると、フォルダ「WAZA_解説ノート」に「WAZA_解説ノート読み込み_<動画>.json」（字幕1行ずつ・講師の上下・ブックマーク・仕切り・字幕の指紋）と
//      一覧「WAZA_解説ノート読み込み一覧.json」（その動画の行・頼み方の文）を書く。講師の上下は映像から1回だけ調べる
//   ② 字幕が前と同じなら、2回目は講師の上下を調べ直さない（AI を呼ばない）。ブックマークは毎回新しく読む（決定 2A）・同じファイルに上書き
//   ③ 字幕を作り直したら（字幕の文字が変わったら）講師の上下を調べ直す
//   ④ 一覧にあるほかの動画の行は消さない。一覧を読めないときは一覧に書かない（空で上書きしない）
//   ⑤ 動画のデータ・メモは1文字も変えない
//   ⑥ 解説ノート（Opus）のページ: 「保存したトラックから選ぶ」で一覧を出し、選んだトラックを読み込んで、保存した頼み方の文で作る（ドライブには作るまで何も書かない）
//   ⑦ テーマで解説ノート（Opus）のページ: 同じく選んで読み込み、テーマの頼み方の文で作れる状態になる
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 120秒で打ち切り'); process.exit(3); }, 120000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8341;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const OPUS_TPL = fs.readFileSync(path.join(ROOT, 'prompts/ainote-opus.txt'), 'utf8');
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  if (p.startsWith('/api/')) { r.writeHead(500); return r.end('{}'); }
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, locale: 'ja-JP' });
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
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 700) : '')); if (!ok) fail++; };
const errs = [];

const pg = await ctx.newPage();
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.dismiss().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.waitForFunction(() => window.videos && window.vpOpusNoteSend, null, { timeout: 15000 });
const G = 'gd-VID1';
await pg.evaluate(G => {
  window.videos.length = 0;
  window.videos.push({ id: G, pt: 'gdrive', title: 'ラッソー1', ch: '講師', pl: 'ラッソー', duration: 240, tb: [], cat: [], pos: [], tags: [], memo: '<div>自分のメモ</div>',
    bookmarks: [{ time: 0, label: '最初' }, { time: 60, label: '入り' }], bmDividers: [{ time: 0, label: '基本' }] });
  window.__me = { uid: 'u1', email: 'okujournal@gmail.com', getIdToken: async () => 'tok' };
  window._firebaseCurrentUser = () => window.__me;
  window.debounceSave = () => {}; window.wkSaveNow = async () => true;
  window.getDriveTokenIfAvailable = () => 'tok';
  window.open = () => ({ close() {}, location: {} });
  // 偽のドライブ（名前ごとにファイル）・字幕・映像の AI
  const D = window.__D = { files: {}, nid: 1, vrole: 0, srt: '1\n00:00:01,000 --> 00:00:04,000\nこんにちは\n\n2\n00:00:05,000 --> 00:00:09,000\nラッソーを深く入れて\n', idxFail: false, ups: [] };
  const of = window.fetch.bind(window);
  window.fetch = async (u, o = {}) => { u = String(u);
    if (u.startsWith('/prompts/')) return of(u, o);
    if (u.startsWith('/api/ai-summary')) { const body = JSON.parse(o.body || '{}'); if (body.step === 'vrole') { D.vrole++; return new Response(JSON.stringify({ json: { instructor: '左', partner: '右', segments: [{ t: '0:00', e: '1:00', position: 'bottom', see: '' }] }, costUsd: 0.01 }), { status: 200 }); } return new Response('{}', { status: 500 }); }
    if (u.startsWith('/api/drive')) return new Response(new TextEncoder().encode(D.srt), { status: 200 });
    if (/googleapis\.com\/drive\/v3\/files\/VID1\?fields=name,parents/.test(u)) return new Response(JSON.stringify({ name: 'ラッソー1.mp4', parents: ['P'] }), { status: 200 });
    if (/googleapis\.com\/drive\/v3\/files\?q=/.test(u)) { const d = decodeURIComponent(u);
      if (/'P' in parents/.test(d)) return new Response(JSON.stringify({ files: [{ id: 'S1', name: 'ラッソー1.ja.srt' }] }), { status: 200 });
      if (/name='WAZA_解説ノート' and mimeType/.test(d)) return new Response(JSON.stringify({ files: [{ id: 'D1' }] }), { status: 200 });
      const nm = (d.match(/name='([^']+)'/) || [])[1]; const f = nm && /'D1' in parents/.test(d) ? D.files[nm] : null;
      return new Response(JSON.stringify({ files: f ? [{ id: f.id }] : [] }), { status: 200 }); }
    if (/googleapis\.com\/drive\/v3\/files\/[^?]+\?alt=media/.test(u)) { const id = decodeURIComponent(u.match(/files\/([^?]+)/)[1]); const f = Object.values(D.files).find(x => x.id === id);
      if (f && f.name === 'WAZA_解説ノート読み込み一覧.json' && D.idxFail) return new Response('', { status: 503 });
      return f ? new Response(f.text, { status: 200 }) : new Response('', { status: 404 }); }
    if (/upload\/drive\/v3\/files/.test(u)) { const body = o.body instanceof Blob ? await o.body.text() : String(o.body);
      const parts = body.split(/--wkbnd\w+/); const meta = JSON.parse((parts[1] || '').split('\r\n\r\n')[1] || '{}'); const text = (parts[2] || '').split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, '');
      let f; if (o.method === 'PATCH') { const id = decodeURIComponent(u.match(/files\/([^?]+)/)[1]); f = Object.values(D.files).find(x => x.id === id); f.text = text; }
      else { f = D.files[meta.name] = { id: 'F' + (D.nid++), name: meta.name, text }; }
      D.ups.push([o.method, f.name]);
      return new Response(JSON.stringify({ id: f.id, name: f.name }), { status: 200 }); }
    if (/googleapis\.com/.test(u)) return new Response(JSON.stringify({ files: [] }), { status: 200 });
    return of(u, o); };
}, G);
const snap0 = await pg.evaluate(() => JSON.stringify(window.videos));
const sendOne = () => pg.evaluate(async G => { const r = await window.vpOpusNoteSend(G); const D = window.__D; const fs = {}; for (const [k, f] of Object.entries(D.files)) fs[k] = { id: f.id, j: (() => { try { return JSON.parse(f.text); } catch (_) { return null; } })() };
  return { ok: r && r.ok, how: r && r.how, vrole: D.vrole, files: fs, ups: D.ups.slice() }; }, G);
const TN = 'WAZA_解説ノート読み込み_gd-VID1.json', IN = 'WAZA_解説ノート読み込み一覧.json';

const r1 = await sendOne();
const t1 = r1.files[TN] && r1.files[TN].j, i1 = r1.files[IN] && r1.files[IN].j;
ck('① 送ると読み込み結果を保存する（字幕1行ずつ・講師の上下・ブックマーク・仕切り・字幕の指紋・頼み方の文は持たない）・講師の上下は1回だけ調べる',
  r1.ok && r1.vrole === 1 && t1 && t1.kind === 'waza-ainote-track' && t1.vid === G && /\[0:01\] こんにちは/.test(t1.transcript) && t1.roles && t1.roles.src === 'video'
  && t1.bookmarks.length === 2 && t1.dividers.length === 1 && /^[0-9a-f]{64}$/.test(t1.subSig || '') && !('prompt' in t1), { r1: { ok: r1.ok, vrole: r1.vrole }, t1 });
ck('① 一覧にその動画の行（名前・本数・保存日時・ファイル）と解説ノート（Opus）の頼み方の文（ファイルのまま）',
  i1 && i1.kind === 'waza-ainote-tracks' && i1.items[G] && i1.items[G].title === 'ラッソー1' && i1.items[G].fid === r1.files[TN].id && i1.items[G].bms === 2 && i1.items[G].roles === 'video' && i1.prompts.opus === OPUS_TPL, i1);

// ② 字幕は同じ・ブックマークを足した
await pg.evaluate(G => { window.videos[0].bookmarks.push({ time: 120, label: '仕上げ' }); }, G);
const r2 = await sendOne();
const t2 = r2.files[TN].j;
ck('② 字幕が同じなら講師の上下は保存したものを使う（映像を調べ直さない）・ブックマークは新しく読む・同じファイルに上書き',
  r2.ok && r2.vrole === 1 && t2.roles.src === 'video' && t2.bookmarks.length === 3 && r2.files[TN].id === r1.files[TN].id && r2.files[IN].j.items[G].bms === 3
  && r2.ups.slice(r1.ups.length).filter(u => u[1] === TN).every(u => u[0] === 'PATCH'), { vrole: r2.vrole, bms: t2.bookmarks.length, ups: r2.ups });

// ③ 字幕を作り直した
await pg.evaluate(() => { window.__D.srt = '1\n00:00:01,000 --> 00:00:04,000\nこんにちは（作り直し）\n'; window._gdSubLookupClear?.(); });
const r3 = await sendOne();
ck('③ 字幕の文字が変わったら講師の上下を調べ直す', r3.ok && r3.vrole === 2 && /作り直し/.test(r3.files[TN].j.transcript), { vrole: r3.vrole });

// ④ 一覧のほかの動画の行は消さない・一覧を読めなければ書かない
await pg.evaluate(() => { const f = window.__D.files['WAZA_解説ノート読み込み一覧.json']; const j = JSON.parse(f.text); j.items.OTHER = { vid: 'OTHER', fid: 'Fx', title: 'ほかの動画' }; f.text = JSON.stringify(j); });
const r4 = await sendOne();
ck('④ 一覧にあるほかの動画の行は消さない', r4.files[IN].j.items.OTHER && r4.files[IN].j.items.OTHER.title === 'ほかの動画' && r4.files[IN].j.items[G], Object.keys(r4.files[IN].j.items));
await pg.evaluate(() => { window.__D.idxFail = true; });
const before = await pg.evaluate(() => window.__D.files['WAZA_解説ノート読み込み一覧.json'].text);
const r5 = await sendOne();
const after = await pg.evaluate(() => window.__D.files['WAZA_解説ノート読み込み一覧.json'].text);
ck('④ 一覧を読めないときは一覧に書かない（送ること自体はできる）', r5.ok && after === before && !r5.ups.slice(r4.ups.length).some(u => u[1] === IN), r5.ups.slice(r4.ups.length));
await pg.evaluate(() => { window.__D.idxFail = false; });

const snap1 = await pg.evaluate(G => { const v = JSON.parse(JSON.stringify(window.videos)); v[0].bookmarks = v[0].bookmarks.filter(b => b.label !== '仕上げ'); return JSON.stringify(v); }, G);
ck('⑤ 動画のデータ・メモは1文字も変えない（足したブックマークのほか）', snap1 === snap0);

// ── ページ ──
const IDX = await pg.evaluate(() => window.__D.files['WAZA_解説ノート読み込み一覧.json'].text);
const TRK = await pg.evaluate(() => window.__D.files['WAZA_解説ノート読み込み_gd-VID1.json'].text);
const idxObj = JSON.parse(IDX); const TRKID = idxObj.items[G].fid;
// テーマの頼み方の文も入った一覧（テーマで送ったときと同じ形）
const THEME = { theme: fs.readFileSync(path.join(ROOT, 'prompts/ainote-theme.txt'), 'utf8'), pick: fs.readFileSync(path.join(ROOT, 'prompts/ainote-theme-pick.txt'), 'utf8'),
  outline: fs.readFileSync(path.join(ROOT, 'prompts/ainote-theme-outline.txt'), 'utf8'), write: fs.readFileSync(path.join(ROOT, 'prompts/ainote-theme-write.txt'), 'utf8') };
const idxTheme = JSON.stringify(Object.assign({}, idxObj, { prompts: Object.assign({}, idxObj.prompts, THEME), items: { [G]: idxObj.items[G] } }));
const NOTE = JSON.stringify({ title: '題', lead: '説明', sections: [{ name: 'パート', body: '本文', clips: [['0:01', '0:04', '札']] }] });
const runPage = async (url, idxText, act) => {
  const p2 = await ctx.newPage();
  p2.on('pageerror', e => errs.push('page: ' + String(e).split('\n')[0]));
  await p2.addInitScript(({ idxText, trk, trkId, note }) => {
    window.__calls = []; window.__made = []; window.__tools = [];
    const b64 = t => { const u = new TextEncoder().encode(t); let s = ''; u.forEach(c => s += String.fromCharCode(c)); return btoa(s); };
    const dl = t => ({ content: [{ type: 'resource', resource: { uri: 'x', mimeType: 'text/plain', blob: b64(t) } }] });
    const mcp = { callTool: async (srv, tool, args) => { window.__tools.push(tool + ':' + JSON.stringify(args).slice(0, 120));
      if (tool === 'search_files') { const q = String(args.query || '');
        if (/WAZA_解説ノート読み込み一覧\.json/.test(q)) return { payload: { files: [{ id: 'IDX', modifiedTime: new Date().toISOString() }] } };
        return { payload: { files: [] } }; }
      if (tool === 'download_file_content') { if (args.fileId === 'IDX') return dl(idxText); if (args.fileId === trkId) return dl(trk); throw { code: 'not_found' }; }
      if (tool === 'create_file') { window.__made.push(args); return { payload: { id: 'R' + window.__made.length } }; }
      throw { code: 'x' };
    } };
    const sample = async (input, opts) => { window.__calls.push({ input, model: opts.model }); return { text: note, truncated: false, modelApplied: 'claude-opus-5-5' }; };
    window.claude = { use: n => Promise.resolve(n === 'mcp' ? mcp : n === 'sample' ? sample : null) };
  }, { idxText, trk: TRK, trkId: TRKID, note: NOTE });
  await p2.goto(`http://localhost:${PORT}${url}`, { waitUntil: 'domcontentloaded' });
  await p2.waitForTimeout(600);
  const r = await act(p2);
  await p2.close(); return r;
};
const pickSaved = async p2 => {
  await p2.click('#svOpen'); await p2.waitForSelector('#svBox [data-sv]', { timeout: 5000 }).catch(() => {});
  const rows = await p2.$$eval('#svBox .sv-r', xs => xs.map(x => x.textContent));
  const madeBefore = await p2.evaluate(() => window.__made.length);
  await p2.check(`#svBox [data-sv="${G}"]`); await p2.click('#svGo');
  await p2.waitForFunction(() => /保存したトラックから読み込みました/.test(document.getElementById('srcMsg').textContent), null, { timeout: 5000 }).catch(() => {});
  return { rows, madeBefore, srcMsg: await p2.textContent('#srcMsg'), info: await p2.textContent('#srcInfo'), pickShown: await p2.evaluate(() => !document.getElementById('pick').hidden) };
};
const IDX1 = JSON.stringify(Object.assign({}, idxObj, { items: { [G]: idxObj.items[G] } }));
const po = await runPage('/docs/ainote-opus/index.html', IDX1, async p2 => {
  const s = await pickSaved(p2);
  await p2.click('#pickSc [data-mode="all"]').catch(() => {}); await p2.waitForTimeout(100);   // 仕切りがあると最初は仕切り（何も選んでいない）＝WAZA から送ったときと同じ
  const goOk = await p2.evaluate(() => !document.getElementById('go').disabled);
  if (goOk) { await p2.click('#go'); await p2.waitForFunction(() => window.__calls.length > 0 && !document.getElementById('busy').querySelector('.spin'), null, { timeout: 8000 }).catch(() => {}); await p2.waitForTimeout(300); }
  return Object.assign(s, { goOk, calls: await p2.evaluate(() => window.__calls.map(c => c.input)), made: await p2.evaluate(() => window.__made.map(m => m.title)) });
});
const tplHead = OPUS_TPL.split('{{')[0].slice(0, 60);
ck('⑥ 解説ノート（Opus）のページ: 「保存したトラックから選ぶ」で一覧（名前・本数・保存日時）が出る・選ぶまでドライブに書かない',
  po.rows.length === 1 && /ラッソー1/.test(po.rows[0]) && /ブックマーク 3/.test(po.rows[0].replace(/\s+/g, ' ')) && /に保存/.test(po.rows[0]) && po.madeBefore === 0, po.rows);
ck('⑥ 選んで読み込むと、WAZA から送ったときと同じ範囲の画面になり、保存した頼み方の文と保存した字幕で作る',
  /保存したトラックから読み込みました/.test(po.srcMsg) && po.pickShown && po.goOk && po.calls.length === 1 && po.calls[0].startsWith(tplHead) && /作り直し/.test(po.calls[0])
  && po.made.length === 1 && po.made[0].startsWith('WAZA_解説ノート結果_gd-VID1_'), { srcMsg: po.srcMsg, goOk: po.goOk, n: po.calls.length, head: (po.calls[0] || '').slice(0, 80), made: po.made });
ck('⑥ 保存した日時と「最後に WAZA から送ったときのもの」を出す', /最後に WAZA から送ったときのもの/.test(po.info), po.info);
const noTpl = await runPage('/docs/ainote-opus/index.html', JSON.stringify(Object.assign({}, idxObj, { prompts: {} })), async p2 => { await pickSaved(p2); return p2.textContent('#srcMsg'); });
ck('⑥ 頼み方の文がまだ保存されていなければ作らずに理由を出す', /頼み方の文がまだ保存されていません/.test(noTpl), noTpl);
const pt = await runPage('/docs/ainote-theme/index.html', idxTheme, async p2 => {
  const s = await pickSaved(p2);
  await p2.fill('#theme', 'ラッソーの入り方');
  await p2.waitForTimeout(200);
  return Object.assign(s, { goOk: await p2.evaluate(() => !document.getElementById('go').disabled) });
});
ck('⑦ テーマで解説ノート（Opus）のページ: 同じく選んで読み込み、テーマを書くと作れる状態になる・作るまでドライブに書かない',
  pt.rows.length === 1 && /保存したトラックから読み込みました/.test(pt.srcMsg) && pt.pickShown && pt.goOk && pt.madeBefore === 0, pt);
ck('ページのエラーが無い', !errs.length, errs);
await b.close(); srv.close();
console.log(fail ? `✗ ${fail} 件` : '✓ すべて通りました'); process.exit(fail ? 1 : 0);
