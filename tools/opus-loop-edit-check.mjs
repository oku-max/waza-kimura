// ═══ 解説メモのループのリンクを直す・ループに追加（v53.334・オーナー決定 mock-opus-loop-edit.html の A／A）═══
// 使い方: node tools/opus-loop-edit-check.mjs
// 本物の index.html で、メモに解説ノート（Opus）のブロックを入れて踏む:
//   ① リンクの真ん中を押すと今までどおり区間をくり返す（メニューは出ない）
//   ①b 何度押しても切れない・くり返しているリンクだけに色・やめるのは「🔁 ON」の行（v53.357）
//   ② 右の ⋯ を押すと「区間を直す」「ループに追加」のメニュー
//   ③ 区間を直す: ループを作るのと同じカード（見出し「解説のループを直す」・今のリンクの区間と名前）→ 保存で押したリンク1つだけが変わる
//      （data-sec・data-end・時刻と名前の文字・印 data-op-ed）。メモのほかは1文字も同じ・ループには何も書かない
//   ④ 元に戻すで直す前のメモと1文字も同じに戻る
//   ⑤ 直したリンクは、開いたときのまとめ直し（_opusMergeLoops）で区間を書き換えない
//   ⑥ ループに追加: 同じカード（ループを作る）→ ループが1件・元のリンクの区間を srcA/srcB に残す・メモは変わらない
//   ⑦ 追加したリンクにだけ「LOOP」の印（<style> で付ける・メモの中身には何も入らない）
//   ⑧ Notes のテーマの解説ノートも同じ（v53.336）: 直した区間はそのブロックの loopEd にだけ入る・元に戻す・ループに追加・印
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 90秒で打ち切り'); process.exit(3); }, 90000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8317;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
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
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 600) : '')); if (!ok) fail++; };
const errs = [];
const pg = await ctx.newPage();
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.dismiss().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.waitForFunction(() => window.videos && window.openVPanel && window.wkDrills && window.vpOpusLoopEdit, null, { timeout: 15000 });
const ID = 'AAAAAAAAAAA';
const CH = (a, b, n) => `<a class="ts-link ts-loop op-chip" contenteditable="false" data-sec="${a}" data-end="${b}"><b>${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}–${Math.floor(b / 60)}:${String(b % 60).padStart(2, '0')}</b> <span>${n}</span></a>`;
const ORIG = '<div>自分のメモ</div><div class="op-note" data-opus="F1" data-opus-vid="' + ID + '" data-opus-fp="x"><div class="op-h1">耐えられたら返す</div>'
  + '<div class="op-sec"><div class="op-h2">膝を入れる</div><div class="op-p">本文です。</div><div class="op-chips">' + CH(10, 25, '膝を入れる') + CH(40, 60, '後ろへ返す') + '</div></div></div><div>最後の行</div>';
await pg.evaluate(({ id, orig }) => {
  window.videos.length = 0;
  window.videos.push({ id, ytId: id, pt: 'youtube', title: 'テスト動画', duration: 300, tb: [], cat: [], pos: [], tags: [], memo: orig, bookmarks: [] });
  window.debounceSave = () => {}; window.wkSaveNow = async () => true;
  window.__undo = null; const tu = window.toastUndo; window.toastUndo = (m, f, l) => { window.__undo = f; window.__undoMsg = m; tu?.(m, f, l); };
}, { id: ID, orig: ORIG });
await pg.evaluate(id => window.openVPanel(id), ID);
await pg.waitForSelector('#vp-memo-' + ID + '.vp-memo-sumui', { timeout: 8000 });
await pg.waitForTimeout(400);
// パートは閉じて始まる（v53.285）ので、見出しの左を押して開く
{ const h = await pg.evaluate(id => { const r = document.querySelector('#vp-memo-' + id + ' .op-h2').getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2 }; }, ID);
  await pg.evaluate(id => document.querySelector('#vp-memo-' + id + ' .op-h2').scrollIntoView({ block: 'center' }), ID);
  const h2 = await pg.evaluate(id => { const r = document.querySelector('#vp-memo-' + id + ' .op-h2').getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2 }; }, ID);
  await pg.mouse.click(h2.x + 10, h2.y); await pg.waitForTimeout(300);
  await pg.evaluate(id => document.querySelector('#vp-memo-' + id + ' .op-chips').scrollIntoView({ block: 'center' }), ID); await pg.waitForTimeout(150); }
