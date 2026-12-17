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
//   ⑧ YouTube のチャプターがある動画はそれを取り込む（v53.181・オーナー決定 A）: AI を呼ばない・字幕を作らない・
//      Google のログインを出す読み方をしない・名前と時刻はそのまま・料金 $0。調べられなかった動画は字幕からの検出へ回る
//   ⑨ オーナーでない人（v53.181・オーナー決定 B）: 作り方に出るのは「YouTubeのチャプターを取得」だけ・
//      AI の行は YouTube でない動画／チャプターの無い動画では押せない・オーナーには今までどおり全部出る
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
const DESC = { AAAAAAAAAAA: 'no chapters', BBBBBBBBBBB: 'no chapters here', DDDDDDDDDDD: '0:00 Intro\n1:30 Grip\n3:05 Sweep\n' };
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
    if (u.startsWith('/api/ai-summary') && JSON.parse(o.body).source === 'bmlist') { const b = JSON.parse(o.body); (window.__div = window.__div || []).push({ title: b.title, n: b.items.length });
      if (window.__divFail) return Promise.resolve(new Response(JSON.stringify({ error: 'x' }), { status: 500 }));
      return Promise.resolve(new Response(JSON.stringify({ summary: JSON.stringify({ sections: [{ at: 1, title: '前半' }, { at: 4, title: '後半' }] }), costUsd: 0.002 }), { status: 200 })); }
    if (u.startsWith('/api/ai-summary')) { const b = JSON.parse(o.body); window.__ai.push({ src: b.source, count: b.chapOpts && b.chapOpts.count, title: b.title });
      const n = (b.chapOpts && b.chapOpts.count) || 20;
      const items = Array.from({length: n}, (_, i) => ({ title: 'ブックマーク' + (i+1), summary: '説明' + (i+1), start: `${Math.floor(i*90/60)}:${String(i*90%60).padStart(2,'0')}` }));
      return new Promise(res => setTimeout(() => res(new Response(JSON.stringify({ summary: JSON.stringify(window.__aiOut ? window.__aiOut(items) : { items }), costUsd: 0.01 }), { status: 200 })), window.__slow || 0)); }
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
ck('① パネルの AI のタイル「自動ブックマーク 3本」（X は数えない）・押せる（v53.311 からタイル）', btn.t.replace(/\s+/g, '') === '自動ブックマーク3本' && !btn.dis, btn);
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
// 件数は1本のときと同じ見せ方（押す形・「平均 約◯分ごと」）。動画ごとに 長さ・件数 → 何秒ごと（v53.181）
const p0 = await pg.evaluate(() => ({ opts: [...document.querySelectorAll('.bulk-chap-opt')].map(b => [b.dataset.g, b.classList.contains('on'), b.querySelector('.bulk-chap-opt-d').textContent]),
  rows: [...document.querySelectorAll('.bulk-chap-row')].map(r => r.textContent.replace(/\s+/g, ' ').trim() + ' #' + (r.querySelector('.bulk-chap-row-n')?.value || '')), sel: !!document.querySelector('select#bulk-chap-count') }));
