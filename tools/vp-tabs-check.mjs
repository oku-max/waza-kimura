// ═══ 動画パネルのタブ（v53.349・オーナー決定「左右ともタブ」「縦長のときもタブ」「アコーディオンは不要」） ═══
// 使い方: node tools/vp-tabs-check.mjs   （SHOT=ディレクトリ で画面を撮る）
// 本物の index.html で:
//   ① 横向き（タブレット）: 左下と右にタブ。最初は左＝ブックマーク・右＝メモ。同じものは両方に出ない（反対側に出ているタブは押せない・入れ替わらない）
//   ② 部品は作り直さず移すだけ（同じ要素・id は1つずつ）。動画のプレーヤーは動かさない。動画のデータを書き換えず保存も呼ばない
//   ③ メモを打っている途中にタブを替えても、書いた文字は今までどおり v.memo に入る。打っている間に画面の高さが変わっても移さない
//   ④ 別の動画を開く・閉じるで前の欄が残らない・選んだタブは覚えている
//   ⑤ 縦向き（スマホ）・背の低い横向きは1列のタブ
//   ⑥ 欄ごとの開閉（＋／−）は無い（前に畳んだ記録があっても開いて出る）
//   ⑦ メモを大きく の間はタブを外して今までの形
//   ⑧ メモに何か入れる操作（⚙ の「メモに時刻」など）は、メモが出ていなければ出す
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 90秒で打ち切り'); process.exit(3); }, 90000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8611;
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, {'Content-Type': MIME[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const ctx = await b.newContext({ viewport: { width: 1000, height: 625 }, hasTouch: true, locale: 'ja-JP' });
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
await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now())); });
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.accept().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (!ok && d !== undefined ? '  → ' + JSON.stringify(d).slice(0, 400) : '')); if (!ok) fail++; };
const SHOT = process.env.SHOT; const shot = async n => { if (SHOT) await pg.screenshot({ path: path.join(SHOT, n + '.png') }); };
const MEMO = '<div class="memo-h">ハーフからのスイープ</div>' + '膝を内側に入れてから下の脚でフックを作る。<br>'.repeat(40);
await pg.evaluate((MEMO) => {
  localStorage.setItem('wk_vpFold', JSON.stringify({ bm: true, memo: true, info: true, snap: true }));   // 前に畳んだ記録
  window.videos.length = 0;
  const bm = Array.from({ length: 30 }, (_, i) => ({ time: i * 50, label: '章' + (i + 1) }));
  window.videos.push({ id:'AAAAAAAAAAA', ytId:'AAAAAAAAAAA', pt:'youtube', title:'教則A', channel:'講師A', pl:'セットA', duration:1800, tb:[],cat:[],pos:[],tags:[], memo: MEMO, bookmarks: bm });
  window.videos.push({ id:'BBBBBBBBBBB', ytId:'BBBBBBBBBBB', pt:'youtube', title:'教則B', channel:'講師A', pl:'セットA', duration:1800, tb:[],cat:[],pos:[],tags:[], memo: 'B', bookmarks: [] });
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  window._vpFilteredList = window.videos.slice();
  window.openVPanel('AAAAAAAAAAA');
}, MEMO);
await pg.waitForSelector('#vp-memo-full-AAAAAAAAAAA', { state: 'attached' });
await pg.waitForTimeout(900);
const A = 'AAAAAAAAAAA';
// それぞれの欄が「どこに」「見えているか」
const S = () => pg.evaluate(() => {
  const id = window.openVPanelId;
  const where = sel => { const e = document.querySelector('#vpanelInner ' + sel); if (!e) return 'none';
    if (!e.getClientRects().length) return 'hidden';
    return e.closest('#vp-tab-left') ? 'left' : e.closest('#vpanel-right-col') ? 'right' : e.closest('#vpanel-left-col') ? 'under' : '?'; };
  const tabs = s => [...document.querySelectorAll(s + ' button')].filter(b => b.getClientRects().length).map(b => (b.classList.contains('on') ? '*' : '') + (b.disabled ? '-' : '') + b.dataset.k).join(' ');
  return { bm: where('#vp-bm-section-' + id), memo: where('#vp-memo-row-' + id), info: where('#vp-info-' + id), next: where('#vpanel-blur-area'),
    L: tabs('#vp-tabbar-l'), R: tabs('#vp-tabbar-r'),
    folds: [...document.querySelectorAll('#vpanel .vp-fold')].filter(b => b.getClientRects().length).length,
    dup: ['vp-bm-section-','vp-memo-row-','vp-memo-','vp-info-'].map(p => document.querySelectorAll('[id="' + p + id + '"]').length) };
});
const tap = async (side, k) => { await pg.click(`#vp-tabbar-${side} button[data-k="${k}"]`); await pg.waitForTimeout(150); };
const data = () => pg.evaluate(() => JSON.stringify(window.videos.map(v => [v.memo, v.bookmarks])));