const memo = () => pg.evaluate(id => window.videos.find(v => v.id === id).memo, ID);
const memo0 = await memo();
const chipBox = i => pg.evaluate(({ id, i }) => { const r = document.querySelectorAll('#vp-memo-' + id + ' .op-note a.op-chip.ts-loop')[i].getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right }; }, { id: ID, i });

// ①
{ const c = await chipBox(0); await pg.mouse.click(c.x + c.w / 2 - 10, c.y + c.h / 2); await pg.waitForTimeout(200);
  const st = await pg.evaluate(() => ({ pop: !!document.getElementById('memo-act-pop'), ls: window._vpDrillKit?.loopState?.() || {} }));
  ck('① 真ん中を押すと区間をくり返す（メニューは出ない）', !st.pop && st.ls.on && Math.abs(st.ls.a - 10) < 0.5 && Math.abs(st.ls.b - 25) < 0.5, st);
  // ①b 何度押しても切れない・くり返しているリンクだけに色・やめるのは「🔁 ON」の行（v53.357）
  const look = () => pg.evaluate(id => ({ bg: [...document.querySelectorAll('#vp-memo-' + id + ' .op-note a.op-chip.ts-loop')].map(e => getComputedStyle(e).backgroundColor), on: !!window._vpDrillKit.loopState().on, bar: !!document.querySelector('.ab-status-on') }), ID);
  const GR = 'rgb(29, 122, 74)', mx = c.x + c.w / 2 - 10, my = c.y + c.h / 2;
  await pg.mouse.move(5, 5);
  const l1 = await look();
  await pg.mouse.click(mx, my); await pg.waitForTimeout(150); const l2 = await look();
  await pg.mouse.dblclick(mx, my); await pg.waitForTimeout(150); const l3 = await look();
  ck('①b もう一度押しても・素早く2回押しても、くり返しは切れない', l1.on && l2.on && l3.on && l3.bar, { l1, l2, l3 });
  ck('①b くり返しているリンクだけに色が付く（メモの中身は変わらない）', [l1, l2, l3].every(l => l.bg[0] === GR && l.bg[1] !== GR) && (await memo()) === memo0
    && !(await pg.evaluate(id => document.getElementById('vp-memo-' + id).innerHTML.includes('1d7a4a'), ID)), l1);
  await pg.click('.ab-status-on'); await pg.waitForTimeout(150); const l4 = await look();
  ck('①b 「🔁 ON」の行を押すとやめる・色も消える', !l4.on && !l4.bar && l4.bg.every(x => x !== GR), l4);
  await pg.evaluate(() => window._vpDrillKit?.loopStop?.()); }
// ②
const openMenu = async i => { const c = await chipBox(i); await pg.mouse.click(c.r - 10, c.y + c.h / 2); await pg.waitForTimeout(200);
  return pg.evaluate(() => [...document.querySelectorAll('#memo-act-pop button')].map(b => b.dataset.a)); };
{ const m = await openMenu(0); ck('② 右の ⋯ で「区間を直す」「ループに追加」', JSON.stringify(m) === '["edit","add"]', m);
  const v = await pg.evaluate(id => getComputedStyle(document.querySelector('#vp-memo-' + id + ' .op-note a.op-chip.ts-loop'), '::after').content, ID);
  ck('② ⋯ は ::after（メモの中身に何も足さない）', v === '"⋯"' && (await memo()) === memo0, v); }
// ③
await pg.click('#memo-act-pop button[data-a="edit"]'); await pg.waitForTimeout(250);
{ const c = await pg.evaluate(() => ({ hd: document.querySelector('#vp-drill-slot .dr-card-hd')?.textContent || '', nm: document.getElementById('vp-drill-name')?.value, a: document.getElementById('vp-drill-a')?.textContent, b: document.getElementById('vp-drill-b')?.textContent, save: document.querySelector('#vp-drill-slot .dr-save')?.textContent, skip: document.querySelectorAll('#vp-drill-slot .ab-skip-btn').length }));
  ck('③ ループを作るのと同じカード（見出し「解説のループを直す」・今の区間と名前・± の列）', /解説のループを直す/.test(c.hd) && c.nm === '膝を入れる' && c.a === '0:10' && c.b === '0:25' && c.save === '保存' && c.skip === 20, c); }
