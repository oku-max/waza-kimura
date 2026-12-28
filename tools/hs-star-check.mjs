// 見出しの★（v53.350・オーナーだけ）: メモの要約・解説ノート（Opus）のパート・Notes のテーマのノートの見出しに ★1〜3。保存は drills の hstars（メモ・ノートには書かない）・★ Picks に出る・メモの「▾ 表示」の ★だけ
// 使い方: node tools/hs-star-check.mjs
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
await ctx.addInitScript(() => { localStorage.setItem('wk_vpTabs', JSON.stringify({ l: 'bm', r: 'memo', p: 'memo' })); });   // 縦向きはメモのタブを開いて確かめる（v53.349 からタブ）
await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now())); });
await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now())); });
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.accept().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (!ok && d !== undefined ? '  → ' + JSON.stringify(d).slice(0, 600) : '')); if (!ok) fail++; };
const ID = 'AAAAAAAAAAA', M = '#vp-memo-' + ID;
await pg.waitForFunction(() => typeof window.openVPanel === 'function' && window.wkHsId);
await pg.evaluate((ID) => {
  const ts = s => `<a class="ts-link" contenteditable="false" data-sec="${s}">▶ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</a>`;
  const memo = '<div>前から書いてあるメモ</div>'
    + `<div class="memo-sum-t">✂️ 要約　前半</div>`
    + `<div class="memo-sum-ch"><span class="memo-sum-no" contenteditable="false">1</span>姿勢${ts(120)}</div>`
    + `<div class="memo-sum-it">${ts(130)}&nbsp;背中を丸める</div>`
    + `<div class="memo-sum-ch"><span class="memo-sum-no" contenteditable="false">2</span>腕の角度${ts(300)}</div>`
    + `<div class="memo-sum-it">${ts(320)}&nbsp;手首を返す</div>`
    + `<div class="op-note" data-opus="F1" data-opus-vid="${ID}"><div class="op-h1">解説</div>`
    + `<div class="op-sec"><div class="op-h2">ラッソー：足を掛ける</div><div class="op-p">本文</div><div class="op-chips"><a class="ts-link ts-loop op-chip" contenteditable="false" data-sec="600" data-end="660">↻ 10:00–11:00</a></div></div>`
    + `<div class="op-sec"><div class="op-h2">時刻の無い見出し</div><div class="op-p">本文2</div></div></div>`
    + '<div>手で書いたメモ</div>';
  window.videos.length = 0;
  window.videos.push({ id: ID, ytId: ID, pt:'youtube', title:'教則A', duration: 1200, tb:[], cat:[], pos:[], tags:[], memo, bookmarks:[{time:120,label:'姿勢'},{time:300,label:'腕の角度'}] });
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  window.__push = []; window._drillPush = (k, id, e) => window.__push.push([k, id, JSON.parse(JSON.stringify(e))]);
  window.__owner = true; window.wkIsOwner = () => window.__owner;
  window.openVPanel(ID);
}, ID);
await pg.waitForSelector(M); await pg.waitForTimeout(1500);
const M0 = await pg.evaluate(() => window.videos[0].memo);
const H0 = await pg.evaluate(M => document.querySelector(M).innerHTML.replace(/ style=""/g, ''), M);
const stars = () => pg.evaluate(() => [...document.querySelectorAll('.memo-hs')].map(b => b.textContent));
let s = await stars();
ck('① オーナーには見出しに ☆（要約の見出し2つ・解説ノートの時刻のあるパート1つ＝3つ。時刻の無い見出しには出ない）', s.join(',') === '☆,☆,☆', s);
// 解説ノートのパートは最初閉じている題の中…題は開いている・パートの見出しは見えるはず
await pg.evaluate(() => { document.querySelectorAll('.memo-hs').length; });
const all = await pg.evaluate(() => [...document.querySelectorAll('.memo-hs')].length);
const click = async i => { const r = await pg.evaluate(i => { const b = document.querySelectorAll('.memo-hs')[i]; b.scrollIntoView({ block: 'center' }); const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; }, i); await pg.mouse.click(r.x, r.y); await pg.waitForTimeout(200); };
const opn = await pg.evaluate(() => [...document.querySelectorAll('.memo-hs')].length);
ck('①b 解説ノートの見出しにも ☆（計3つ）', opn === 3, { opn, s });
// ② 押すたびに 1→2→3→外す
await pg.evaluate(() => { window.__saves = 0; });
await click(0); let a1 = await stars();
await click(0); let a2 = await stars();
await click(0); let a3 = await stars();
await click(0); let a4 = await stars();
const pushes = await pg.evaluate(() => window.__push.map(x => [x[0], x[2].star || (x[2].del ? 'del' : '')]));
ck('② 押すたびに ★1 → ★★ → ★★★ → ☆（クラウドへは hstars の1件だけ・外すと del の印）',
  a1[0] === '★' && a2[0] === '★★' && a3[0] === '★★★' && a4[0] === '☆' && pushes.map(p => p.join(':')).join(',') === 'hstars:1,hstars:2,hstars:3,hstars:del', { a1, a2, a3, a4, pushes });