ck('②b 件数は押す形で 5〜60件・20件が選ばれている・プルダウンではない', p0.opts.map(o => o[0]).join() === '5,10,20,30,40,50,60' && p0.opts.filter(o => o[1]).map(o => o[0]).join() === '20' && !p0.sel, p0.opts);
ck('②b 選択肢に1本のときと同じ「動画全体にまんべんなく（平均 約1分ごと）」（30分の動画・20件）', p0.opts.find(o => o[0] === '20')[2] === 'どの動画も20件（平均 約1分ごと）' && p0.opts.find(o => o[0] === '5')[2] === 'どの動画も5件（平均 約6分ごと）', p0.opts);
ck('②b 動画ごとに「長さ 30分 ・ 20件 → 約1分30秒ごと」', p0.rows.length === 2 && /1\. Drive教則1 − ＋ 件 長さ 30分 → 約1分30秒ごと #20/.test(p0.rows[0]) && /2\. YT字幕なし − ＋ 件 長さ 30分 → 約1分30秒ごと #20/.test(p0.rows[1]), p0.rows);
await pg.fill('#bulk-chap-num', '１５');
const p1 = await pg.evaluate(() => ({ row: document.querySelector('.bulk-chap-row-n').value + '件 ' + document.querySelector('.bulk-chap-row').textContent.replace(/\s+/g, ' ').trim(), on: document.querySelectorAll('.bulk-chap-opt.on').length, v: document.getElementById('bulk-chap-count').value }));
ck('②b 自分で決める（全角の 15）: 行が「15件 → 約2分ごと」に変わり、選択肢の印は外れる', /^15件 .*→ 約2分ごと/.test(p1.row) && p1.on === 0 && p1.v === '15', p1);
await pg.fill('#bulk-chap-num', '500');
const p2 = await pg.evaluate(() => ({ hint: document.getElementById('bulk-chap-numhint').textContent, v: document.getElementById('bulk-chap-count').value }));
ck('②b 範囲の外（500）は知らせて、件数は前のまま', /1〜100の数字で入れてください/.test(p2.hint) && p2.v === '15', p2);
// 動画ごとの件数（v53.182・オーナー「各動画ごとに任意の件数を選ばせてくれないと一律じゃおかしくなる」）
await pg.evaluate(() => { window.videos.find(v => v.id === 'AAAAAAAAAAA').duration = 600; });
// 選び方は1本のときと同じ「件数で決める／時間で決める」（v53.193・オーナー「一括と単独で違うのはおかしい。単独の方に合わせろ」）
const by0 = await pg.evaluate(() => { const vis = id => getComputedStyle(document.getElementById(id)).display !== 'none';
  return { tabs: [...document.querySelectorAll('#bulk-chap-by .bulk-chap-by')].map(b => b.textContent.trim()).join('|'), count: vis('bulk-chap-pane-count'), time: vis('bulk-chap-pane-time'), old: /長さに合わせる/.test(document.getElementById('bulk-ai-ov').textContent) }; });
ck('②e 「件数で決める｜時間で決める」の2つ・最初は件数の欄だけ・前の「長さに合わせる」の枠は無い', by0.tabs === '件数で決める|時間で決める' && by0.count && !by0.time && !by0.old, by0);
await pg.click('.bulk-chap-by[data-by="time"]');
const by1 = await pg.evaluate(() => { const vis = id => getComputedStyle(document.getElementById(id)).display !== 'none';
  return { count: vis('bulk-chap-pane-count'), time: vis('bulk-chap-pane-time'), secs: [...document.querySelectorAll('.bulk-chap-ev')].map(b => b.dataset.s).join(), kit: window._vpChapKit.everySecs.join(),
    tabOn: [...document.querySelectorAll('.bulk-chap-by')].filter(b => /gold-soft/.test(b.getAttribute('style'))).map(b => b.dataset.by).join(), first: document.querySelector('.bulk-chap-ev').textContent.replace(/\s+/g, ' ').trim(), d180: document.querySelector('.bulk-chap-ev[data-s="180"] .bulk-chap-ev-d').textContent, rows: document.querySelectorAll('.bulk-chap-row').length, pref: localStorage.getItem('wk_chapBy') }; });
ck('②e 時間で決める: 間隔の一覧は1本のときと同じ（約10秒〜10分ごと）・その下に動画によって何件になるか・動画ごとの行は出たまま', !by1.count && by1.time && by1.secs === by1.kit && /^約10秒ごと/.test(by1.first) && /動画によって 3〜10件/.test(by1.d180) && by1.rows === 2 && by1.pref === 'time' && by1.tabOn === 'time', by1);
if (process.argv[2]) await pg.screenshot({ path: process.argv[2] + '/bulk-chap-time.png' }).catch(() => {});
await pg.click('.bulk-chap-ev[data-s="180"]');
const e1 = await pg.evaluate(() => ({ n: [...document.querySelectorAll('.bulk-chap-row-n')].map(i => i.value), d: [...document.querySelectorAll('.bulk-chap-row-d')].map(x => x.textContent), on: document.querySelectorAll('.bulk-chap-opt.on').length }));
ck('②c 「約3分ごと」: 30分の動画は10件・10分の動画は3件（長さから割り出す）・件数の選択肢の印は外れる', e1.n.join() === '10,3' && /約3分ごと/.test(e1.d[0]) && /約3分20秒ごと/.test(e1.d[1]) && e1.on === 0, e1);
await pg.fill('.bulk-chap-row[data-id="AAAAAAAAAAA"] .bulk-chap-row-n', '6');
const e2 = await pg.evaluate(() => ({ n: [...document.querySelectorAll('.bulk-chap-row-n')].map(i => i.value), d: document.querySelector('.bulk-chap-row[data-id="AAAAAAAAAAA"] .bulk-chap-row-d').textContent, foc: document.activeElement?.className }));
ck('②c 1本だけ 6件に直す: その行だけ「約1分40秒ごと」・ほかの行は変わらない・打っている欄は作り直さない', e2.n.join() === '10,6' && /約1分40秒ごと/.test(e2.d) && e2.foc === 'bulk-chap-row-n', e2);
await pg.click('.bulk-chap-row[data-id="AAAAAAAAAAA"] .bulk-chap-row-p'); await pg.click('.bulk-chap-row[data-id="AAAAAAAAAAA"] .bulk-chap-row-p'); await pg.click('.bulk-chap-row[data-id="AAAAAAAAAAA"] .bulk-chap-row-m');
const e2b = await pg.evaluate(() => ({ n: [...document.querySelectorAll('.bulk-chap-row-n')].map(i => i.value), d: document.querySelector('.bulk-chap-row[data-id="AAAAAAAAAAA"] .bulk-chap-row-d').textContent }));
ck('②c 行の ＋＋− で 6 → 7件（1件ずつ）・説明も変わる・ほかの行は変わらない（v53.183）', e2b.n.join() === '10,7' && /約1分25秒ごと/.test(e2b.d), e2b);
await pg.fill('.bulk-chap-row[data-id="AAAAAAAAAAA"] .bulk-chap-row-n', '0');
const e3 = await pg.evaluate(() => document.querySelector('.bulk-chap-row[data-id="AAAAAAAAAAA"] .bulk-chap-row-d').textContent);
ck('②c 範囲の外（0）はその行に知らせる', /1〜100の数字で入れてください/.test(e3), e3);
if (process.argv[2]) { await pg.evaluate(() => document.getElementById('bulk-chap-rows').scrollIntoView({ block: 'center' })); await pg.screenshot({ path: process.argv[2] + '/bulk-chap-rows.png' }).catch(() => {}); }
await pg.evaluate(() => { window.videos.find(v => v.id === 'AAAAAAAAAAA').duration = 1800; });
await pg.click('.bulk-chap-by[data-by="count"]'); await pg.click('.bulk-chap-opt[data-g="10"]');
const p3 = await pg.evaluate(() => ({ row: document.querySelector('.bulk-chap-row-n').value + '件 ' + document.querySelector('.bulk-chap-row').textContent.replace(/\s+/g, ' ').trim(), num: document.getElementById('bulk-chap-num').value, on: [...document.querySelectorAll('.bulk-chap-opt.on')].map(b => b.dataset.g).join() }));
ck('②b 10件を押すと行が「10件 → 約3分ごと」・入力欄は空に戻る', /^10件 .*→ 約3分ごと/.test(p3.row) && p3.num === '' && p3.on === '10', p3);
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
await pg.fill('.bulk-chap-row[data-id="AAAAAAAAAAA"] .bulk-chap-row-n', '7');
await pg.selectOption('#bulk-chap-nosub', 'make');
const langShown = await pg.evaluate(() => getComputedStyle(document.getElementById('bulk-chap-langrow')).display !== 'none');
ck('⑤ 「先に字幕を作ってから検出する」を選ぶと字幕の言語を聞く（最初に全部聞く）', langShown);
await pg.click('#bulk-chap-go');
await pg.waitForFunction(() => /完了しました/.test(document.getElementById('bulk-ai-ov')?.textContent || ''), null, { timeout: 15000 });
const r5 = await pg.evaluate(() => ({ subs: window.__subCalls, ai: window.__ai, bm: window.videos[2].bookmarks.filter(b => b.auto === 'chapter').length, txt: document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' ') }));
ck('⑤ 字幕が無い動画にだけ、字幕の一括生成と同じ呼び方（言語・対話なし・既存は飛ばす）で字幕を作る', r5.subs.length === 1 && r5.subs[0].id === 'AAAAAAAAAAA' && JSON.stringify(r5.subs[0].preset) === '{"subLang":"ja","srcLang":"ja","silent":true,"existing":"skip"}', r5.subs);
ck('⑤ そのあと字幕から検出してブックマークが入る（その動画に入れた 7件で頼む）', r5.ai.length === 1 && r5.ai[0].src === 'transcript' && r5.ai[0].count === 7 && r5.bm >= 5, { ai: r5.ai, bm: r5.bm });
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
const r7 = await pg.evaluate(() => ({ notes: window.videos.find(v => v.id === 'gd-FILE15').bookmarks.filter(b => b.auto === 'chapter').map(b => b.note), ai: window.__ai.length, txt: document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' '), bm: ['gd-FILE15','gd-FILE16','gd-FILE17'].map(id => window.videos.find(v => v.id === id).bookmarks.length) }));
ck('⑦ 中止すると今の1本で止まり、残りは AI を呼ばない・未処理 2本と出す', r7.ai === 1 && r7.bm[0] > 0 && r7.bm[1] === 0 && r7.bm[2] === 0 && /未処理: 2本/.test(r7.txt), r7);
ck('⑦b 一括でも、AI が返した説明がブックマークに入る（1本のときと同じ）', r7.notes.length > 0 && r7.notes.every((n, i) => n === '説明' + (i + 1)), r7.notes.slice(0, 3));
console.log('── ⑧ YouTube のチャプターがある動画 ──');
await pg.evaluate(() => { window.__ai.length = 0; window.__subCalls.length = 0; window.__slow = 0; window.__gtok = 0;
  const base = { tb:[], cat:[], pos:[], tags:[] };
  window.videos.push({ ...base, id:'DDDDDDDDDDD', ytId:'DDDDDDDDDDD', pt:'youtube', title:'YTチャプターあり', duration:600, bookmarks:[{ time: 7, label:'手の分', note:'' }] },
                     { ...base, id:'CCCCCCCCCCC', ytId:'CCCCCCCCCCC', pt:'youtube', title:'YT調べられない', duration:600, bookmarks:[] }); });