await pg.evaluate(() => { window.wkDrillNudge('b', 3); window.wkDrillNudge('a', -1); });
await pg.fill('#vp-drill-name', '膝を深く入れる');
await pg.click('#vp-drill-slot .dr-save'); await pg.waitForTimeout(250);
const memo1 = await memo();
{ const want = memo0.replace(CH(10, 25, '膝を入れる'), '<a class="ts-link ts-loop op-chip" contenteditable="false" data-sec="9" data-end="28" data-op-ed="1"><b>0:09–0:28</b> <span>膝を深く入れる</span></a>');
  ck('③ 保存で押したリンク1つだけ変わる・メモのほかは1文字も同じ', memo1 === want, { memo1, want });
  const dn = await pg.evaluate(() => window.wkDrills.list().length);
  ck('③ ループには何も書かない', dn === 0, dn);
  const dom = await pg.evaluate(id => document.getElementById('vp-memo-' + id).innerHTML === window.videos.find(v => v.id === id).memo, ID);
  ck('③ 画面のメモも同じ中身', dom);
  const c = await chipBox(0); await pg.mouse.click(c.x + 20, c.y + c.h / 2); await pg.waitForTimeout(150);
  const ls = await pg.evaluate(() => window._vpDrillKit?.loopState?.() || {});
  ck('③ 直したリンクを押すと新しい区間をくり返す', ls.on && Math.abs(ls.a - 9) < 0.5 && Math.abs(ls.b - 28) < 0.5, ls);
  await pg.evaluate(() => window._vpDrillKit?.loopStop?.()); }
// ④
await pg.evaluate(() => window.__undo && window.__undo()); await pg.waitForTimeout(150);
ck('④ 元に戻すで直す前のメモと1文字も同じ', (await memo()) === memo0);
// ⑤
{ const r = await pg.evaluate(() => {
    const box = document.createElement('div');
    const ch = (a, b, n, ed) => `<a class="ts-link ts-loop op-chip" data-sec="${a}" data-end="${b}"${ed ? ' data-op-ed="1"' : ''}><b>x</b> <span>${n}</span></a>`;
    box.innerHTML = `<div class="op-note" data-opus="F1"><div class="op-sec"><div class="op-chips">${ch(30, 45, 'A', 1)}${ch(48, 60, 'B')}</div></div></div>`;
    window._vpOpusKit.merge(box);
    return [...box.querySelectorAll('a')].map(a => a.dataset.sec + '-' + a.dataset.end);
  });
  ck('⑤ 直したリンクはまとめ直しで区間を書き換えない', JSON.stringify(r) === '["30-45","48-60"]', r); }
// ⑥
{ const m = await openMenu(1); ck('⑥ 2つ目のリンクにも ⋯', m.includes('add'), m); }
await pg.click('#memo-act-pop button[data-a="add"]'); await pg.waitForTimeout(250);
{ const c = await pg.evaluate(() => ({ hd: document.querySelector('#vp-drill-slot .dr-card-hd')?.textContent || '', nm: document.getElementById('vp-drill-name')?.value, save: document.querySelector('#vp-drill-slot .dr-save')?.textContent }));
  ck('⑥ ループを作るカード（名前はリンクの名前）', /ループを作る/.test(c.hd) && c.nm === '後ろへ返す' && c.save === 'ループに保存', c); }
await pg.click('#vp-drill-slot .dr-save'); await pg.waitForTimeout(300);
{ const ds = await pg.evaluate(() => window.wkDrills.list().map(d => ({ vid: d.vid, a: d.a, b: d.b, t: d.title, sa: d.srcA, sb: d.srcB })));
  ck('⑥ ループが1件・元のリンクの区間を残す', ds.length === 1 && ds[0].vid === ID && ds[0].a === 40 && ds[0].b === 60 && ds[0].sa === 40 && ds[0].sb === 60 && ds[0].t === '後ろへ返す', ds);
  ck('⑥ メモは変わらない', (await memo()) === memo0); }
