// vp-list-more-check: 動画パネルのリスト（☰ の一覧・次の動画）は一番下まで行ったら続きを読み込む（v53.324）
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
const PORT = 8331;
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
await ctx.addInitScript(() => { localStorage.setItem('wk_vpTabs', JSON.stringify({ l: 'next', r: 'memo', p: 'next' })); });   // 次の動画のタブを開いて確かめる（v53.349 からタブ）
await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now())); });
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.dismiss().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 400) : '')); if (!ok) fail++; };
await pg.evaluate(() => {
  window.videos.length = 0;
  for (let i = 0; i < 200; i++) window.videos.push({ id: 'v' + String(i).padStart(3, '0'), pt: 'gdrive', title: '動画' + i, duration: 60 + i, channel: 'C', pl: 'P', tb: [], cat: [], pos: [], tags: [] });
  window.filteredVideos = window.videos.slice(); window._vpFilteredList = window.videos.slice();
  window.debounceSave = () => {}; window.__snap = JSON.stringify(window.videos);
});
const count = sel => pg.evaluate(sel => document.querySelectorAll(sel).length, sel);
// ① ☰ のリスト（下から出る一覧）: 最初は50本・一番下まで動かすと50本ずつ続き・全部出たら目印は消える
await pg.evaluate(() => window.openVPanel('v005')); await pg.waitForTimeout(500);
await pg.evaluate(() => window.vpOpenNextList()); await pg.waitForTimeout(300);
const n0 = await count('#vp-bs-list .bs-item');
const steps = [n0];
for (let k = 0; k < 6; k++) { await pg.evaluate(() => { const l = document.getElementById('vp-bs-list'); l.scrollTop = l.scrollHeight; }); await pg.waitForTimeout(250); steps.push(await count('#vp-bs-list .bs-item')); }
const moreLeft = await count('#vp-bs-list .vpl-more');
ck('① ☰ のリスト: 最初は50本・一番下まで動かすと続きを読み込む・最後は200本全部で目印が消える', n0 === 50 && steps[1] === 100 && steps[steps.length - 1] === 200 && moreLeft === 0, steps);
// 今の動画が後ろの方なら、そこまでは最初から描く（今の動画が一覧に出る）
await pg.evaluate(() => { window.vpCloseNextList(); window.openVPanel('v120'); }); await pg.waitForTimeout(500);
await pg.evaluate(() => window.vpOpenNextList()); await pg.waitForTimeout(300);
const cur = await pg.evaluate(() => ({ n: document.querySelectorAll('#vp-bs-list .bs-item').length, now: !!document.querySelector('#vp-bs-list .bs-item.now') }));
ck('① 今の動画が121本目でも一覧に出る（そこまで描く）', cur.now && cur.n >= 121 && cur.n < 200, cur);
// 押した行で、その動画が開く（足した行でも）
for (let k = 0; k < 3; k++) { await pg.evaluate(() => { const l = document.getElementById('vp-bs-list'); l.scrollTop = l.scrollHeight; }); await pg.waitForTimeout(250); }
await pg.evaluate(() => { const it = [...document.querySelectorAll('#vp-bs-list .bs-item')].find(x => /動画190$/.test(x.querySelector('.bs-title')?.textContent || '')); it && it.click(); });
await pg.waitForTimeout(400);
ck('① 続きで足した行を押すと、その動画が開く', await pg.evaluate(() => window.openVPanelId === 'v190'), await pg.evaluate(() => window.openVPanelId));
// ② 動画パネルの横の「次の動画」: 最初は20本・一番下まで動かすと20本ずつ続き
await pg.setViewportSize({ width: 1400, height: 800 }); await pg.evaluate(() => { window.vpCloseNextList(); window.openVPanel('v000'); }); await pg.waitForTimeout(600);
const ar = () => pg.evaluate(() => { const a = document.getElementById('vpanel-blur-area'); return a ? [...a.children].filter(c => c.getAttribute('onclick')).length : -1; });
const b0 = await ar(); const bs = [b0];
for (let k = 0; k < 4; k++) { await pg.evaluate(() => { const m = document.querySelector('#vpanel-blur-area > .vpl-more'); m && m.scrollIntoView(); let p = m && m.parentElement; while (p) { if (p.scrollHeight > p.clientHeight + 2) p.scrollTop = p.scrollHeight; p = p.parentElement; } }); await pg.waitForTimeout(300); bs.push(await ar()); }
ck('② 次の動画: 最初は20本・一番下まで行くと続きを読み込む', b0 === 20 && bs[bs.length - 1] > 20, bs);
ck('エラーが出ない', !errs.length, errs);
await b.close(); srv.close();
console.log(fail ? `\n✗ ${fail}件` : '\n✓ リストの続き読み込み: 問題なし');
process.exit(fail ? 1 : 0);
