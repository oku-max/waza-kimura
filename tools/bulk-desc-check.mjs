// ═══ ブックマークの説明を一括で入れる・まとめて編集の AI のタイル（v53.311・オーナー決定 mock-bulk-ai.html の右）═══
// 使い方: node tools/bulk-desc-check.mjs
// 本物の index.html で（AI のサーバー・字幕は偽物）: ① タイルの並び・本数・押せない理由・オーナーだけ
// ② 窓の中身・キャンセルは何もしない ③ 1本ずつ vpBmDescAuto と同じ決まりで入れる・字幕の無い動画は飛ばす ④ 元に戻す ⑤ 1本のときは今までどおり
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 120秒で打ち切り'); process.exit(3); }, 120000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8327;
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

const memoA = '<div>自分のメモ</div>';
await pg.evaluate((memoA) => {
  window.__subIds = ['AAAAAAAAAAA', 'BBBBBBBBBBB'];
  window.videos.length = 0;
  const yt = (id, title, bms) => ({ id, ytId: id, pt: 'youtube', title, duration: 600, tb: [], cat: [], pos: [], tags: [], memo: id === 'AAAAAAAAAAA' ? memoA : '', bookmarks: bms });
  window.videos.push(
    yt('AAAAAAAAAAA', '教則A', [{ time: 0, label: 'イントロ', note: '' }, { time: 60, label: '姿勢', note: '手で書いた説明', star: 2 }, { time: 120, label: '腕', note: '' }]),
    yt('BBBBBBBBBBB', '教則B', [{ time: 0, label: '全部ある', note: '書いてある' }]),
    yt('CCCCCCCCCCC', '教則C（字幕なし）', [{ time: 0, label: 'からっぽ', note: '' }]),
    yt('DDDDDDDDDDD', '教則D（ブックマークなし）', []),
    { id: 'vm1', pt: 'vimeo', title: 'Vimeo', tb: [], cat: [], pos: [], tags: [], bookmarks: [{ time: 0, label: 'x', note: '' }] });
  window.__me = { uid: 'u1', email: 'okujournal@gmail.com', getIdToken: async () => 'tok' };
  window._firebaseCurrentUser = () => window.__me;
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  window.__toasts = []; window.toast = m => { window.__toasts.push(String(m)); };
  window.__calls = []; window.__reply = null;
  const orig = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    if (String(u) !== '/api/ai-summary') return orig(u, o);
    const body = JSON.parse(o.body); window.__calls.push(body);
    const rep = typeof window.__reply === 'function' ? window.__reply(body) : window.__reply;
    return { ok: true, status: 200, json: async () => rep || { error: 'x' } };
  };
}, memoA);
const snap = () => pg.evaluate(() => JSON.parse(JSON.stringify(window.videos)));
const ALL = ['AAAAAAAAAAA', 'BBBBBBBBBBB', 'CCCCCCCCCCC', 'DDDDDDDDDDD', 'vm1'];
const openPanel = ids => pg.evaluate(ids => { document.getElementById('bulk-ai-ov')?.remove(); window.selIds = new Set(ids); window.openBulkVPanel(); }, ids);

console.log('── ① まとめて編集の AI は ⚙ の引き出しと同じタイル ──');
await openPanel(ALL); await pg.waitForSelector('#bulk-vpanel-body .vpd-g-ai');
if (process.env.SHOT) { await pg.locator('#bulk-vpanel-body .vpd-g-ai').scrollIntoViewIfNeeded(); await pg.locator('#bulk-vpanel-body .vpd-g-ai').screenshot({ path: process.env.SHOT + '/bulk-ai.png' }); }   // SHOT=ディレクトリ で AI のタイルを撮る
const p1 = await pg.evaluate(() => { const g = document.querySelector('#bulk-vpanel-body .vpd-g-ai');
  return { head: g.querySelector('.vpd-gh').textContent, tiles: [...g.querySelectorAll('.vpd-tile')].map(b => ({ k: b.dataset.k, nm: b.querySelector('.vpd-nm').textContent, st: b.querySelector('.vpd-st').textContent, dis: b.disabled, ic: !!b.querySelector('.vpd-ic svg') })),
    notes: g.querySelector('.vpd-bulk-notes')?.textContent || '', oldBtns: [...document.querySelectorAll('#bulk-vpanel-body button')].filter(b => /一括/.test(b.textContent)).length }; });