console.log('① 横向き（1000×625）');
let s = await S(); await shot('t-land');
ck('左下と右に4つのタブ・最初は左=ブックマーク 右=メモ', s.L === 'next *bm -memo info' && s.R === 'next -bm *memo info', s);
ck('ブックマークは左・メモは右・ほかは出ない', s.bm === 'left' && s.memo === 'right' && s.info === 'hidden' && s.next === 'hidden', s);
ck('⑥ 前に畳んだ記録があっても開いていて、＋／− は無い', s.folds === 0 && await pg.evaluate(A => !!document.querySelector('#vp-bm-list-' + A).getClientRects().length && !!document.getElementById('vp-memo-' + A).getClientRects().length, A), s);
const d0 = await data();
await pg.evaluate(A => { window.__n = { m: document.getElementById('vp-memo-' + A), f: document.getElementById('vpanel-video-wrap').firstElementChild }; window.__saves = 0; }, A);
await pg.evaluate(() => document.querySelector('#vp-tabbar-r button[data-k="bm"]').click()); await pg.waitForTimeout(150); s = await S();
ck('左に出ているブックマークは右で押せない（左右は入れ替わらない）', s.bm === 'left' && s.memo === 'right', s);
await tap('l', 'next'); await tap('r', 'bm'); s = await S(); await shot('t-next');
ck('左=次の動画（一覧に次の動画が出る）・空いたブックマークは右で選べる', s.next === 'left' && s.bm === 'right' && s.R === '-next *bm memo info' && await pg.locator('#vp-tab-left #vpanel-blur-area').innerText().then(t => t.includes('教則B')), s);
await tap('r', 'info'); await tap('l', 'memo'); s = await S(); await shot('t-info');
ck('右=タグ・情報 左=メモ', s.info === 'right' && s.memo === 'left' && s.bm === 'hidden', s);
await tap('r', 'next'); s = await S();
ck('次の動画は右にも出せる', s.next === 'right' && s.memo === 'left', s);
await tap('l', 'bm'); await tap('r', 'memo'); s = await S();
ck('同じ id の部品は1つずつ', s.dup.every(n => n === 1), s.dup);
ck('② メモの欄もプレーヤーも同じ要素のまま・データを変えない・保存を呼ばない', await pg.evaluate(A => window.__n.m === document.getElementById('vp-memo-' + A) && window.__n.f === document.getElementById('vpanel-video-wrap').firstElementChild, A) && await data() === d0 && await pg.evaluate(() => window.__saves) === 0);
// スクロール位置はタブごとに覚える
await pg.evaluate(() => { document.getElementById('vpanel-edit-wrap').scrollTop = 300; document.getElementById('vp-tab-left').scrollTop = 200; });
await tap('r', 'info'); await tap('r', 'memo');
ck('タブを戻すと読んでいた位置に戻る（左は動かない）', await pg.evaluate(() => Math.abs(document.getElementById('vpanel-edit-wrap').scrollTop - 300) < 3 && Math.abs(document.getElementById('vp-tab-left').scrollTop - 200) < 3));
// 左のブックマークを描き直してもスクロール位置が戻らない
await pg.evaluate(A => window._vpRefreshBmList(A), A);
ck('左のブックマークを描き直してもスクロールはそのまま', await pg.evaluate(() => document.getElementById('vp-tab-left').scrollTop > 150));