await openDlg(['DDDDDDDDDDD', 'CCCCCCCCCCC']); await pg.click('#bulk-vpanel-body button[onclick="bulkChapRun()"]'); await pg.waitForSelector('#bulk-chap-go');
const d8 = await pg.evaluate(() => document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' '));
ck('⑧ 最初の画面に「YouTube のチャプターがある動画はそれを取り込みます」と書く', /YouTube のチャプターがある動画はそれを取り込みます/.test(d8), d8);
await pg.waitForFunction(() => /YouTubeのチャプター 3個を取り込みます/.test(document.getElementById('bulk-chap-rows')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
const w8 = await pg.evaluate(() => [...document.querySelectorAll('.bulk-chap-row')].map(r => r.textContent.replace(/\s+/g, ' ').trim()));
ck('⑧ 動画ごとの行: チャプターのある動画は「YouTubeのチャプター 3個を取り込みます」・調べられない動画は 長さ・件数 → 何秒ごと', /YTチャプターあり YouTubeのチャプター 3個を取り込みます/.test(w8[0]) && /YT調べられない − ＋ 件 長さ 10分 → 約30秒ごと/.test(w8[1]), w8);
await pg.selectOption('#bulk-chap-nosub', 'make');
await pg.click('#bulk-chap-go');
await pg.waitForFunction(() => /完了しました/.test(document.getElementById('bulk-ai-ov')?.textContent || ''), null, { timeout: 15000 });
const r8 = await pg.evaluate(() => { const v = window.videos.find(x => x.id === 'DDDDDDDDDDD'), c = window.videos.find(x => x.id === 'CCCCCCCCCCC');
  return { bm: v.bookmarks.map(b => [b.time, b.label, b.auto || '']), yc: (v.ytChapters || []).length, ai: window.__ai.map(a => a.title), subs: window.__subCalls.map(x => x.id),
    cbm: c.bookmarks.filter(b => b.auto === 'chapter').length, txt: document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' ') }; });
const auto8 = r8.bm.filter(x => x[2] === 'chapter');
ck('⑧ チャプターのある動画: 名前と時刻がそのまま3件入る・手のブックマークは残る', auto8.length === 3 && auto8.map(x => x[0]).join() === '0,90,185' && auto8.map(x => x[1]).join() === 'Intro,Grip,Sweep' && r8.bm.some(x => x[1] === '手の分'), r8.bm);
ck('⑧ その動画には AI を呼ばない・字幕を作らない・Google の読み方（ログイン）を使わない', !r8.ai.includes('YTチャプターあり') && !r8.subs.includes('DDDDDDDDDDD') && googleCalls === 0, { ai: r8.ai, subs: r8.subs, googleCalls });
ck('⑧ 調べられなかった動画は今までどおり字幕からの検出へ回る（字幕を作ってから検出）', r8.subs.join() === 'CCCCCCCCCCC' && r8.ai.join() === 'YT調べられない' && r8.cbm >= 5, r8);
ck('⑧ 結果: 追加した動画 2本・うち YouTube のチャプターから 1本', /追加した動画: 2本/.test(r8.txt) && /うち YouTube のチャプターから: 1本/.test(r8.txt), r8.txt);

console.log('── ②d 長さに合わせる: 自分で間隔を入れる（v53.186）──');
await pg.evaluate(() => { const base = { tb:[], cat:[], pos:[], tags:[] };
  window.videos.push({ ...base, id:'gd-FILE41', pt:'gdrive', title:'間隔A', duration:900, bookmarks:[] }, { ...base, id:'gd-FILE42', pt:'gdrive', title:'間隔B', duration:90, bookmarks:[] }); });
await openDlg(['gd-FILE41', 'gd-FILE42']); await pg.click('#bulk-vpanel-body button[onclick="bulkChapRun()"]'); await pg.waitForSelector('#bulk-chap-go');
const evN = () => pg.evaluate(() => [...document.querySelectorAll('.bulk-chap-row-n')].map(i => i.value).join());
await pg.click('.bulk-chap-by[data-by="time"]'); await pg.fill('#bulk-chap-evnum', '45');
ck('②d 45秒ごと → 15分の動画 20件・1分30秒の動画 2件', (await evN()) === '20,2', await evN());
await pg.selectOption('#bulk-chap-evunit', '60'); await pg.fill('#bulk-chap-evnum', '5');
ck('②d 5分ごと → 3件・短い動画は1件（1件より少なくしない）', (await evN()) === '3,1', await evN());
await pg.selectOption('#bulk-chap-evunit', '1'); await pg.fill('#bulk-chap-evnum', '2');
ck('②d 2秒ごと → 100件で頭打ち・短い動画は45件', (await evN()) === '100,45', await evN());
await pg.fill('#bulk-chap-evnum', '0');
ck('②d 0 は読まない（前のまま）・赤で知らせる', (await evN()) === '100,45' && /1以上の数字/.test(await pg.evaluate(() => document.getElementById('bulk-chap-evhint').textContent)));
await pg.click('.bulk-chap-by[data-by="count"]'); await pg.click('#bulk-chap-opts .bulk-chap-opt[data-g="10"]');
ck('②d 件数を選ぶと間隔の欄は空になり全部10件', (await evN()) === '10,10' && (await pg.inputValue('#bulk-chap-evnum')) === '', await evN());
await pg.evaluate(() => { document.getElementById('bulk-ai-ov')?.remove(); window.videos = window.videos.filter(v => !/^gd-FILE4[12]$/.test(v.id)); });
console.log('── ⑩ 仕切り ──');
ck('⑩ YouTube のチャプター3個の動画（6本未満）: 仕切りを探さない・入れない', !r8.txt.includes('NaN') && (await pg.evaluate(() => !(window.videos.find(x => x.id === 'DDDDDDDDDDD').bmDividers || []).length && !(window.__div || []).some(d => d.title === 'YTチャプターあり'))));
const c10 = await pg.evaluate(() => { const c = window.videos.find(x => x.id === 'CCCCCCCCCCC'); const bm = c.bookmarks.slice().sort((a, b) => a.time - b.time);
  return { dv: c.bmDividers || [], t0: bm[0].time, t3: bm[3].time, calls: (window.__div || []).filter(d => d.title === 'YT調べられない') }; });
ck('⑩ 検出で仕切りが付かなかった動画: ブックマークの名前の一覧から探して入れる（1回だけ・実在するブックマークの頭）', c10.calls.length === 1 && c10.dv.length === 2 && c10.dv[0].time === c10.t0 && c10.dv[1].time === c10.t3 && c10.dv[0].label === '前半' && c10.dv.every(d => d.auto), c10);
ck('⑩ 結果に「仕切りを入れた動画: 1本（仕切り 2本）」', /仕切りを入れた動画: 1本（仕切り 2本）/.test(r8.txt), r8.txt);
// 前から仕切りがある動画は触らない／チェックを外すと探さない／探せなくてもブックマークは入り失敗にしない
await pg.evaluate(() => { window.__div.length = 0; window.__ai.length = 0; const base = { tb:[], cat:[], pos:[], tags:[] };
  window.videos.push({ ...base, id:'gd-FILE31', pt:'gdrive', title:'仕切りあり', duration:1800, bookmarks:[], bmDividers:[{ time: 0, label:'手の仕切り' }] },
                     { ...base, id:'gd-FILE32', pt:'gdrive', title:'仕切り失敗', duration:1800, bookmarks:[] }); window.__divFail = true; });
await openDlg(['gd-FILE31', 'gd-FILE32']); await pg.click('#bulk-vpanel-body button[onclick="bulkChapRun()"]'); await pg.waitForSelector('#bulk-chap-go');
ck('⑩ 最初の画面に「大きな区切りに仕切りを入れる」（最初からチェック）', await pg.evaluate(() => document.getElementById('bulk-chap-div')?.checked === true));
await pg.click('#bulk-chap-go');
await pg.waitForFunction(() => /完了しました/.test(document.getElementById('bulk-ai-ov')?.textContent || ''), null, { timeout: 15000 });
const r10 = await pg.evaluate(() => { const a = window.videos.find(x => x.id === 'gd-FILE31'), b = window.videos.find(x => x.id === 'gd-FILE32');
  return { a: JSON.stringify(a.bmDividers), abm: a.bookmarks.length, bbm: b.bookmarks.length, bdv: (b.bmDividers || []).length, calls: window.__div.map(d => d.title), txt: document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' ') }; });