ck('① 見出し「AI（選んだ5本）」・タイルは 字幕生成／自動ブックマーク／ブックマークの説明／解説ノート（Opus）／テーマで解説ノート（v53.312）の順・アイコンつき', p1.head === 'AI（選んだ5本）' && p1.tiles.map(t => t.nm).join('|') === '字幕生成|自動ブックマーク|ブックマークの説明|解説ノート（Opus）|テーマで解説ノート' && p1.tiles.every(t => t.ic), p1);
ck('① 名前の下に対象の本数（Drive 0・YouTube/Drive 4・ブックマークあり 3）・0本は押せない', p1.tiles.map(t => t.st).join('|') === '0本|4本|3本|4本|4本' && p1.tiles[0].dis && !p1.tiles[2].dis, p1.tiles);
ck('① 対象外の理由を下に一言', /字幕生成: Google Drive の動画だけ（5本は対象外）/.test(p1.notes) && /ブックマークの無い動画は対象外（1本）/.test(p1.notes), p1.notes);
ck('① 前の縦のボタン（「〜を一括…」）は無い', p1.oldBtns === 0, p1.oldBtns);
await pg.evaluate(() => { window.__me = { uid: 'u2', email: 'other@example.com', getIdToken: async () => 't' }; });
await openPanel(ALL); await wait(200);
ck('① オーナーでなければ AI のタイルは出さない', await pg.evaluate(() => !document.querySelector('#bulk-vpanel-body .vpd-g-ai')));
await pg.evaluate(() => { window.__me = { uid: 'u1', email: 'okujournal@gmail.com', getIdToken: async () => 'tok' }; });

console.log('── ② ブックマークの説明の窓（1本のときと同じ中身） ──');
await openPanel(ALL); await pg.waitForSelector('#bulk-vpanel-body button[onclick="bulkDescRun()"]');
const before = await snap();
await pg.click('#bulk-vpanel-body button[onclick="bulkDescRun()"]'); await pg.waitForSelector('#bulk-desc-go');
const d2 = await pg.evaluate(() => ({ txt: document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' '), tg: document.getElementById('bulk-desc-target').textContent,
  opts: [...document.querySelectorAll('#bulk-ai-ov .vp-chap-desc-opt')].map(b => b.textContent), all: !!document.getElementById('bulk-desc-all') }));
ck('② 対象3本・説明が空の3件に入れる（説明がある2件は変えない）', /対象: 3本/.test(d2.txt) && d2.tg === '説明が空の3件に入れます（説明がある2件は変えません）', d2);
ck('② 分量は 短く／ふつう／くわしく（つけないは出ない）・作り直すチェックがある', d2.opts.join('|') === '短く|ふつう|くわしく' && d2.all, d2);
await pg.evaluate(() => document.querySelector('#bulk-ai-ov button[onclick="_bulkAiCloseBtn()"]').click());
ck('② キャンセルでは AI を呼ばず、動画を1文字も変えない', await pg.evaluate(() => window.__calls.length === 0) && JSON.stringify(await snap()) === JSON.stringify(before));

console.log('── ③ 一括で入れる ──');
await pg.evaluate(() => { window.__reply = () => ({ summary: JSON.stringify({ points: [{ i: 1, text: '説明1' }, { i: 2, text: '上書きしてはいけない' }, { i: 3, text: '説明3' }] }), costUsd: 0.01 }); });
await openPanel(ALL); await pg.waitForSelector('#bulk-vpanel-body button[onclick="bulkDescRun()"]');
await pg.click('#bulk-vpanel-body button[onclick="bulkDescRun()"]'); await pg.waitForSelector('#bulk-desc-go');
await pg.evaluate(() => [...document.querySelectorAll('#bulk-ai-ov .vp-chap-desc-opt')].find(b => b.dataset.d === 'mid').click());
await pg.click('#bulk-desc-go');
await pg.waitForFunction(() => /完了しました/.test(document.getElementById('bulk-ai-ov')?.textContent || ''), null, { timeout: 15000 });
const r3 = await pg.evaluate(() => ({ txt: document.getElementById('bulk-ai-ov').textContent.replace(/\s+/g, ' '), calls: window.__calls.map(c => ({ id: c.title, desc: c.desc, src: c.source, want: c.items.map(i => i.want) })),
  ls: localStorage.getItem('wk_chapDesc'), toasts: window.__toasts.slice() }));
