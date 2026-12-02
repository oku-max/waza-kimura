// ═══ ブックマークの「▶ 再生に合わせる」（v53.089・オーナー「ブックマークのほうも追従機能」「メモとぶつからないように、どっちかがオンのときは片方はオフに自動的に」） ═══
// 使い方: node tools/bm-follow-check.mjs   （SHOT=ディレクトリ で画面を撮る）
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 90秒で打ち切り'); process.exit(3); }, 90000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8263;
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, {'Content-Type': MIME[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, locale: 'ja-JP' });
let googleCalls = 0;
await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => { if (/googleapis\.com\/youtube/.test(r.request().url())) googleCalls++; r.abort(); });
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
await ctx.route(/gstatic\.com\/firebasejs/i, r => r.fulfill({ status:200, contentType:'text/javascript', body: FB_STUB }));
await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now())); localStorage.setItem('wk_bmToolsOpen', '1'); });   // v53.126 から見出しのボタンは ⚙ の下（開いた状態で始める）
await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now())); });
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.accept().catch(() => {}));
let lastReq = null, aiDelay = 0;
await pg.route('**/api/ai-summary', async r => {
  lastReq = JSON.parse(r.request().postData() || '{}');
  if (aiDelay) await new Promise(x => setTimeout(x, aiDelay));
  const cs = lastReq.cues, n = Math.min(3, cs.length);
  const items = Array.from({ length: n }, (_, k) => { const t = Math.floor(cs[Math.floor(k * cs.length / n)].t);
    return { t: Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'), text: 'くわしい要点' + k, shot: false }; });
  const points = (lastReq.chapters || []).map((c, i) => ({ i: i + 1, text: `章の要点${i + 1}（${c.label}）。いちばん大事なこと。` }));
  const body = { items }; if (points.length) body.points = points; if (lastReq.overview) body.overview = '全体の要約。この部分のいちばん大事なこと。';
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ summary: JSON.stringify(body) }) });
});
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (!ok && d !== undefined ? '  → ' + JSON.stringify(d).slice(0, 500) : '')); if (!ok) fail++; };
const SHOT = process.env.SHOT; const shot = async n => { if (SHOT) await pg.screenshot({ path: path.join(SHOT, n + '.png') }); };
const ID = 'AAAAAAAAAAA', L = '#vp-bm-list-' + ID;
const bms = Array.from({ length: 40 }, (_, i) => ({ time: i * 60, label: 'ブックマーク' + (i + 1) }));
await pg.evaluate(([ID, bms]) => {
  window.videos.length = 0;
  window.videos.push({ id: ID, ytId: ID, pt: 'youtube', title: '教則A', duration: 2500, tb: [], cat: [], pos: [], tags: [],
    memo: '<div><a class="ts-link" contenteditable="false" data-sec="30">▶ 0:30</a>&nbsp;手で書いた行</div>', bookmarks: bms });
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  window.__T = 0; window._srYtGetCurrentTime = () => window.__T;
  window.openVPanel(ID);
}, [ID, bms]);
await pg.waitForSelector(L); await pg.waitForTimeout(900);
const bm0 = await pg.evaluate(() => { window.__saves = 0; return JSON.stringify(window.videos[0].bookmarks); });
const st = () => pg.evaluate((ID) => ({ bm: (ID=>{window.vpBmToolsToggle(ID);const p=document.getElementById('vp-bm-tools-pop');const v=p?.querySelector('[data-k="fol"].on')?.dataset.v;window.vpBmToolsToggle(ID);return v;})(ID) === 'on', bmShown: (ID=>{window.vpBmToolsToggle(ID);const p=document.getElementById('vp-bm-tools-pop');const v=p?.querySelector('[data-k="fol"].on')?.dataset.v;window.vpBmToolsToggle(ID);return v;})(ID) != null,   // v53.127 から ⚙ のメニューの中
  memo: document.querySelector(`#vp-memo-follow-${ID} .vp-memo-gear`)?.classList.contains('act'), /* v53.130 から メモの見出しは ⚙（オンの間は印） */ memoPref: JSON.parse(localStorage.getItem('wk_memoFollow') || '{}').on }), ID);