ck('⑩ 前から仕切りがある動画: ブックマークは入る・仕切りは1文字も変えない・探しに行かない', r10.abm > 0 && r10.a === JSON.stringify([{ time: 0, label:'手の仕切り' }]) && !r10.calls.includes('仕切りあり'), r10);
ck('⑩ 仕切りを探せなかった動画: ブックマークは入り、失敗に数えない', r10.bbm > 0 && r10.bdv === 0 && /追加した動画: 2本/.test(r10.txt) && !/失敗: [1-9]/.test(r10.txt), r10.txt);
await pg.evaluate(() => { window.__div.length = 0; window.__divFail = false; const base = { tb:[], cat:[], pos:[], tags:[] };
  window.videos.push({ ...base, id:'gd-FILE33', pt:'gdrive', title:'仕切りいらない', duration:1800, bookmarks:[] }); });
await openDlg(['gd-FILE33']); await pg.click('#bulk-vpanel-body button[onclick="bulkChapRun()"]'); await pg.waitForSelector('#bulk-chap-go');
await pg.uncheck('#bulk-chap-div'); await pg.click('#bulk-chap-go');
await pg.waitForFunction(() => /完了しました/.test(document.getElementById('bulk-ai-ov')?.textContent || ''), null, { timeout: 15000 });
ck('⑩ チェックを外すと仕切りを探さない・入れない', await pg.evaluate(() => { const v = window.videos.find(x => x.id === 'gd-FILE33'); return v.bookmarks.length > 0 && !(v.bmDividers || []).length && window.__div.length === 0; }));
console.log('── ⑨ オーナーでない人 ──');
const rowOf = (id) => pg.evaluate(async (id) => { const yt = !!window.videos.find(v => v.id === id).ytId; if (yt) await window._vpYtChapPrecheck(id);
  const r = window.wkAiRows(id, () => {}).find(x => x.k === 'chap'); return { dis: r.dis, st: r.st, ds: r.ds, btnDis: /disabled/.test(r.btn) }; }, id);
