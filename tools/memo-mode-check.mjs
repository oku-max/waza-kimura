// ═══ メモの閲覧モード／編集モード（v53.273・オーナー「メモは閲覧モードと編集モードでわけて」） ═══
// 使い方: node tools/memo-mode-check.mjs   （SHOT=ディレクトリ で画面を撮る）
// 本物の index.html で:
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 90秒で打ち切り'); process.exit(3); }, 90000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8293;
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
await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now())); });
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.accept().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (!ok && d !== undefined ? '  → ' + JSON.stringify(d).slice(0, 400) : '')); if (!ok) fail++; };
const SHOT = process.env.SHOT; const shot = async n => { if (SHOT) await pg.screenshot({ path: path.join(SHOT, n + '.png') }); };
//   ① 開いたときは閲覧モード: 欄は編集できない（contenteditable=false）・書式の道具は出ない・ボタンは「▾ 閲覧」（押すとメニューで 閲覧・編集・装飾 を選ぶ・v53.348）
//   ② 閲覧モードで欄を押して打っても、v.memo は1文字も変わらず、欄にも入らない（キーボードの入力先にならない）
//   ③ 閲覧モードでも ▶時刻 は押せて飛ぶ・要約の見出しの開閉が付く
//   ④ 閲覧モードで保存（vpSaveMemo）が呼ばれても、メモを空や別物で上書きしない（中身はそのまま）
//   ⑤ メニューの「編集」で編集できる・道具が出る・打った字が v.memo に入る。「閲覧」で保存して閲覧モードに戻る
//   ⑥ ⏱ を押すと編集モードになり、時刻が入る
//   ⑦ パネルを閉じて開き直す・ほかの動画を開くと閲覧モードから
const MEMO = '<div class="memo-sum-t">題</div><div class="memo-sum-ch">見出し<a class="ts-link" data-sec="65">▶ 1:05</a></div><div class="memo-sum-it">行</div>本文のメモ';
await pg.evaluate((MEMO) => {
  window.videos.length = 0;
  window.videos.push({ id:'AAAAAAAAAAA', ytId:'AAAAAAAAAAA', pt:'youtube', title:'教則A', duration:1800, tb:[],cat:[],pos:[],tags:[], memo: MEMO, bookmarks: [{time:0,label:'イントロ'}] });
  window.videos.push({ id:'BBBBBBBBBBB', ytId:'BBBBBBBBBBB', pt:'youtube', title:'教則B', duration:1800, tb:[],cat:[],pos:[],tags:[], memo: 'B', bookmarks: [] });
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  window.openVPanel('AAAAAAAAAAA');
}, MEMO);
await pg.waitForSelector('#vp-memo-edit-AAAAAAAAAAA'); await pg.waitForTimeout(500);
const st = () => pg.evaluate(() => { const el = document.getElementById('vp-memo-AAAAAAAAAAA'), tb = el.closest('.vp-row').querySelector('.vp-memo-toolbar');
  return { ce: el.getAttribute('contenteditable'), edit: el.isContentEditable, tb: tb ? getComputedStyle(tb).display : 'none', btn: document.getElementById('vp-memo-edit-AAAAAAAAAAA')?.textContent,
    memo: window.videos[0].memo, html: el.innerHTML, focused: document.activeElement === el }; });
// v53.348: ボタンは今のモードの名前。押すと「▾ 表示」と同じメニュー（#vp-memo-mode-pop）で選ぶ
const pick = async m => { await pg.click('#vp-memo-edit-AAAAAAAAAAA'); await pg.waitForSelector('#vp-memo-mode-pop'); 
  const mn = await pg.evaluate(() => { const p = document.getElementById('vp-memo-mode-pop'); return { cls: p.className, items: [...p.querySelectorAll('button[data-m]')].map(b => b.dataset.m + (b.classList.contains('on') ? '*' : '')) }; });
  await pg.click(`#vp-memo-mode-pop button[data-m="${m}"]`); await pg.waitForTimeout(200);
  const gone = await pg.evaluate(() => !document.getElementById('vp-memo-mode-pop')); return { mn, gone }; };
let s = await st();
ck('① 開いたときは閲覧モード（編集できない・書式の道具なし・「✎ 編集」）', s.ce === 'false' && !s.edit && s.tb === 'none' && s.btn === '▾ 閲覧', s);
await pg.click('#vp-memo-AAAAAAAAAAA', { position: { x: 30, y: 60 } }); await pg.keyboard.type('XYZ'); await pg.waitForTimeout(900);
s = await st();
ck('② 閲覧モードで押して打っても、メモも欄も変わらない', s.memo === MEMO && !/XYZ/.test(s.html) && !s.focused, s);
const seek = await pg.evaluate(() => { let t = null; const k = window._vpDrillKit; const o = k && k.seek; window.__seekT = null;
  const a = document.querySelector('#vp-memo-AAAAAAAAAAA a.ts-link'); return { has: !!a, hasClick: !!(a && a.onclick) }; });