const box = `(() => { let e = document.querySelector('${L}').parentElement; while (e && e !== document.body) { const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 4) return e; e = e.parentElement; } return null; })()`;
const vis = i => pg.evaluate(([box, L, i]) => { const b = eval(box), r = document.querySelector(`${L} [data-bm-idx="${i}"]`).getBoundingClientRect(), br = b.getBoundingClientRect(); return r.top >= br.top - 1 && r.bottom <= br.bottom + 1; }, [box, L, i]);
const away = async i => { await pg.evaluate(([L, i]) => document.querySelector(`${L} [data-bm-idx="${i}"]`).scrollIntoView({ block: 'start' }), [L, i]); await pg.mouse.wheel(0, 1); await pg.waitForTimeout(4300); };
const at = async t => { await pg.evaluate(async t => { window.__T = t; (await import('/js/vpanel.js'))._chapDivTest.nowSync(); }, t); await pg.waitForTimeout(200); };   // 0.5秒ごとの見回りと同じ呼び方（検査では再生器が無いので手で呼ぶ）

let s = await st();
ck('① ブックマークの ⚙ のメニューに「再生に合わせる」・最初はオフ（メモの方は今までどおりオン）', s.bmShown && s.bm === false && s.memo === true, s);
ck('① 欄がスクロールする（検査の前提）', await pg.evaluate(box + '!== null'));
await away(0); await at(30 * 60 + 5);
ck('② オフなら、再生中のブックマークが見えなくても追いかけない', !(await vis(30)));
await pg.evaluate(ID => { window.vpBmToolsToggle(ID); const p = document.getElementById('vp-bm-tools-pop'); const cur = p.querySelector('[data-k="fol"].on')?.dataset.v; p.querySelector(`[data-k="fol"][data-v="${cur === 'on' ? 'off' : 'on'}"]`).click(); window.vpBmToolsToggle(ID); }, ID); await pg.waitForTimeout(300);
s = await st();
ck('③ ブックマークをオンにすると、メモの方は自動でオフ', s.bm === true && s.memo === false && s.memoPref === false, s);
ck('③ オンにした時点で、再生中のブックマークを見せる', await vis(30));
await away(0); await at(35 * 60 + 5);
ck('④ 再生が次のブックマークへ移ると、見えなければスクロールして見せる', await vis(35));
const cls = await pg.evaluate((L) => document.querySelector(`${L} [data-bm-idx="35"]`).classList.contains('vp-bm-now'), L);
ck('④ 再生中の行の色は今までどおり', cls);
await pg.evaluate((L) => document.querySelector(`${L} [data-bm-idx="2"]`).scrollIntoView({ block: 'start' }), L); await pg.waitForTimeout(150); await at(35 * 60 + 30);
ck('⑤ 手で動かした直後（4秒）は戻さない', !(await vis(35)));
await pg.evaluate((ID) => { document.querySelector(`#vp-memo-follow-${ID} .vp-memo-gear`).click(); const p = document.getElementById('memo-fol-pop'); const on = p.querySelector('[data-q="on"].on')?.dataset.v === '1'; p.querySelector(`[data-q="on"][data-v="${on ? '0' : '1'}"]`).click(); document.getElementById('memo-fol-pop')?.remove(); }, ID); await pg.waitForTimeout(300);
s = await st();
ck('⑥ メモをオンにすると、ブックマークの方は自動でオフ', s.memo === true && s.bm === false && JSON.parse(await pg.evaluate(() => localStorage.getItem('wk_bmFollow'))).on === false, s);
await away(0); await at(38 * 60 + 5);
ck('⑥ オフになったブックマークは追いかけない', !(await vis(38)));
await pg.evaluate(ID => { window.vpBmToolsToggle(ID); const p = document.getElementById('vp-bm-tools-pop'); const cur = p.querySelector('[data-k="fol"].on')?.dataset.v; p.querySelector(`[data-k="fol"][data-v="${cur === 'on' ? 'off' : 'on'}"]`).click(); window.vpBmToolsToggle(ID); }, ID); await pg.waitForTimeout(300);
s = await st();
ck('⑦ もう一度ブックマークをオンにすると、またメモがオフ', s.bm === true && s.memo === false, s);
const savesBefore = await pg.evaluate(() => window.__saves);   // 開き直しは動画パネルを開いたときのいつもの保存が入るので、その前で数える
// 開き直しても覚えている（この端末だけ）
await pg.evaluate((ID) => { window.closeVPanel?.(); window.openVPanel(ID); }, ID); await pg.waitForSelector(L); await pg.waitForTimeout(600);
s = await st();
ck('⑦ 開き直しても覚えている', s.bm === true && s.memo === false, s);
// ⑩ オンのまま動画を開いた（途中から再生）とき、最初から再生中のブックマークを見せる（v53.090・オーナーの画面: 6:39 なのに一覧が先頭のまま）
await pg.evaluate((ID) => { window.closeVPanel?.(); window.__T = 36 * 60 + 39; window.openVPanel(ID); }, ID); await pg.waitForSelector(L);
for (let k = 0; k < 6; k++) { await pg.evaluate(async () => (await import('/js/vpanel.js'))._chapDivTest.nowSync()); await pg.waitForTimeout(300); }
ck('⑩ オンのまま途中から開くと、再生中のブックマークまでスクロールしている', await vis(36));
// ⑪ 手で動かしても、4秒たてば再生中の所へ戻る（同じブックマークの間でも）
await away(0);
for (let k = 0; k < 3; k++) { await pg.evaluate(async () => (await import('/js/vpanel.js'))._chapDivTest.nowSync()); await pg.waitForTimeout(200); }
ck('⑪ 手でスクロールして4秒たつと、同じブックマークのままでも再生中の所へ戻る', await vis(36));
await pg.mouse.wheel(0, -1); await pg.evaluate(async () => (await import('/js/vpanel.js'))._chapDivTest.nowSync());
// ⑬ 再生中の行が下の端で見切れているときも見せる（v53.117・オーナーの画面「見切れてるじゃん」。表示の大きさ 1.0 / 1.25）
const cut = async (i, z) => {
  await pg.evaluate((z) => { document.body.style.zoom = z; }, z); await pg.waitForTimeout(200);
  await pg.evaluate(([box, L, i]) => { const b = eval(box); b.scrollTop = 0; const r = document.querySelector(`${L} [data-bm-idx="${i}"]`); const br = b.getBoundingClientRect(), rr = r.getBoundingClientRect();
    b.scrollTop = (rr.top + rr.height / 2 - br.bottom) / ((window.wkZoomK?.() || 1)); }, [box, L, i]);   // 行の下半分だけ欄の外
  await pg.waitForTimeout(4300);
  const before = await vis(i);
  await at(i * 60 + 7);
  const after = await vis(i);
  await pg.evaluate(() => { document.body.style.zoom = ''; });
  return { before, after };
};
let c13 = await cut(30, '1'); ck('⑬ 下の端で見切れている再生中の行を、全部見える所まで出す', !c13.before && c13.after, c13);
c13 = await cut(34, '1.25'); ck('⑬ 表示の大きさ 1.25 でも、下の端で見切れている行を出す', !c13.before && c13.after, c13);
// ⑭ 仕切りがあって開いているとき、仕切りの行ではなく再生中のブックマークの行を見せる（v53.117・オーナーの画面: 仕切り「…0:00–2:12」が一番上に見えていて、2:05 の行は画面の外のまま）
await pg.evaluate(async (ID) => { const v = window.videos[0]; v.bmDividers = [{ time: 0, label: '前半ぜんぶ' }]; window._vpDivOpen = window._vpDivOpen || {};
  (await import('/js/vpanel.js'))._chapDivTest.refresh(ID); }, ID);