ck('③ AI を呼ぶのは頼むブックマークがあって字幕がある動画だけ（教則A の1回）・分量 mid・空の2件だけ頼む', r3.calls.length === 1 && r3.calls[0].id === '教則A' && r3.calls[0].desc === 'mid' && r3.calls[0].src === 'bmdesc' && r3.calls[0].want.join() === 'true,false,true', r3.calls);
const v3 = await snap(); const A = v3.find(v => v.id === 'AAAAAAAAAAA');
ck('③ 書くのは空だった説明だけ・手で書いた説明は変えない・星も同じ', A.bookmarks.map(b => b.note).join('|') === '説明1|手で書いた説明|説明3' && A.bookmarks[1].star === 2, A.bookmarks);
{ const o = v3.filter(v => v.id !== 'AAAAAAAAAAA'), p = before.filter(v => v.id !== 'AAAAAAAAAAA');
  ck('③ メモとほかの動画は1文字も変えない', A.memo === memoA && JSON.stringify(o) === JSON.stringify(p), o.map((v, i) => JSON.stringify(v) === JSON.stringify(p[i]) ? '' : JSON.stringify(v) + ' ≠ ' + JSON.stringify(p[i])).filter(Boolean)); }
ck('③ 結果: 入れた1本（説明2件）・字幕が無い1本・空の説明が無い1本', /説明を入れた動画: 1本（説明 2件）/.test(r3.txt) && /説明が空のブックマークが無いので飛ばした: 1本/.test(r3.txt) && /字幕が無いので飛ばした: 1本/.test(r3.txt) && /失敗: 0本/.test(r3.txt), r3.txt);
ck('③ 1本ずつのお知らせは出さない・選んだ分量は始めたときに覚える', !r3.toasts.some(t => /📝|字幕が見つかりません/.test(t)) && r3.ls === 'mid', r3);

console.log('── ④ 元に戻す ──');
await pg.evaluate(() => { const b = window.videos[0].bookmarks.find(x => x.time === 120); b.note = 'あとで手で直した'; });
await pg.click('#bulk-desc-undo'); await wait(150);
const A4 = (await snap()).find(v => v.id === 'AAAAAAAAAAA');
ck('④ 入れたままのものだけ前の文に戻す・その後に手で直したものは戻さない', A4.bookmarks.map(b => b.note).join('|') === '|手で書いた説明|あとで手で直した', A4.bookmarks);
ck('④ 戻した件数を知らせる・ボタンは押せなくなる', await pg.evaluate(() => window.__toasts.some(t => /1件の説明を元に戻しました/.test(t)) && document.getElementById('bulk-desc-undo').disabled));

console.log('── ⑤ 1本のとき（⚙ の AI）は今までどおりお知らせを出す ──');
await pg.evaluate(() => { window.__toasts.length = 0; window.__calls.length = 0; });
const r5 = await pg.evaluate(async () => window.vpBmDescAuto('AAAAAAAAAAA', { desc: 'short', all: false }));
ck('⑤ 一括でない呼び方はお知らせを出す・結果は同じ形', r5.ok && await pg.evaluate(() => window.__toasts.some(t => /📝 .*件のブックマークに説明を入れました/.test(t))), r5);

ck('JSエラーなし', errs.length === 0, errs);
await b.close(); srv.close();
console.log(fail ? `✗ ${fail}件` : '✓ ブックマークの説明を一括で入れる: 問題なし');
process.exit(fail ? 1 : 0);