const sumUi = await pg.evaluate(() => document.getElementById('vp-memo-AAAAAAAAAAA').classList.contains('vp-memo-sumui'));   // 要約の見出しの開閉が付いた（中の動きは memo-sum-ui-check が閲覧モードで見る）
ck('③ 閲覧モードでも ▶時刻 は押せる・要約の見出しの開閉が付く', seek.has && seek.hasClick && sumUi, { seek, sumUi });
const s4 = await pg.evaluate(() => { window.vpSaveMemo('AAAAAAAAAAA'); const v = window.videos[0].memo; return { v, html: document.getElementById('vp-memo-AAAAAAAAAAA').innerHTML.trim() }; });
ck('④ 閲覧モードで保存が呼ばれても、欄の中身そのまま（空や別物で上書きしない）', s4.v === s4.html && /本文のメモ/.test(s4.v) && /memo-sum-t/.test(s4.v) && /data-sec="65"/.test(s4.v), s4);
const p5 = await pick('edit');
s = await st();
ck('⑨ モードのボタンは「▾ 表示」と同じメニュー（閲覧・編集・装飾・今のものに印・選ぶと閉じる）（v53.348）',
  p5.mn.cls === 'memo-fol-pop' && p5.mn.items.join() === 'view*,edit,deco' && p5.gone, p5);
const ok5a = s.ce === 'true' && s.edit && s.tb !== 'none' && s.btn === '▾ 編集';
await pg.click('#vp-memo-AAAAAAAAAAA'); await pg.keyboard.press('Control+End'); await pg.keyboard.type('追記');
const p8 = await pick('deco');   // 編集 → 装飾（v53.341）
s = await st();
const d8 = await pg.evaluate(() => { const el = document.getElementById('vp-memo-AAAAAAAAAAA');
  return { im: el.getAttribute('inputmode'), deco: el.classList.contains('vp-memo-deco'), focused: document.activeElement === el }; });
const ok8a = /追記/.test(s.memo) && s.ce === 'true' && s.tb !== 'none' && s.btn === '▾ 装飾' && p8.mn.items.join() === 'view,edit*,deco' && d8.im === 'none' && d8.deco && !d8.focused;
const before8 = s.memo;
await pg.click('#vp-memo-AAAAAAAAAAA'); await pg.keyboard.press('Control+End'); await pg.keyboard.type('打てない'); await pg.keyboard.press('Backspace'); await pg.keyboard.press('Backspace');
await pg.evaluate(() => { const el = document.getElementById('vp-memo-AAAAAAAAAAA'); el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() })); });
const t8 = await pg.evaluate(() => document.getElementById('vp-memo-AAAAAAAAAAA').textContent);
await pg.evaluate(() => { const el = document.getElementById('vp-memo-AAAAAAAAAAA'), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode()) && !/本文のメモ/.test(n.data)); 
  const r = document.createRange(); const i = n.data.indexOf('本文'); r.setStart(n, i); r.setEnd(n, i + 2); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); window.vpMemoFmt('AAAAAAAAAAA', 'underline'); });
await pg.waitForTimeout(900);
const m8 = await pg.evaluate(() => window.videos[0].memo);
const beforeTxt = (() => { const d = before8.replace(/<[^>]+>/g, ''); return d; })();
ck('⑧ 装飾モード: キーボードを出さない（inputmode=none）・打つ／消す／貼るは入らない・選んで下線は付いて保存される・文字は1文字も同じ（v53.341）',
  ok8a && !/打てない/.test(t8) && /追記/.test(t8) && /<u>本文<\/u>|text-decoration[^"]*underline[^>]*>本文/.test(m8) && m8.replace(/<[^>]+>/g, '') === beforeTxt, { ok8a, d8, t8, m8: m8.slice(0, 300) });
const p9 = await pick('view');   // 装飾 → 閲覧
s = await st();
const im9 = await pg.evaluate(() => document.getElementById('vp-memo-AAAAAAAAAAA').getAttribute('inputmode'));
ck('⑤ メニューの「編集」で書ける・道具が出る。「装飾」→「閲覧」で保存して閲覧モードに戻る', ok5a && /追記/.test(s.memo) && /本文/.test(s.memo) && /memo-sum-t/.test(s.memo) && s.ce === 'false' && s.tb === 'none' && s.btn === '▾ 閲覧' && p9.mn.items.join() === 'view,edit,deco*' && im9 === null, { ok5a, s, im9, p9 });
await pg.evaluate(() => { window._vpTestTime = 125; });
const s6 = await pg.evaluate(() => { window.vpMemoDeco('AAAAAAAAAAA'); window.vpMemoInsertTs('AAAAAAAAAAA'); const el = document.getElementById('vp-memo-AAAAAAAAAAA');
  return { ce: el.getAttribute('contenteditable'), im: el.getAttribute('inputmode'), btn: document.getElementById('vp-memo-edit-AAAAAAAAAAA')?.textContent }; });
ck('⑥ ⏱ を押すと編集モードになる（装飾モードからでも・キーボードが出る形に戻る）', s6.ce === 'true' && s6.im === null && s6.btn === '▾ 編集', s6);
await pg.evaluate(() => { window.closeVPanel(); window.openVPanel('AAAAAAAAAAA'); }); await pg.waitForSelector('#vp-memo-edit-AAAAAAAAAAA'); await pg.waitForTimeout(400);
const s7a = (await st()).ce;
await pg.evaluate(() => { window.vpMemoEdit('AAAAAAAAAAA', true); window.openVPanel('BBBBBBBBBBB'); }); await pg.waitForSelector('#vp-memo-edit-BBBBBBBBBBB'); await pg.waitForTimeout(400);
const s7b = await pg.evaluate(() => document.getElementById('vp-memo-BBBBBBBBBBB').getAttribute('contenteditable'));
ck('⑦ 開き直す・ほかの動画を開くと閲覧モードから', s7a === 'false' && s7b === 'false', { s7a, s7b });
ck('ページのエラーが無い', !errs.length, errs);
await b.close(); srv.close();
console.log(fail ? `✗ ${fail} 件` : '✓ すべて通過'); process.exit(fail ? 1 : 0);