const own9 = await rowOf('gd-FILE1');
ck('⑨ オーナー: Drive の動画でも自動ブックマークは押せる（今までどおり）', !own9.dis && !own9.btnDis && /話の区切り/.test(own9.ds), own9);
await pg.evaluate(() => { window._firebaseCurrentUser = () => ({ uid:'u2', email:'someone@example.com', getIdToken: async () => 'tok' }); });
const n1 = await rowOf('DDDDDDDDDDD'), n2 = await rowOf('AAAAAAAAAAA'), n3 = await rowOf('gd-FILE1');
ck('⑨ ほかの人・チャプターのある YouTube: 押せる・「YouTubeのチャプターを取り込んで…」・3個あると出す', !n1.dis && !n1.btnDis && /YouTubeのチャプターを取り込んで/.test(n1.ds) && /3個/.test(n1.st), n1);
ck('⑨ ほかの人・チャプターの無い YouTube: 押せない・「ありません」', n2.dis && n2.btnDis && /YouTubeのチャプターがありません/.test(n2.st), n2);
ck('⑨ ほかの人・Drive の動画: 押せない・「YouTubeの動画だけで使えます」', n3.dis && n3.btnDis && /YouTubeの動画だけで使えます/.test(n3.st), n3);
await pg.evaluate(() => { document.getElementById('bulk-ai-ov')?.remove(); window.closeBulkVPanel?.(); window.selIds = new Set(); window.__ai.length = 0;
  window.videos.find(v => v.id === 'DDDDDDDDDDD').bookmarks = []; window.__p9 = window.vpGenChapters('DDDDDDDDDDD'); });
