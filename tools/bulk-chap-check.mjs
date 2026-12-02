// ═══ 自動ブックマークをまとめて作る（v53.180・オーナー「複数トラックの一括自動ブックマークをやりたい、ひとつひとつやるのがめんどくさい」） ═══
// 使い方: node tools/bulk-chap-check.mjs
// 本物の index.html で、まとめて編集のパネルから実際に押す（AI・Drive・Firestore は偽物）:
//   ① パネルに「📑 自動ブックマークを一括作成（N本）」（YouTube・Drive の本数。X は数えない）
//   ② 最初の画面: 対象の本数・すでに自動ブックマークがある動画は飛ばすと書く・件数（既定20）・字幕が無い動画（既定＝飛ばす）
//   ③ 「飛ばす」で開始: 字幕のある動画にだけ AI を呼ぶ（選んだ件数）・**足すだけ**（手で作ったブックマークは残る）・
//      すでに自動ブックマークがある動画は1文字も変えない・字幕が無い動画は AI を呼ばず「飛ばした」に数える・保存が呼ばれる
//   ④ もう一度開くと、できた動画は対象から外れる（二重にならない）
//   ⑤ 「先に字幕を作ってから」: 字幕が無い動画にだけ、字幕の一括生成と同じ呼び方で字幕を作ってから検出する
//   ⑥ 字幕を作れなかったら失敗として名前つきで出す（黙って飛ばさない）・ブックマークは変えない
//   ⑦ 中止すると、今の1本の後は処理しない
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 90秒で打ち切り'); process.exit(3); }, 90000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8247;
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
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ja-JP' });
let googleCalls = 0;
await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => { if (/googleapis\.com\/youtube/.test(r.request().url())) googleCalls++; r.abort(); });
const FB_STUB = `(function(){ if (window.firebase) return;
  const noop=()=>{}; const p=(v)=>Promise.resolve(v);
  const doc=(id)=>({ get:()=>{ const k=Object.keys(window.__docs||{}).find(k=>String(id).endsWith(k)); const d=k?window.__docs[k]:null; return p({exists:!!d,data:()=>(d||{})}); }, set:()=>p(), update:()=>p(), delete:()=>p(), collection, onSnapshot:()=>noop });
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
pg.on("dialog", d => d.dismiss().catch(()=>{}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: "domcontentloaded", timeout: 20000 });
await pg.waitForFunction(() => Array.isArray(window.videos));

const SRT = (() => { let t = ''; for (let i = 0; i < 60; i++) { const a = i*30, f = s => `00:${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')},000`; t += `${i+1}\n${f(a)} --> ${f(a+29)}\n話${i+1}\n\n`; } return t; })();
await pg.evaluate((SRT) => {
  window.videos.length = 0;
  const base = { tb:[], cat:[], pos:[], tags:[] };
  window.videos.push(
    { ...base, id:'gd-FILE1', pt:'gdrive', title:'Drive教則1', duration:1800, bookmarks:[{ time: 5, label:'手で作った', note:'' }] },
    { ...base, id:'gd-FILE2', pt:'gdrive', title:'Drive教則2', duration:1800, bookmarks:[{ time: 10, label:'前の自動', note:'', auto:'chapter' }] },
    { ...base, id:'AAAAAAAAAAA', ytId:'AAAAAAAAAAA', pt:'youtube', title:'YT字幕なし', duration:1800, bookmarks:[] },
    { ...base, id:'x-1', pt:'x', title:'Xの動画', bookmarks:[] },
    { ...base, id:'BBBBBBBBBBB', pt:'youtube', title:'YT字幕なし2', duration:1800, bookmarks:[] },
  );
  window._firebaseCurrentUser = () => ({ uid:'u1', email:'okujournal@gmail.com', getIdToken: async () => 'tok' });
  window.getDriveTokenIfAvailable = () => 'gdtok';
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  window.__ai = []; window.__docs = {}; window.__subCalls = []; window.__SRT = SRT;
  const of = window.fetch.bind(window);
  window.fetch = (u, o) => {
    u = String(u);
    if (u.startsWith('/api/ai-summary')) { const b = JSON.parse(o.body); window.__ai.push({ src: b.source, count: b.chapOpts && b.chapOpts.count, title: b.title });
      const n = (b.chapOpts && b.chapOpts.count) || 20;
      const items = Array.from({length: n}, (_, i) => ({ title: 'ブックマーク' + (i+1), start: `${Math.floor(i*90/60)}:${String(i*90%60).padStart(2,'0')}` }));
      return new Promise(res => setTimeout(() => res(new Response(JSON.stringify({ summary: JSON.stringify({ items }), costUsd: 0.01 }), { status: 200 })), window.__slow || 0)); }
    if (u.includes('googleapis.com/drive')) {
      const n = /FILE2/.test(u) ? 2 : 1;
      const body = /files\?q=/.test(u) ? { files: [{ id: 'SUB1', name: 'Drive教則1.srt' }, { id: 'FILE1', name: 'Drive教則1.mp4' }] } : { id: 'FILE' + n, name: 'Drive教則' + n + '.mp4', parents: ['P'] };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 })); }
    if (u.startsWith('/api/drive')) return Promise.resolve(new Response(new TextEncoder().encode(SRT), { status: 200 }));
    return of(u, o);
  };
}, SRT);
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (!ok && d !== undefined ? '  → ' + JSON.stringify(d).slice(0, 500) : '')); if (!ok) fail++; };
const snap = () => pg.evaluate(() => JSON.stringify(window.videos.map(v => [v.id, v.bookmarks, v.bmDividers])));
const openDlg = async (ids) => {
  await pg.evaluate((ids) => { document.getElementById('bulk-ai-ov')?.remove(); window.selIds = new Set(ids); window.openBulkVPanel(); }, ids);
  await pg.waitForSelector('#bulk-vpanel-body button[onclick="bulkChapRun()"]');
};
const ALL = ['gd-FILE1', 'gd-FILE2', 'AAAAAAAAAAA', 'x-1'];