console.log('③ 打っている途中');
await pg.evaluate(A => { window.vpMemoEdit(A, true); const m = document.getElementById('vp-memo-' + A); m.focus(); const r = document.createRange(); r.selectNodeContents(m.firstElementChild); r.collapse(false); const g = getSelection(); g.removeAllRanges(); g.addRange(r); }, A);
await pg.keyboard.type('追記');
await pg.setViewportSize({ width: 1000, height: 420 }); await pg.waitForTimeout(300);   // キーボードが出て高さが縮んだのと同じ
ck('打っている間に高さが変わっても欄を移さない（打ち続けられる）', await pg.evaluate(A => document.activeElement === document.getElementById('vp-memo-' + A), A));
await pg.setViewportSize({ width: 1000, height: 625 }); await pg.waitForTimeout(300);
await tap('r', 'info');
ck('タブを替えても打った文字は v.memo に入る', await pg.evaluate(() => window.videos[0].memo.includes('追記') && window.videos[0].memo.includes('膝を内側')));

console.log('⑧ メモに何か入れる操作');
await pg.evaluate(A => window.vpMemoInsertTs(A), A); await pg.waitForTimeout(250); s = await S();
ck('メモが出ていなければ右に出す', s.memo === 'right' && s.bm === 'left', s);
await pg.evaluate(A => window.vpMemoEdit(A, false), A);

console.log('⑦ メモを大きく');
await pg.click('#vp-memo-full-' + A); await pg.waitForTimeout(300); s = await S(); await shot('t-focus');
ck('タブを外してメモだけ', s.L === '' && s.R === '' && s.memo === 'right' && s.bm === 'hidden', s);
await pg.click('#vp-memo-full-' + A); await pg.waitForTimeout(300); s = await S();
ck('閉じるとタブに戻る', s.R === 'next -bm *memo info' && s.bm === 'left', s);

console.log('④ 開き直し');
await tap('r', 'info');
await pg.evaluate(() => window.openVPanel('BBBBBBBBBBB')); await pg.waitForTimeout(700); s = await S();
ck('別の動画でも同じタブ・前の動画の欄は残らない', s.L === 'next *bm memo -info' && s.R === 'next -bm memo *info' && await pg.evaluate(() => !document.querySelector('[id$="-AAAAAAAAAAA"]:is([id^="vp-bm-section-"],[id^="vp-memo-row-"],[id^="vp-info-"])')), s);
await pg.evaluate(() => window.closeVPanel()); await pg.waitForTimeout(400);
await pg.evaluate(() => window.openVPanel('AAAAAAAAAAA')); await pg.waitForTimeout(700); s = await S();
ck('閉じて開き直しても覚えている', s.bm === 'left' && s.info === 'right' && s.dup.every(n => n === 1), s);

console.log('⑤ 縦向き（390×844）');
await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(700); s = await S(); await shot('t-port');
ck('1列のタブ・最初はブックマーク', s.L === '' && s.R === 'next *bm memo info' && s.bm === 'right' && s.memo === 'hidden' && s.info === 'hidden', s);
ck('タブの文字が切れない', await pg.evaluate(() => [...document.querySelectorAll('#vp-tabbar-r button')].every(b => b.scrollWidth <= b.clientWidth + 1)));
await tap('r', 'memo'); s = await S(); await shot('t-port-memo');
ck('メモのタブ', s.memo === 'right' && s.bm === 'hidden' && s.folds === 0, s);
await tap('r', 'next'); s = await S();
ck('次の動画のタブ（縦向きでも出る）', s.next === 'right', s);
await tap('r', 'info'); s = await S(); await shot('t-port-info');
ck('タグ・情報のタブ', s.info === 'right' && s.next === 'hidden', s);
console.log('⑤ 背の低い横向き（800×340）');
await pg.setViewportSize({ width: 800, height: 340 }); await pg.waitForTimeout(700); await tap('r', 'bm'); s = await S(); await shot('t-phone-land');
ck('右だけ1列のタブ', s.L === '' && s.R === 'next *bm memo info' && s.bm === 'right', s);
ck('タブの文字が切れない', await pg.evaluate(() => [...document.querySelectorAll('#vp-tabbar-r button')].every(b => b.scrollWidth <= b.clientWidth + 1)));
ck('画面のエラーが無い', errs.length === 0, errs);
await b.close(); srv.close();
console.log(fail ? `✗ ${fail}件` : '✓ 全部通過'); process.exit(fail ? 1 : 0);