await pg.waitForTimeout(200);
const divOpen = await pg.evaluate((L) => { const f = document.querySelector(L + ' .vp-bm-div-fold'); if (f && !document.querySelector(L + ' [data-bm-idx="25"]')?.offsetParent) f.click(); return !!f; }, L);
await pg.waitForTimeout(200);
await pg.evaluate((box) => { eval(box).scrollTop = 0; }, box); await pg.mouse.wheel(0, 0); await pg.waitForTimeout(4300);
await at(25 * 60 + 5);
const dv14 = await pg.evaluate((L) => ({ div: document.querySelector(L + ' .vp-bm-div-now') ? 1 : 0, row: document.querySelector(L + ' .vp-bm-now')?.dataset.bmIdx }), L);
ck('⑭ 仕切りの中で再生中: 仕切りの行が見えていても、再生中のブックマークの行まで出す', divOpen && dv14.div === 1 && dv14.row === '25' && await vis(25), dv14);
await pg.evaluate(async (ID) => { delete window.videos[0].bmDividers; (await import('/js/vpanel.js'))._chapDivTest.refresh(ID); }, ID);
await shot('bm-follow');
const after = await pg.evaluate(() => ({ bm: JSON.stringify(window.videos[0].bookmarks) })); after.saves = savesBefore;
ck('⑧ 動画のデータ（ブックマーク）は1文字も変わらず、保存も呼ばない', after.bm === bm0 && after.saves === 0, after);
// スマホ幅で見出しがはみ出さない
await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(300);
ck('⑨ 390px で横にはみ出さない', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
ck('ページのエラーが無い', errs.length === 0, errs);
await b.close(); srv.close();
console.log(fail ? `✗ ${fail} 件` : '✅ bm-follow-check: 全部OK');
process.exit(fail ? 1 : 0);