await pg.waitForFunction(() => [...document.querySelectorAll('#vp-flow-win button, #vp-chapgen-menu button')].some(x => /YouTubeのチャプターを取得/.test(x.textContent)), null, { timeout: 8000 });
const m9 = await pg.evaluate(() => { const t = (document.getElementById('vp-flow-win') || document.getElementById('vp-chapgen-menu')).textContent; return { yt: /YouTubeのチャプターを取得（3個）/.test(t), sub: /字幕から検出/.test(t), list: /自分で一括入力/.test(t) }; });
ck('⑨ ほかの人の作り方の画面: 「YouTubeのチャプターを取得（3個）」だけ（字幕から検出・自分で一括入力は無い）', m9.yt && !m9.sub && !m9.list, m9);
await pg.evaluate(() => { window._chapStop?.(); document.getElementById('vp-flow-win')?.remove(); });
await pg.evaluate(() => { window._firebaseCurrentUser = () => ({ uid:'u1', email:'okujournal' + '@gmail.com', getIdToken: async () => 'tok' }); });
ck('⑨ AI は呼ばれていない', (await pg.evaluate(() => window.__ai.length)) === 0);
console.log('── ⑪ 0件のとき、どこで0件になったかを言う ──');
const run11 = (out, dur) => pg.evaluate(async ([out, dur]) => { const v = window.videos[0]; const keep = JSON.stringify(v.bookmarks), kd = v.duration; v.bookmarks = []; if (dur) v.duration = dur;
  window.__aiOut = new Function('items', out);
  const r = await window.vpGenChapters(v.id, { silent: true, via: 'sub', grain: '20' });
  const res = { ok: !!r.ok, err: r.error || '', n: v.bookmarks.length, id: v.id }; window.__aiOut = null; v.bookmarks = JSON.parse(keep); v.duration = kd; return res; }, [out, dur || 0]);