console.log('── ① ② 入口と最初の画面 ──');
await openDlg(ALL);
const btn = await pg.evaluate(() => { const b = document.querySelector('#bulk-vpanel-body button[onclick="bulkChapRun()"]'); return { t: b.textContent.trim(), dis: b.disabled }; });
ck('① パネルに「📑 自動ブックマークを一括作成（3本）」（X は数えない）・押せる', btn.t === '📑 自動ブックマークを一括作成（3本）' && !btn.dis, btn);
await pg.click('#bulk-vpanel-body button[onclick="bulkChapRun()"]');
await pg.waitForSelector('#bulk-chap-go');
const d0 = await pg.evaluate(() => ({ txt: document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' '), count: document.getElementById('bulk-chap-count').value, nosub: document.getElementById('bulk-chap-nosub').value,
  lang: getComputedStyle(document.getElementById('bulk-chap-langrow')).display, ai: window.__ai.length }));
ck('② 対象 2本・すでに自動ブックマークがある 1本は飛ばすと書く・対象外 1本', /対象: 2本/.test(d0.txt) && /すでに自動ブックマークがある 1本は飛ばします/.test(d0.txt) && /対象外 1本を除外/.test(d0.txt), d0.txt);
ck('② 件数は 20・字幕が無い動画は「飛ばす」・字幕の言語は出ていない・まだ AI を呼んでいない', d0.count === '20' && d0.nosub === 'skip' && d0.lang === 'none' && d0.ai === 0, d0);
ck('② 「追加するだけで、今あるブックマークは消しません」「確認画面は出しません」と書く', /今あるブックマークは消しません/.test(d0.txt) && /確認画面は出しません/.test(d0.txt));
if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '/bulk-chap-ask.png' }).catch(() => {});

console.log('── ③ 飛ばすで開始 ──');
const before2 = await pg.evaluate(() => JSON.stringify(window.videos[1]));
await pg.selectOption('#bulk-chap-count', '10');
await pg.click('#bulk-chap-go');
await pg.waitForFunction(() => /完了しました/.test(document.getElementById('bulk-ai-ov')?.textContent || ''), null, { timeout: 15000 });
const r3 = await pg.evaluate(() => ({ ai: window.__ai, v1: window.videos[0].bookmarks, v2: JSON.stringify(window.videos[1]), v3: window.videos[2].bookmarks.length, saves: window.__saves,
  txt: document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' '), subs: window.__subCalls.length }));
ck('③ AI は字幕のある1本にだけ・字幕から・10件で頼む', r3.ai.length === 1 && r3.ai[0].src === 'transcript' && r3.ai[0].count === 10 && r3.ai[0].title === 'Drive教則1', r3.ai);
ck('③ その動画に自動ブックマークが入り、手で作ったブックマークは残る', r3.v1.filter(b => b.auto === 'chapter').length >= 8 && r3.v1.some(b => b.label === '手で作った' && !b.auto), r3.v1.map(b => b.label));
ck('③ すでに自動ブックマークがある動画は1文字も変わらない', r3.v2 === before2);
ck('③ 字幕が無い動画は変えない・字幕も作らない', r3.v3 === 0 && r3.subs === 0, r3);
ck('③ 保存が呼ばれる', r3.saves >= 1, r3.saves);
ck('③ 結果: 追加した動画 1本・字幕が無いので飛ばした 1本・失敗 0本・実測コスト', /追加した動画: 1本/.test(r3.txt) && /字幕が無いので飛ばした: 1本/.test(r3.txt) && /失敗: 0本/.test(r3.txt) && /\$0\.01/.test(r3.txt), r3.txt);
if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '/bulk-chap-done.png' }).catch(() => {});

console.log('── ④ もう一度 ──');
await openDlg(ALL); await pg.click('#bulk-vpanel-body button[onclick="bulkChapRun()"]'); await pg.waitForSelector('#bulk-chap-go');
const d4 = await pg.evaluate(() => document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' '));
ck('④ できた動画は対象から外れる（対象 1本・2本は飛ばす）', /対象: 1本/.test(d4) && /すでに自動ブックマークがある 2本は飛ばします/.test(d4), d4);