// ⑦
{ const r = await pg.evaluate(id => { const cs = document.querySelectorAll('#vp-memo-' + id + ' .op-note a.op-chip.ts-loop'); return [...cs].map(c => getComputedStyle(c, '::before').content); }, ID);
  ck('⑦ 追加したリンクにだけ LOOP の印', r[0] !== '"LOOP"' && r[1] === '"LOOP"', r);
  ck('⑦ 印はメモの中身に入らない', !/LOOP/.test(await memo())); }
// ⑨ メモにループのリンクを新しく入れる（v53.340・オーナー「ループのリンクを入れる機能を作って」）:
//   Memo の見出しの ↻ → ループを作るのと同じカード → 保存でカーソルの位置にリンク。ループには書かない・やめたら何も変えない
{ const caret = (sel, atEnd) => pg.evaluate(({ id, sel }) => {
    window.vpMemoEdit(id, true);
    const el = document.querySelector(sel.startsWith('>') ? '#vp-memo-' + id + ' ' + sel : '#vp-memo-' + id + ' ' + sel); const t = [...el.childNodes].find(n => n.nodeType === 3);
    const r = document.createRange(); r.setStart(t, t.length); r.collapse(true);
    document.getElementById('vp-memo-' + id).focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, { id: ID, sel });
  const btnOk = await pg.evaluate(id => !!document.getElementById('vp-loop-btn-' + id), ID);
  ck('⑨ Memo の見出しに ↻ のボタン', btnOk);
  const mBefore = await memo(), dBefore = await pg.evaluate(() => window.wkDrills.list().length);
  // やめる
  await caret('.op-p'); await pg.click('#vp-loop-btn-' + ID); await pg.waitForTimeout(200);
  const hd = await pg.evaluate(() => document.querySelector('#vp-drill-slot .dr-card-hd')?.textContent || '');
  ck('⑨ ループを作るのと同じカード（見出し「メモにループのリンクを入れる」）', /メモにループのリンクを入れる/.test(hd), hd);
  await pg.evaluate(() => window.wkDrillCancel()); await pg.waitForTimeout(150);
  ck('⑨ やめたらメモは1文字も変わらない', (await memo()) === mBefore);
  // 解説ノートの段落の中へ
  await caret('.op-p'); await pg.click('#vp-loop-btn-' + ID); await pg.waitForTimeout(200);
  await pg.evaluate(() => { window.wkDrillNudge('a', 30); window.wkDrillNudge('b', 60); }); await pg.fill('#vp-drill-name', '自分で足した');
  const ab = await pg.evaluate(() => [document.getElementById('vp-drill-a').textContent, document.getElementById('vp-drill-b').textContent]);
  await pg.click('#vp-drill-slot .dr-save'); await pg.waitForTimeout(250);
  const m1 = await memo();
  const r1 = await pg.evaluate(id => { const box = document.createElement('div'); box.innerHTML = window.videos.find(v => v.id === id).memo;
    const a = box.querySelector('.op-p a.ts-loop'); return a && { cls: a.className, sec: a.dataset.sec, end: a.dataset.end, ed: a.dataset.opEd, txt: a.textContent, before: a.previousSibling?.previousSibling?.textContent || a.parentNode.firstChild.textContent }; }, ID);
  ck('⑨ 段落の中のカーソルの位置に、ほかのループのリンクと同じ形で入る（手で直した印つき）',
    r1 && /op-chip/.test(r1.cls) && r1.ed === '1' && r1.txt === `${ab[0]}–${ab[1]} 自分で足した` && /本文です。/.test(r1.before), { r1, ab });
  const strip = h => h.replace(/ ?<a class="ts-link ts-loop op-chip"[^>]*data-op-ed="1"[^>]*>.*?<\/a> ?/, '');
  ck('⑨ メモのほかは1文字も同じ', strip(m1) === mBefore, { m1 });
  ck('⑨ ループ（Picks）には書かない', (await pg.evaluate(() => window.wkDrills.list().length)) === dBefore);
  { await pg.evaluate(id => window.vpMemoEdit(id, false), ID); await pg.waitForTimeout(150);
    const box = await pg.evaluate(id => { const a = document.querySelector('#vp-memo-' + id + ' .op-p a.ts-loop'); a.scrollIntoView({ block: 'center' }); const r = a.getBoundingClientRect(); return { x: r.left + 15, y: r.top + r.height / 2, sec: +a.dataset.sec, end: +a.dataset.end }; }, ID);
    await pg.mouse.click(box.x, box.y); await pg.waitForTimeout(150);
    const ls = await pg.evaluate(() => window._vpDrillKit?.loopState?.() || {});
    ck('⑨ 入れたリンクを押すとその区間をくり返す', ls.on && Math.abs(ls.a - box.sec) < 0.5 && Math.abs(ls.b - box.end) < 0.5, { ls, box });
    await pg.evaluate(() => window._vpDrillKit?.loopStop?.()); }
  // 解説ノートの外（自分のメモ）へ
  const mMid = await memo();
  await caret('> div:first-child'); await pg.click('#vp-loop-btn-' + ID); await pg.waitForTimeout(200);
  await pg.evaluate(() => { window.wkDrillNudge('a', 60); window.wkDrillNudge('b', 90); });
  await pg.click('#vp-drill-slot .dr-save'); await pg.waitForTimeout(250);
  const r2 = await pg.evaluate(id => { const box = document.createElement('div'); box.innerHTML = window.videos.find(v => v.id === id).memo;
    const a = box.firstElementChild.querySelector('a.ts-loop'); return a && { cls: a.className, txt: a.textContent, ed: a.dataset.opEd || null }; }, ID);
  ck('⑨ 解説ノートの外では ↻ 時刻 のふつうのループのリンク（名前を付けなければ時刻だけ）', r2 && r2.cls === 'ts-link ts-loop' && /^↻ \d+:\d{2}–\d+:\d{2}$/.test(r2.txt) && !r2.ed, r2);
  ck('⑨ 解説ノートの中は前のまま', (await memo()).includes(mMid.slice(mMid.indexOf('<div class="op-note"'), mMid.indexOf('<div>最後の行</div>'))));
  await pg.evaluate(id => window.vpMemoEdit(id, false), ID);
}
// ⑦b 区間を直してからでも、元のリンクから作ったループなら印が残る（srcA/srcB）
// ⑧ Notes のテーマの解説ノート（v53.336）: 同じ ⋯・同じカード。直した区間はそのブロックの loopEd にだけ入る
await pg.evaluate(() => window.closeVPanel?.());
const NID = await pg.evaluate(id => {
  const n = window._notesCreateNote({ name: 'テーマのノート', blocks: [{ type: 'text', content: 'そのまま' }, { type: 'opus', fid: 'F9', theme: 'テーマ', tracks: [{ n: 1, vid: id, title: 'テスト動画', dur: 300 }],
    note: { title: '題', sections: [{ name: 'パート', body: '本文。', clips: [['1', '0:10', '0:25', '膝を入れる'], ['1', '2:00', '2:20', '後ろへ返す']] }] } }] });
  window.switchTab?.('notes'); window._notesOpenNote(n.id || n); return n.id || n;
}, ID);
await pg.waitForSelector('#notesContent .op-theme a.op-chip[data-end]', { timeout: 8000 });
const blk = () => pg.evaluate(nid => { const n = window._notesGetRoot().find(x => x.id === nid); return JSON.stringify(n.blocks); }, NID);
const blk0 = await blk(), memoN0 = await memo();
const tChip = i => pg.evaluate(i => { const c = document.querySelectorAll('#notesContent .op-theme a.op-chip[data-end]')[i]; c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, t: c.textContent }; }, i);
{ const c = await tChip(0); await pg.mouse.click(c.r - 10, c.y + c.h / 2); await pg.waitForTimeout(200);
  const m = await pg.evaluate(() => [...document.querySelectorAll('#memo-act-pop button')].map(b => b.dataset.a));
  ck('⑧ ノートのリンクの右の ⋯ で同じメニュー', JSON.stringify(m) === '["edit","add"]', m); }