const z1 = await run11('return { items: [] }');
ck('⑪ AI が1件も返さない: 「字幕は◯行読めて AI に渡しましたが、AI が1件も返しませんでした」・何も書かない', !z1.ok && z1.n === 0 && /字幕は\d+行読めて AI に渡しましたが、AI が1件も返しませんでした/.test(z1.err), z1);
const z2 = await run11('return { items: items.map(x => ({ title: x.title, start: "不明" })) }');
ck('⑪ 時刻が読めない: 「AI は20件返しましたが、時刻を読み取れませんでした」', !z2.ok && /AI は20件返しましたが、時刻を読み取れませんでした。返ってきたもの: 不明/.test(z2.err), z2);
const z3 = await run11('return { items: items.map((x, i) => ({ title: x.title, start: (100 + i) + ":00" })) }', 1800);
ck('⑪ 時刻が全部動画の長さより後ろ: 件数と動画の長さを言う', !z3.ok && /20件の時刻が動画の長さ 30:00 より後ろでした/.test(z3.err), z3);
const z4 = await run11('return items');
ck('⑪ 配列そのままで返ってきても読んで作る', z4.ok && z4.n > 0, z4);
const z5 = await run11('return { chapters: items.map(x => ({ title: x.title, start: "[" + x.start + "]" })) }');
ck('⑪ chapters の名前・[0:15] の形の時刻でも読んで作る', z5.ok && z5.n > 1, z5);
const z6 = await run11('return [{ items: items, sections: [] }]');
ck('⑪ 全体を配列で包んで返ってきても（[ {items:[…]} ]）中身を読んで作る', z6.ok && z6.n > 1, z6);
const z7 = await run11('return { items: [{ title: "x", begin: "0:10" }] }');
ck('⑪ 時刻が読めないときは、返ってきたものを文に出す（欄の名前）', !z7.ok && /AI は1件返しましたが、時刻を読み取れませんでした。返ってきたもの: 欄: title, begin/.test(z7.err), z7);
console.log('── ⑫ 閉じて続ける ──');
await pg.evaluate(() => { document.getElementById('bulk-ai-ov')?.remove(); window.__ai.length = 0; window.__slow = 900;
  for (const id of ['gd-FILE16', 'gd-FILE17']) { const v = window.videos.find(x => x.id === id); v.bookmarks = []; v.bmDividers = []; } });