console.log('── ⑤ 先に字幕を作ってから ──');
await pg.evaluate(() => { window.__ai.length = 0;
  window.vpGenSubtitle = async (id, preset) => { window.__subCalls.push({ id, preset });
    if (id === 'BBBBBBBBBBB') return { ok: false, error: '枠切れ' };
    window.__docs[id] = { tracks: { ja: { srt: window.__SRT } } };   // 字幕の文書（名前の後ろが動画ID）
    return { ok: true, cost: 0.05 }; }; });
await pg.selectOption('#bulk-chap-nosub', 'make');
const langShown = await pg.evaluate(() => getComputedStyle(document.getElementById('bulk-chap-langrow')).display !== 'none');
ck('⑤ 「先に字幕を作ってから検出する」を選ぶと字幕の言語を聞く（最初に全部聞く）', langShown);
await pg.click('#bulk-chap-go');
await pg.waitForFunction(() => /完了しました/.test(document.getElementById('bulk-ai-ov')?.textContent || ''), null, { timeout: 15000 });
const r5 = await pg.evaluate(() => ({ subs: window.__subCalls, ai: window.__ai, bm: window.videos[2].bookmarks.filter(b => b.auto === 'chapter').length, txt: document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' ') }));
ck('⑤ 字幕が無い動画にだけ、字幕の一括生成と同じ呼び方（言語・対話なし・既存は飛ばす）で字幕を作る', r5.subs.length === 1 && r5.subs[0].id === 'AAAAAAAAAAA' && JSON.stringify(r5.subs[0].preset) === '{"subLang":"ja","silent":true,"existing":"skip"}', r5.subs);
ck('⑤ そのあと字幕から検出してブックマークが入る', r5.ai.length === 1 && r5.ai[0].src === 'transcript' && r5.bm >= 8, { ai: r5.ai, bm: r5.bm });
ck('⑤ 結果: 追加した動画 1本・失敗 0本・字幕の料金も足す（$0.06）', /追加した動画: 1本/.test(r5.txt) && /失敗: 0本/.test(r5.txt) && /\$0\.06/.test(r5.txt), r5.txt);

console.log('── ⑥ 字幕を作れなかった ──');
const s6 = await snap();
await openDlg(['BBBBBBBBBBB']); await pg.click('#bulk-vpanel-body button[onclick="bulkChapRun()"]'); await pg.waitForSelector('#bulk-chap-go');
await pg.selectOption('#bulk-chap-nosub', 'make'); await pg.click('#bulk-chap-go');
await pg.waitForFunction(() => /完了しました/.test(document.getElementById('bulk-ai-ov')?.textContent || ''), null, { timeout: 15000 });
const t6 = await pg.evaluate(() => document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' '));
ck('⑥ 失敗 1本・動画の名前と理由を出す', /失敗: 1本/.test(t6) && /YT字幕なし2: 字幕を作れませんでした（枠切れ）/.test(t6), t6);
ck('⑥ ブックマークは1文字も変わらない', await snap() === s6);

console.log('── ⑦ 中止 ──');
await pg.evaluate(() => { window.__ai.length = 0; window.__slow = 600;
  for (const n of [5, 6, 7]) window.videos.push({ id:'gd-FILE1' + n, pt:'gdrive', title:'追加' + n, duration:1800, tb:[], cat:[], pos:[], tags:[], bookmarks:[] }); });
await openDlg(['gd-FILE15', 'gd-FILE16', 'gd-FILE17']); await pg.click('#bulk-vpanel-body button[onclick="bulkChapRun()"]'); await pg.waitForSelector('#bulk-chap-go');
await pg.click('#bulk-chap-go');
await pg.waitForFunction(() => window.__ai.length === 1, null, { timeout: 8000 });
await pg.click('#bulk-ai-ov button[onclick="_bulkAiCancel()"]');
await pg.waitForFunction(() => /中止しました/.test(document.getElementById('bulk-ai-ov')?.textContent || ''), null, { timeout: 15000 });
const r7 = await pg.evaluate(() => ({ ai: window.__ai.length, txt: document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' '), bm: ['gd-FILE15','gd-FILE16','gd-FILE17'].map(id => window.videos.find(v => v.id === id).bookmarks.length) }));
ck('⑦ 中止すると今の1本で止まり、残りは AI を呼ばない・未処理 2本と出す', r7.ai === 1 && r7.bm[0] > 0 && r7.bm[1] === 0 && r7.bm[2] === 0 && /未処理: 2本/.test(r7.txt), r7);
ck('JSエラーなし', errs.length === 0, errs);
console.log(fail ? `\n✗ ${fail}件ずれ` : '\n✓ 自動ブックマークをまとめて作れる（足すだけ・字幕が無い動画は選んだとおり）');
await b.close(); srv.close(); process.exit(fail ? 1 : 0);