const m2 = await pg.evaluate(M => ({ memo: window.videos[0].memo, html: document.querySelector(M).innerHTML.replace(/ style=""/g, ''), saves: window.__saves }), M);
ck('③ メモの中身・保存は1文字も変わらない（★はメモの外）', m2.memo === M0 && m2.html === H0 && m2.saves === 0, { saves: m2.saves, same: m2.html === H0 });
// ④ Picks に出る
await click(1); await click(1);   // 腕の角度 ★2
await click(2);                     // ラッソー ★1
const pk = await pg.evaluate(() => (window.wkDrills.picks() || []).filter(d => d.hs).map(d => [d.title, d.a, d.b, d.star].join('|')).sort());
ck('④ ★ Picks の一覧に、見出しの名前・区間・★の数で出る', pk.join(',') === 'ラッソー：足を掛ける|600|660|1,腕の角度|300|1200|2', pk);
const it = await pg.evaluate(() => { const d = window.wkDrills.picks().find(x => x.hs); const r = window.wkDrills.item(d.id); return !!r && r.kind === 'star'; });
ck('④b id から引ける（Picks で開く・リストに入れるときと同じ道）', it, it);
// ⑤ ★だけ
await pg.evaluate(() => window.wkMemoFoldLevel('star')); await pg.waitForTimeout(300);
const vis = await pg.evaluate(M => { const el = document.querySelector(M); const v = e => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  return { ch: [...el.querySelectorAll(':scope > .memo-sum-ch')].map(e => v(e) ? e.textContent.slice(1, 5) : '-'), sec: [...el.querySelectorAll('.op-sec')].map(e => v(e) ? 'o' : '-'), it: [...el.querySelectorAll(':scope > .memo-sum-it')].map(e => v(e) ? 'o' : '-') }; }, M);
ck('⑤ 「▾ 表示」の ★だけ: ★の見出しだけが開いて出る（★の無い見出しは隠れる）', vis.ch.join() === '-,腕の角度' && vis.sec.join() === 'o,-' && vis.it.join() === '-,o', vis);
await pg.evaluate(() => { document.querySelector('.vp-memo-foldall button')?.click(); }); await pg.waitForTimeout(200);
const menu = await pg.evaluate(() => [...document.querySelectorAll('#vp-memo-foldall-pop button')].map(b => b.dataset.lv));
ck('⑤b メニューに「★だけ」がある', menu.includes('star'), menu);
await pg.evaluate(() => { document.querySelector('.vp-memo-foldall button')?.click(); window.wkMemoFoldLevel('head'); }); await pg.waitForTimeout(200);
// ⑥ Notes のテーマのノート
const nt = await pg.evaluate(ID => {
  const box = document.createElement('div'); box.id = 'tnote'; document.body.appendChild(box);
  box.innerHTML = window._opusThemeHtml({ fid: 'FT1', tracks: [{ n: 1, vid: ID, title: '教則A', dur: 1200, ranges: [] }], note: { form: 'scene', title: 'T', sections: [{ name: 'ニーシールド', body: 'x', clips: [['1', '1:00', '1:40']] }] } });
  const b = box.querySelector('button.op-hs'); if (!b) return { none: true };
  b.click(); const t1 = b.dataset.s; b.click(); const t2 = b.dataset.s; const txt = box.querySelector('.op-h2').textContent;
  const d = window.wkDrills.picks().find(x => x.hs && x.title === 'ニーシールド');
  return { t1, t2, txt, d: d && [d.a, d.b, d.star].join('|') };
}, ID);
ck('⑥ Notes のテーマのノートの見出しにも ☆・押すと ★→★★・Picks に出る・見出しの文字（目次）に★が混ざらない', nt.t1 === '★' && nt.t2 === '★★' && nt.d === '60|100|2' && nt.txt === 'ニーシールド', nt);
// ⑦ オーナーでなければ出ない
await pg.evaluate(() => { window.__owner = false; window.wkMemoSumRepaint(); }); await pg.waitForTimeout(200);
const no = await pg.evaluate(() => ({ n: document.querySelectorAll('.memo-hs').length, t: window._opusThemeHtml({ fid: 'FT1', tracks: [{ n: 1, vid: 'AAAAAAAAAAA', dur: 1200 }], note: { form: 'scene', sections: [{ name: 'x', clips: [['1', '1:00', '1:40']] }] } }).includes('op-hs') }));
ck('⑦ オーナーでなければ ☆ を出さない', no.n === 0 && !no.t, no);
// ⑧ ほかの端末から届く（_drillApplyRemote）
await pg.evaluate(() => { window.__owner = true; }); 
const rm = await pg.evaluate(() => { const id = window.wkHsId('m|AAAAAAAAAAA|C|120|姿勢');
  window._drillApplyRemote({ items: {}, menus: {}, conf: {}, hstars: { [id]: { id, vid: 'AAAAAAAAAAA', a: 120, b: 300, star: 3, title: '姿勢', at: Date.now() + 99999 } } }, null, false);
  return window.wkHsGet(id); });
await pg.waitForTimeout(250);
const s8 = await stars();
ck('⑧ ほかの端末で付けた★が届いて画面に出る', rm === 3 && s8[0] === '★★★', { rm, s8 });
ck('ページのエラーが無い', !errs.length, errs);
await b.close(); srv.close();
console.log(fail ? `✗ ${fail} 件` : '✓ すべて通過'); process.exit(fail ? 1 : 0);