await openDlg(['gd-FILE16', 'gd-FILE17']); await pg.click('#bulk-vpanel-body button[onclick="bulkChapRun()"]'); await pg.waitForSelector('#bulk-chap-go');
await pg.click('#bulk-chap-go');
await pg.waitForSelector('#bulk-ai-min', { timeout: 8000 });
await pg.click('#bulk-ai-min'); await pg.waitForTimeout(200);
const m1 = await pg.evaluate(() => { const ov = document.getElementById('bulk-ai-ov'), d = document.getElementById('vp-ai-dock');
  const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  return { hid: ov && getComputedStyle(ov).display === 'none', dock: d ? d.textContent.replace(/\s+/g, ' ') : '', free: !top?.closest('#bulk-ai-ov') }; });
ck('⑫ 「閉じて続ける」で窓が消え、画面を触れる・左下の帯に「自動ブックマークを一括作成中 … / 2 本」', m1.hid && m1.free && /自動ブックマークを一括作成中/.test(m1.dock) && /\/ 2 本/.test(m1.dock), m1);
await pg.evaluate(() => window.bulkChapRun()); await pg.waitForTimeout(200);
const m2 = await pg.evaluate(() => ({ shown: getComputedStyle(document.getElementById('bulk-ai-ov')).display !== 'none', run: /作成中/.test(document.getElementById('bulk-ai-ov').textContent), dock: !!document.querySelector('#vp-ai-dock [data-ai-kind="bulk"]'), dlg: !!document.getElementById('bulk-chap-go') }));
ck('⑫ 作業中にもう一度「一括作成」を押すと、新しく始めずに今の窓へ戻る', m2.shown && m2.run && !m2.dock && !m2.dlg, m2);
await pg.click('#bulk-ai-min');
await pg.waitForFunction(() => /結果を見る/.test(document.getElementById('vp-ai-dock')?.textContent || ''), null, { timeout: 20000 });
const m3 = await pg.evaluate(() => ({ hid: getComputedStyle(document.getElementById('bulk-ai-ov')).display === 'none', dock: document.getElementById('vp-ai-dock').textContent.replace(/\s+/g, ' '), ai: window.__ai.filter(a => a.src === 'transcript').length,
  bm: ['gd-FILE16', 'gd-FILE17'].map(id => window.videos.find(v => v.id === id).bookmarks.length) }));
ck('⑫ 隠している間に終わる: 2本とも作られ、窓は勝手に出ず、帯が「…終わりました・結果を見る」', m3.hid && m3.bm[0] > 0 && m3.bm[1] > 0 && /一括作成が終わりました/.test(m3.dock), m3);
await pg.click('#vp-ai-dock [data-ai-kind="bulk"]'); await pg.waitForTimeout(200);
const m4 = await pg.evaluate(() => ({ shown: getComputedStyle(document.getElementById('bulk-ai-ov')).display !== 'none', txt: document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' '), dock: !!document.querySelector('#vp-ai-dock [data-ai-kind="bulk"]') }));
ck('⑫ 帯を押すと結果の窓（追加した動画: 2本）・帯は消える', m4.shown && /完了しました/.test(m4.txt) && /追加した動画: 2本/.test(m4.txt) && !m4.dock, m4);
await pg.evaluate(() => { window._bulkAiCloseBtn(); window.__slow = 0; });
ck('JSエラーなし', errs.length === 0, errs);
console.log(fail ? `\n✗ ${fail}件ずれ` : '\n✓ 自動ブックマークをまとめて作れる（足すだけ・字幕が無い動画は選んだとおり）');
await b.close(); srv.close(); process.exit(fail ? 1 : 0);
