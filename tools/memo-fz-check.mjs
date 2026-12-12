// ═══ メモの文字の大きさ・見出しの並び（2026-12-12・オーナー「フォントサイズを調整するボタンつけて」「なんで歯車ボタンがど真ん中にあるんだよ」） ═══
// 使い方: node tools/memo-fz-check.mjs   （SHOT=ディレクトリ で画面を撮る）
// 本物の index.html で:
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
//   ① 開いたときは閲覧モード: 欄は編集できない（contenteditable=false）・書式の道具は出ない・ボタンは「✎ 編集」
//   ① Memo の見出しに A− 100% A＋。押すとメモの文字が大きく・小さくなる（85%〜200%・端で押せない）
//   ② 選んだ大きさはこの端末に覚える（wk_memoFz）・開き直しても同じ。メモの中身（v.memo）は1文字も変わらない・保存を呼ばない
//   ③ 見出しの右の並び（⚙・A−/A＋・✎ 編集・閉じる）は右に寄って詰まっている（⚙ が真ん中に浮かない）
const MEMO = '<div class="memo-sum-t">題</div><div class="memo-sum-ch">見出し<a class="ts-link" data-sec="65">▶ 1:05</a></div><div class="memo-sum-it">行</div>本文のメモ';
await pg.evaluate((MEMO) => {
  window.videos.length = 0;
  window.videos.push({ id:'AAAAAAAAAAA', ytId:'AAAAAAAAAAA', pt:'youtube', title:'教則A', duration:1800, tb:[],cat:[],pos:[],tags:[], memo: MEMO, bookmarks: [{time:0,label:'イントロ'}] });
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  window.openVPanel('AAAAAAAAAAA');
}, MEMO);
await pg.waitForSelector('#vp-memo-edit-AAAAAAAAAAA'); await pg.waitForTimeout(800);
const fz = () => pg.evaluate(() => { const el = document.getElementById('vp-memo-AAAAAAAAAAA'); const w = el.closest('.vp-row').querySelector('.vp-memo-fz');
  return { px: parseFloat(getComputedStyle(el).fontSize), lbl: (w?.title || '').replace(/^.* /, ''), minus: w?.querySelector('[data-fz="-1"]')?.disabled, plus: w?.querySelector('[data-fz="1"]')?.disabled,
    memo: window.videos[0].memo, saves: window.__saves, ls: localStorage.getItem('wk_memoFz') }; });
const s0 = await fz(); const save0 = s0.saves;
ck('① 見出しに A− A＋（大きさは押す所の説明に出す）・メモの文字は12px', s0.lbl === '100%' && s0.px === 12 && s0.minus === false && s0.plus === false, s0);
const plus = '#vp-memo-row-AAAAAAAAAAA .vp-memo-fz [data-fz="1"]', minus = '#vp-memo-row-AAAAAAAAAAA .vp-memo-fz [data-fz="-1"]';
await pg.click(plus); await pg.click(plus); await pg.waitForTimeout(100);
const s1 = await fz();
ck('① A＋ 2回で 130%・文字が大きくなる', s1.lbl === '130%' && Math.abs(s1.px - 15.6) < 0.2, s1);
ck('② メモの中身は変わらず・保存も呼ばない・この端末に覚える', s1.memo === MEMO && s1.saves === save0 && s1.ls === '1.3', s1);
for (let i = 0; i < 10; i++) await pg.click(plus, { timeout: 300 }).catch(() => {});
const s2 = await fz();
ck('① 200% で止まり A＋ は押せない', s2.lbl === '200%' && s2.plus === true && Math.abs(s2.px - 24) < 0.2, s2);
await pg.evaluate(() => { window.closeVPanel?.(); window.openVPanel('AAAAAAAAAAA'); }); await pg.waitForSelector('#vp-memo-edit-AAAAAAAAAAA'); await pg.waitForTimeout(500);
const s3 = await fz();
ck('② 開き直しても 200% のまま', s3.lbl === '200%' && Math.abs(s3.px - 24) < 0.2, s3);
for (let i = 0; i < 10; i++) await pg.click(minus, { timeout: 300 }).catch(() => {});
const s4 = await fz();
ck('① 85% で止まり A− は押せない', s4.lbl === '85%' && s4.minus === true, s4);
await pg.click(plus); await pg.waitForTimeout(100);
// ③ 並び: ⚙（再生に合わせる）があるメモで、右のボタンの間が詰まっていること
await pg.evaluate(() => { const f = document.getElementById('vp-memo-follow-AAAAAAAAAAA'); if (f && !f.children.length) f.innerHTML = '<button class="vp-memo-gear">⚙</button>'; });
await shot('memo-fz');
const pos = await pg.evaluate(() => { const lbl = document.querySelector('#vp-memo-row-AAAAAAAAAAA .vp-sec-hd'); const r = lbl.getBoundingClientRect();
  const one = s => { const e = lbl.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right) }; };
  return { lblR: Math.round(r.right), gear: one('#vp-memo-follow-AAAAAAAAAAA'), fz: one('.vp-memo-fz'), edit: one('.vp-memo-edit-btn'), full: one('.vp-memo-full-btn') }; });
const gaps = pos.gear && pos.fz && pos.edit ? [pos.fz.l - pos.gear.r, pos.edit.l - pos.fz.r] : null;
ck('③ ⚙・A−/A＋・✎ 編集 が右に寄って並ぶ（間はどれも 20px 以下・⚙ は右半分）', gaps && gaps.every(g => g >= 0 && g <= 20) && pos.gear.l > (pos.lblR - 400), { pos, gaps });
ck('③ 見出しのボタンが見出しの右の端からはみ出さない', pos.full ? pos.full.r <= pos.lblR + 1 : pos.edit.r <= pos.lblR + 1, pos);
ck('JSエラーなし', !errs.length, errs);
await b.close(); srv.close();
console.log(fail ? `\n✗ メモの文字の大きさ: ${fail}件` : '\n✓ メモの文字の大きさ: 問題なし');
process.exit(fail ? 1 : 0);