await pg.click('#memo-act-pop button[data-a="edit"]');
await pg.waitForFunction(id => window.openVPanelId === id && document.querySelector('#vp-drill-slot .dr-card'), ID, { timeout: 10000 });
{ const c = await pg.evaluate(() => ({ hd: document.querySelector('#vp-drill-slot .dr-card-hd')?.textContent || '', nm: document.getElementById('vp-drill-name')?.value, a: document.getElementById('vp-drill-a')?.textContent, b: document.getElementById('vp-drill-b')?.textContent }));
  ck('⑧ 動画パネルを開いて同じカード（解説のループを直す・今の区間と名前）', /解説のループを直す/.test(c.hd) && c.nm === '膝を入れる' && c.a === '0:10' && c.b === '0:25', c); }
await pg.evaluate(() => window.wkDrillNudge('b', 3));
await pg.fill('#vp-drill-name', '膝を深く');
await pg.click('#vp-drill-slot .dr-save'); await pg.waitForTimeout(250);
{ const b1 = JSON.parse(await blk()), o = b1[1].loopEd || {};
  const want = JSON.parse(blk0); want[1].loopEd = o;
  ck('⑧ 書くのはそのブロックの loopEd の1件だけ（区間・名前）・ほかのブロック・本文はそのまま', JSON.stringify(b1) === JSON.stringify(want) && Object.keys(o).length === 1 && o[ID + '|10|25'] && o[ID + '|10|25'].a === 10 && o[ID + '|10|25'].b === 28 && o[ID + '|10|25'].t === '膝を深く', o);
  ck('⑧ メモ・ループは変わらない', (await memo()) === memoN0 && (await pg.evaluate(() => window.wkDrills.list().length)) === 1); }
{ const still = await pg.evaluate(async () => { window.closeVPanel?.(); await new Promise(r => setTimeout(r, 400)); const el = document.querySelector('#notesContent .op-theme'); return !!(el && el.offsetParent); });
  ck('⑧ 動画パネルを閉じるとノートがそのまま見える', still); }
{ const c = await tChip(0); ck('⑧ ノートのリンクは直した区間と名前で出る', /0:10–0:28/.test(c.t) && /膝を深く/.test(c.t), c.t); }
await pg.evaluate(() => window.__undo && window.__undo()); await pg.waitForTimeout(200);
ck('⑧ 元に戻すでブロックが直す前と1文字も同じ', (await blk()) === blk0);
{ const c = await tChip(1); await pg.mouse.click(c.r - 10, c.y + c.h / 2); await pg.waitForTimeout(200); }
await pg.click('#memo-act-pop button[data-a="add"]');
await pg.waitForFunction(id => window.openVPanelId === id && document.querySelector('#vp-drill-slot .dr-card'), ID, { timeout: 10000 });
await pg.click('#vp-drill-slot .dr-save'); await pg.waitForTimeout(300);
{ const ds = await pg.evaluate(() => window.wkDrills.list().map(d => [d.a, d.b, d.srcA, d.srcB, d.title]));
  ck('⑧ ループに追加: 1件増え、元のリンクの区間が残る・ノートは変わらない', ds.length === 2 && ds.some(d => d[0] === 120 && d[1] === 140 && d[2] === 120 && d[3] === 140 && /^後ろへ返す/.test(d[4])) && (await blk()) === blk0, ds); }
{ const still = await pg.evaluate(async () => { window.closeVPanel?.(); await new Promise(r => setTimeout(r, 400)); const el = document.querySelector('#notesContent .op-theme'); return !!(el && el.offsetParent); });
  ck('⑧ 動画パネルを閉じるとノートがそのまま見える', still); }
{ const r = await pg.evaluate(() => [...document.querySelectorAll('#notesContent .op-theme a.op-chip[data-end]')].map(c => getComputedStyle(c, '::before').content));
  ck('⑧ 追加したリンクにだけ LOOP の印', r[0] !== '"LOOP"' && r[1] === '"LOOP"', r); }
if (process.env.SHOT) { const dir = process.env.SHOT; fs.mkdirSync(dir, { recursive: true });
  const c = await chipBox(0); await pg.screenshot({ path: path.join(dir, 'oploop-chips.png'), clip: { x: Math.max(0, c.x - 40), y: Math.max(0, c.y - 80), width: 520, height: 160 } });
  await openMenu(1); await pg.screenshot({ path: path.join(dir, 'oploop-menu.png') }); }
ck('エラーが出ない', errs.length === 0, errs);
await b.close(); srv.close();
console.log(fail ? `✗ ${fail} 件` : '✓ すべて通りました');
process.exit(fail ? 1 : 0);
