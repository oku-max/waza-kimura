// v53.199: 要約の窓と「さらにくわしく」は無くした（AI はメモに書かない）。前の版で入った要約・くわしくの表示（開閉・印・追いかけ）だけを見る。下の説明のうち AI に頼む所は昔の記録
// ═══ メモの要約: 開閉・⋯（さらにくわしく／ドリルにする）（v53.001・オーナー決定 mock-memo-actions.html: A ⋯ / X すぐ下 / 見出しは閉じている） ═══
// 使い方: node tools/memo-sum-ui-check.mjs   （SHOT=ディレクトリ で画面を撮る）
// 本物の index.html で（AI の返事は偽物・字幕は窓口 _vpSumKit の差し替え）:
//   ① 開いた時点で、ブックマークの見出し（.memo-sum-ch）は閉じていて行が隠れる・題と手書きのメモは見える
//   ② ▾ で見出しを開閉・題の ▾ で要約全体を開閉。押してもメモの中身（DOM・v.memo）は1文字も変わらず、保存も呼ばない・入力に入らない
//   ③ 見出しの ⋯ →「ドリルにする」はブックマークの行の DRILL と同じ（wkDrillFromBm・同じブックマーク）
//   ④ 行の ⋯ →「ドリルにする」は 行の時刻〜次の行の時刻 で今のドリルのカード。動画のデータは変えない
//   ⑤ 行の ⋯ →「さらにくわしく」は今の ✨要約 の窓を「時刻を指定」・範囲入りで開き、AI に送るのはその範囲の字幕だけ。
//      できたものはその行のすぐ下（一段下げ・開いた状態）。前のメモの文字は1文字も変えない（入れた分を除くと元と同じ）
//   ⑥ 見出しの「さらにくわしく」はその見出しのすぐ下・くわしくの行からさらにくわしく（もう一段下）・くわしくの見出しも開閉できる
//   ⑦ 保存されたメモに開閉の印（クラス・display）が混ざらない
//   ⑧ スマホ幅（390px）で横にはみ出さず、⋯ のメニューが画面の中に出る
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 90秒で打ち切り'); process.exit(3); }, 90000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8248;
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
// v53.199: 要約の窓と「さらにくわしく」は無くした（オーナー決定「今後 AI にはメモには一切触らせない」）。
// ここで見るのは、前の版で入った要約・くわしく（メモに残っている）の開閉・再生中の印・追いかけが今までどおりなこと。
// 前の版が入れていたのと同じ形を、メモに直接入れて確かめる（AI は呼ばない）。
let aiCalls = 0;
await pg.route('**/api/ai-summary', async r => { aiCalls++; r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (!ok && d !== undefined ? '  → ' + JSON.stringify(d).slice(0, 500) : '')); if (!ok) fail++; };
const SHOT = process.env.SHOT; const shot = async n => { if (SHOT) await pg.screenshot({ path: path.join(SHOT, n + '.png') }); };
const ID = 'AAAAAAAAAAA', M = '#vp-memo-' + ID;
await pg.evaluate((ID) => {
  const ts = s => `<a class="ts-link" contenteditable="false" data-sec="${s}">▶ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</a>`;
  const memo = '<div>前から書いてあるメモ</div>'
    + `<div class="memo-sum-t">✂️ 要約　前半<span class="memo-sum-rg">2:00–10:00 · 1か所 · 合計 8分</span></div>`
    + `<div class="memo-sum-ch"><span class="memo-sum-no" contenteditable="false">1</span>姿勢${ts(120)}</div>`
    + `<div class="memo-sum-it">${ts(130)}&nbsp;背中を丸める</div><div class="memo-sum-it">${ts(200)}&nbsp;肘を締める</div>`
    + `<div class="memo-sum-ch"><span class="memo-sum-no" contenteditable="false">2</span>腕の角度${ts(300)}</div>`
    + `<div class="memo-sum-it">${ts(320)}&nbsp;手首を返す</div><div class="memo-sum-it">${ts(400)}&nbsp;肘を床に</div><div class="memo-sum-it">${ts(500)}&nbsp;脇を開けない</div>`
    + '<div>手で書いたメモ</div>';
  window.videos.length = 0;
  window.videos.push({ id: ID, ytId: ID, pt:'youtube', title:'教則A', duration: 1200, tb:[], cat:[], pos:[], tags:[], memo,
    bookmarks:[{time:0,label:'イントロ'},{time:120,label:'姿勢'},{time:300,label:'腕の角度'},{time:600,label:'移行'},{time:900,label:'仕上げ'}] });
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  window._firebaseCurrentUser = () => ({ uid:'u1', getIdToken: async () => 'tok' });
  window.openVPanel(ID);
}, ID);
await pg.waitForSelector(M);
await pg.waitForTimeout(300);
await pg.evaluate(() => { window.__saves = 0; });
const M0 = await pg.evaluate(() => window.videos[0].memo);
await pg.waitForTimeout(1200);   // パネルを開いた後の遅れて走る描き直しが済んでから
await pg.evaluate(() => { window.__saves = 0; });
// 画面を撮ると（SHOT）Playwright が見えない文字カーソルを隠すために空の style="" を残すことがあるので、比べるときは除く
const H0 = await pg.evaluate((M) => document.querySelector(M).innerHTML.replace(/ style=""/g, ''), M);
const st = () => pg.evaluate((M) => {
  const el = document.querySelector(M), vis = e => getComputedStyle(e).display !== 'none';
  return { rows: [...el.children].map(e => (vis(e) ? '' : '-') + (e.className.replace('memo-sum-', '') || 'p') + (e.dataset.lv ? e.dataset.lv : '') + ':' + e.textContent.replace(/\s+/g, '').slice(0, 8)),
    html: el.innerHTML.replace(/ style=""/g, ''), memo: window.videos[0].memo, saves: window.__saves, focus: document.activeElement === el,
    bm: JSON.stringify(window.videos[0].bookmarks) };
}, M);
// 子要素の端（左の ▾／右の ⋯）を押す
const press = async (idx, side) => { const b = await pg.evaluate(([M, i]) => { const e = document.querySelector(M).children[i]; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top }; }, [M, idx]);
  await pg.mouse.click(side === 'L' ? b.l + 10 : b.r - 8, b.t + 10); await pg.waitForTimeout(120); };
const tsA = t => `<a class="ts-link" contenteditable="false" data-sec="${t}">▶ ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</a>`;
const itH = (t, tx, lv) => `<div class="memo-sum-it"${lv ? ` data-lv="${lv}"` : ''}>${tsA(t)}&nbsp;${tx}</div>`;
const dhH = (lv, label, rg) => `<div class="memo-sum-dh" data-lv="${lv}">🔍 くわしく${label ? '　' + label : ''}<span class="memo-sum-rg">${rg}</span></div>`;
// 前の版の「さらにくわしく」が入れたのと同じ形を、その行のすぐ下（idx が null なら最後）に入れる
const inject = async (idx, html) => { await pg.evaluate(([M, idx, html]) => { const el = document.querySelector(M);
  if (idx == null) el.insertAdjacentHTML('beforeend', html); else el.children[idx].insertAdjacentHTML('afterend', html);
  el.dispatchEvent(new Event('blur')); }, [M, idx, html]); await pg.waitForTimeout(250); };
const idxOf = (txt, cls) => pg.evaluate(([M, txt, cls]) => [...document.querySelector(M).children].findIndex(e => e.classList.contains(cls) && e.textContent.includes(txt)), [M, txt, cls]);

console.log('── ① 開いた時点 ──');
let s = await st();
const pat = a => new RegExp('^' + a.map(x => x.replace(/[|]/g, '\\|')).join('[^|]*\\|') + '[^|]*$');
ck('① 見出しは閉じて行が隠れる・題と手書きは見える', pat(['p:前から', 't:✂️要約', 'ch:1姿勢', '-it:▶2:10', '-it:▶3:20', 'ch:2腕の', '-it:▶5:20', '-it:▶6:40', '-it:▶8:20', 'p:手で']).test(s.rows.join('|')), s.rows);
await shot('1-open');
console.log('── ② 開閉 ──');
await press(await idxOf('姿勢', 'memo-sum-ch'), 'L');
s = await st();
ck('② ▾ で見出し1を開く（見出し2は閉じたまま）', /^p.*\|ch:1.*\|it:▶2:10.*\|it:▶3:20.*\|ch:2.*\|-it:▶5:20/.test(s.rows.join('|')), s.rows);
ck('② メモの中身・v.memo は変わらず、保存も呼ばない・入力に入らない', s.html === H0 && s.memo === M0 && s.saves === 0 && !s.focus, { saves: s.saves, focus: s.focus, same: s.html === H0 });
await press(1, 'L');
s = await st();
ck('② 題の ▾ で要約全体が隠れる（手書きは見える）', pat(['p:前から', 't:✂️要約', '-ch:1姿勢', '-it:▶2:10', '-it:▶3:20', '-ch:2腕の', '-it:▶5:20', '-it:▶6:40', '-it:▶8:20', 'p:手で']).test(s.rows.join('|')), s.rows);
await press(1, 'L');
ck('② もう一度で元どおり（見出し1は開いたまま）', (await st()).rows[3].startsWith('it:▶2:10'));
console.log('── ③ 見出しのドリル ──');
await pg.evaluate(() => { const o = window.wkDrillFromBm; window.__fromBm = []; window.wkDrillFromBm = (...a) => { window.__fromBm.push([a[0], a[1]]); return o(...a); }; });
await press(await idxOf('腕の角度', 'memo-sum-ch'), 'R');
const menu = await pg.evaluate(() => [...document.querySelectorAll('#memo-act-pop button')].map(b => b.textContent.replace(/\s+/g, ' ').trim()));
ck('③ 見出しの ⋯ でメニュー（再生・ループ。範囲はブックマークの区間 5:00–10:00。「さらにくわしく」は無い＝v53.199）', menu.length === 2 && /ここから再生 ?5:00/.test(menu[0]) && /ループにする ?5:00–10:00/.test(menu[1]), menu);
await shot('3-menu');
await pg.click('#memo-act-pop button[data-a="drill"]');
await pg.waitForTimeout(300);
const card1 = await pg.evaluate(() => (document.getElementById('vp-drill-slot')?.textContent.replace(/\s+/g, ' ') || '') + document.querySelector('#vp-drill-slot input')?.value);
ck('③ ブックマークの行の DRILL と同じ（wkDrillFromBm・腕の角度 = 2番）・カードが出る', JSON.stringify(await pg.evaluate(() => window.__fromBm)) === JSON.stringify([['AAAAAAAAAAA', 2]]) && /5:00/.test(card1) && /10:00/.test(card1), card1.slice(0, 200));
await pg.evaluate(() => window.wkDrillCancel());
console.log('── ④ 行のドリル ──');
await press(await idxOf('腕の角度', 'memo-sum-ch'), 'L');
await press(await idxOf('手首を返す', 'memo-sum-it'), 'R');
await pg.click('#memo-act-pop button[data-a="drill"]');
await pg.waitForTimeout(300);
const card2 = await pg.evaluate(() => document.getElementById('vp-drill-slot')?.textContent.replace(/\s+/g, ' ') || '');
const nm2 = await pg.evaluate(() => document.querySelector('#vp-drill-slot input')?.value);
ck('④ 行の時刻〜次の行の時刻（5:20–6:40）・名前はトラック名', /開始5:20/.test(card2) && /終了6:40/.test(card2) && nm2 === '腕の角度', { card2: card2.slice(0, 80), nm2 });
await pg.evaluate(() => window.wkDrillCancel());
s = await st();
ck('④ 動画のデータ・メモは変わらない', s.memo === M0 && s.bm === JSON.stringify((await pg.evaluate(() => window.videos[0].bookmarks))) && s.saves === 0, { saves: s.saves });
console.log('── ⑤ 前の版で入った「くわしく」（行のすぐ下・一段下げ）──');
await press(await idxOf('肘を床に', 'memo-sum-it'), 'R');
const menu5 = await pg.evaluate(() => [...document.querySelectorAll('#memo-act-pop button')].map(b => b.dataset.a));
ck('⑤ 行の ⋯ は 再生・ループ だけ（「さらにくわしく」は無い）', JSON.stringify(menu5) === '["play","drill"]', menu5);
await pg.mouse.click(5, 5); await pg.waitForTimeout(100);
await inject(await idxOf('肘を床に', 'memo-sum-it'), dhH(1, '肘を床に', '6:40–8:20 · 合計 1分40秒') + itH(400, 'くわしい要点0', 1) + itH(430, 'くわしい要点1', 1) + itH(465, 'くわしい要点2', 1));
s = await st();
const r5 = s.rows.join('|');
ck('⑤ その行のすぐ下の一段下げた「くわしく」が、開いて見える', /it:▶6:40肘を[^|]*\|dh1:🔍くわしく肘を[^|]*\|it1:▶6:40[^|]*\|it1:[^|]*\|it1:[^|]*\|it:▶8:20/.test(r5), s.rows);
console.log('── ⑥ 見出しのくわしく・くわしくのくわしく・開閉 ──');
await inject(await idxOf('姿勢', 'memo-sum-ch'), dhH(1, '姿勢', '2:00–5:00 · 合計 3分') + itH(120, 'くわしい要点0', 1) + itH(180, 'くわしい要点1', 1) + itH(240, 'くわしい要点2', 1));
s = await st();
ck('⑥ 見出しのすぐ下（その見出しの行より前）の「くわしく」', /ch:1姿勢[^|]*\|dh1:🔍くわしく姿勢[^|]*\|it1:[^|]*\|it1:[^|]*\|it1:[^|]*\|it:▶2:10/.test(s.rows.join('|')), s.rows);
const lv1 = await pg.evaluate((M) => [...document.querySelector(M).children].findIndex(e => e.dataset.lv === '1' && e.classList.contains('memo-sum-it') && /7:10/.test(e.textContent)), M);
await inject(lv1, dhH(2, 'くわしい要点1', '7:10–7:45 · 合計 35秒') + itH(430, 'くわしい要点0', 2) + itH(440, 'くわしい要点1', 2) + itH(455, 'くわしい要点2', 2));
s = await st();
ck('⑥ くわしくの行の下の、もう一段下（lv2）', /it1:▶7:10[^|]*\|dh2:🔍くわしく[^|]*\|it2:[^|]*\|it2:[^|]*\|it2:[^|]*\|it1:▶7:45/.test(s.rows.join('|')), s.rows);
await shot('6-nested');
const dhIdx = await pg.evaluate((M) => [...document.querySelector(M).children].findIndex(e => e.classList.contains('memo-sum-dh') && /肘を床/.test(e.textContent)), M);
await press(dhIdx, 'L');
s = await st();
ck('⑥ くわしくの見出しを閉じると、その中（一段深いものも）が隠れる', /dh1:🔍くわしく肘を[^|]*\|-it1:[^|]*\|-it1:[^|]*\|-dh2:[^|]*\|-it2:[^|]*\|-it2:[^|]*\|-it2:[^|]*\|-it1:[^|]*\|it:▶8:20/.test(s.rows.join('|')), s.rows);
console.log('── ⑨ 仕切り（v53.002・mock-memo-divider.html の ①: 表示するときに今の仕切りから当てはめる）──');
await pg.evaluate(() => { window.__saves = 0; });
const H9 = await pg.evaluate((M) => document.querySelector(M).innerHTML.replace(/ style=""/g, ''), M);
const M9 = await pg.evaluate(() => window.videos[0].memo);
await pg.evaluate(() => { window.videos[0].bmDividers = [{ time: 120, label: '前半の型' }, { time: 300, label: '腕の使い方' }]; window.wkMemoSumRepaint(); });
await pg.waitForTimeout(300);
const dv = () => pg.evaluate((M) => {
  const el = document.querySelector(M), bars = [...document.querySelectorAll('.memo-dv')].map(b => { const r = b.getBoundingClientRect(); return { t: b.textContent.replace(/\s+/g, ''), top: r.top, bot: r.bottom, l: r.left, r: r.right }; });
  const kids = [...el.children].map(e => { const r = e.getBoundingClientRect(); return { k: e.className.replace('memo-sum-', '') + (e.dataset.lv || ''), tx: e.textContent.replace(/\s+/g, '').slice(0, 6), top: r.top, bot: r.bottom, l: r.left, vis: getComputedStyle(e).display !== 'none' }; });
  const er = el.getBoundingClientRect();
  return { bars, kids, er: { l: er.left, r: er.right }, html: el.innerHTML.replace(/ style=""/g, ''), memo: window.videos[0].memo, saves: window.__saves };
}, M);
let d9 = await dv();
ck('⑨ 仕切りは最初は閉じている（v53.030・オーナー決定 mock-memo-fold-auto.html）・帯に「1見出し」と「すべて開く」', d9.bars.length === 2 && d9.bars.every(b => /^▸/.test(b.t) && /1見出し/.test(b.t) && /すべて開く/.test(b.t)), d9.bars);
await pg.evaluate(() => document.querySelectorAll('.memo-dv .memo-dv-f').forEach(b => b.click())); await pg.waitForTimeout(200);
await pg.evaluate(() => [...document.querySelectorAll('.memo-dv .memo-dv-f')].filter(b => b.textContent === '▸').forEach(b => b.click())); await pg.waitForTimeout(200);
d9 = await dv();
ck('⑨ 仕切りの帯が2本（前半の型・腕の使い方）出る', d9.bars.length === 2 && /前半の型/.test(d9.bars[0].t) && /腕の使い方/.test(d9.bars[1].t), d9.bars);
const chTop = tx => d9.kids.find(k => k.k === 'ch' && k.tx.includes(tx));
const overlap = (b, list) => list.filter(k => k.vis && k.bot > b.top + 1 && k.top < b.bot - 1);
ck('⑨ 帯はそれぞれの最初のブックマークの見出しのすぐ上・メモの文字に重ならない', d9.bars[0].bot <= chTop('姿勢').top + 1 && d9.bars[1].bot <= chTop('腕の角度').top + 1 && d9.bars.every(b => !overlap(b, d9.kids).length), { bars: d9.bars, ov: d9.bars.map(b => overlap(b, d9.kids).map(k => k.tx)) });
ck('⑨ 帯はメモ欄の中に収まる', d9.bars.every(b => b.l >= d9.er.l - 1 && b.r <= d9.er.r + 1), { bars: d9.bars, er: d9.er });
ck('⑨ 仕切りの中のブックマークの見出しは一段下げる', chTop('姿勢').l > d9.kids.find(k => k.k === 't').l + 10);
ck('⑨ メモの中身・v.memo は変わらず、保存も呼ばない', d9.html.replace(/ style=""/g, '') === H9 && d9.memo === M9 && d9.saves === 0, { saves: d9.saves, same: d9.html === H9 });
await shot('9-div');
await pg.evaluate(() => document.querySelector('.memo-dv[data-i="0"] .memo-dv-f').click()); await pg.waitForTimeout(200);
d9 = await dv();
const vis9 = d9.kids.filter(k => k.vis).map(k => k.k + ':' + k.tx).join('|');
ck('⑨ 仕切りを閉じると中のブックマーク（と行・くわしく）が隠れ、帯は残って「1見出し」', !/ch:1姿勢/.test(vis9) && /ch:2腕の角/.test(vis9) && d9.bars.length === 2 && /1見出し/.test(d9.bars[0].t) && d9.bars[0].bot <= chTop('腕の角度').top - 30, { vis9, bars: d9.bars });
ck('⑨ 閉じても重ならない', d9.bars.every(b => !overlap(b, d9.kids).length) && d9.bars[0].bot <= d9.bars[1].top + 1, d9.bars);
await pg.evaluate(() => document.querySelector('.memo-dv[data-i="0"] .memo-dv-f').click()); await pg.waitForTimeout(200);
await pg.evaluate(() => document.querySelector('.memo-dv[data-i="1"] .memo-dv-m').click());
const m9 = await pg.evaluate(() => [...document.querySelectorAll('#memo-act-pop button')].map(b => b.textContent.replace(/\s+/g, ' ').trim()));
ck('⑨ 仕切りの ⋯ は仕切りの区間（5:00–20:00）で 再生・ループ（「さらにくわしく」は無い）', m9.length === 2 && /5:00/.test(m9[0]) && /5:00–20:00/.test(m9[1]), m9);
await pg.click('#memo-act-pop button[data-a="drill"]'); await pg.waitForTimeout(300);
const nm9 = await pg.evaluate(() => ({ n: document.querySelector('#vp-drill-slot input')?.value, t: document.getElementById('vp-drill-slot')?.textContent.replace(/\s+/g, '') }));
ck('⑨ 仕切りのドリルは仕切りの名前・区間で今のカード', nm9.n === '腕の使い方' && /開始5:00/.test(nm9.t) && /終了20:00/.test(nm9.t), nm9);
await pg.evaluate(() => window.wkDrillCancel());
await inject(await idxOf('腕の角度', 'memo-sum-ch') - 1, dhH(1, '前半の型', '2:00–5:00 · 合計 3分') + itH(120, 'くわしい要点0', 1) + itH(180, 'くわしい要点1', 1) + itH(240, 'くわしい要点2', 1));
d9 = await dv();
const seq9 = d9.kids.map(k => k.k + ':' + k.tx).join('|');
ck('⑨ 仕切りの最後（次の仕切りの見出しの前）の「くわしく」は、一段下げて出る', /it:▶3:20肘[^|]*\|dh1:🔍くわしく[^|]*\|it1:[^|]*\|it1:[^|]*\|it1:[^|]*\|ch:2腕の角/.test(seq9), seq9);
await pg.evaluate(() => { window.videos[0].bmDividers = [{ time: 120, label: '前半の型' }, { time: 600, label: '腕の使い方' }]; window.wkMemoSumRepaint(); }); await pg.waitForTimeout(300);
d9 = await dv();
ck('⑨ 仕切りを動かすと帯もついてくる（腕の使い方を 10:00 へ → 帯は1本）', d9.bars.length === 1 && /前半の型/.test(d9.bars[0].t), d9.bars);
await pg.evaluate(() => { window.videos[0].bmDividers = [{ time: 120, label: '前半の型' }, { time: 300, label: '腕の使い方' }]; window.wkMemoSumRepaint(); });
console.log('── ⑪ 章の要点（v53.005・見出しの下に1〜3文、その後に写真と説明）──');
await inject(null, `<div class="memo-sum-t">✂️ 要約<span class="memo-sum-rg">2:00–10:00 · 1か所 · 合計 8分</span></div><div class="memo-sum-ov">全体の要約。この部分のいちばん大事なこと。</div>`
  + `<div class="memo-sum-ch"><span class="memo-sum-no" contenteditable="false">1</span>姿勢${tsA(120)}</div><div class="memo-sum-pt">章の要点1（姿勢）。いちばん大事なこと。</div>` + itH(120, 'くわしい要点0') + itH(280, 'くわしい要点1')
  + `<div class="memo-sum-ch"><span class="memo-sum-no" contenteditable="false">2</span>腕の角度${tsA(300)}</div><div class="memo-sum-pt">章の要点2（腕の角度）。いちばん大事なこと。</div>` + itH(440, 'くわしい要点2'));
const s11 = await pg.evaluate((M) => { const kids = [...document.querySelector(M).children]; const ti = kids.map(e => e.className).lastIndexOf('memo-sum-t');
  return kids.slice(ti).map(e => (getComputedStyle(e).display === 'none' ? '-' : '') + e.className.replace('memo-sum-', '') + ':' + e.textContent.replace(/\s+/g, '').slice(0, 12)); }, M);
ck('⑪ 題のすぐ下に全体の要約（v53.022）、見出しのすぐ下に章の要点、その後に行', /^t:[^|]*\|ov:全体の要約[^|]*\|ch:1姿勢[^|]*\|pt:章の要点1（姿勢）[^|]*\|(it:[^|]*\|)+ch:2腕の角度[^|]*\|pt:章の要点2（腕の角[^|]*\|it:/.test(s11.join('|')), s11);
const ch11 = await pg.evaluate((M) => { const kids = [...document.querySelector(M).children]; const ti = kids.map(e => e.className).lastIndexOf('memo-sum-t'); return ti + kids.slice(ti).findIndex(e => e.classList.contains('memo-sum-ch')); }, M);
await press(ch11, 'L');
const s11b = await pg.evaluate(([M, i]) => { const kids = [...document.querySelector(M).children]; return getComputedStyle(kids[i + 1]).display; }, [M, ch11]);
ck('⑪ 見出しを閉じると章の要点も一緒に隠れる', s11b === 'none', s11b);
console.log('── ⑫ AI はメモに書かない（v53.199）──');
await inject(null, `<div class="memo-sum-t">✂️ 要約<span class="memo-sum-rg">0:00–20:00 · 1か所 · 合計 20分</span></div>` + itH(0, 'くわしい要点0') + itH(400, 'くわしい要点1') + itH(800, 'くわしい要点2'));
const g12 = await pg.evaluate(() => ({ fn: typeof window.vpSumRangeOpen, kit: Object.keys(window._vpSumKit || {}).sort().join(), more: !!document.querySelector('#memo-act-pop [data-a="more"]') }));
ck('⑫ 要約の窓・AI がメモに書き足す口が無い（読むだけの窓口 fmtSec・nowSec だけ）', g12.fn === 'undefined' && g12.kit === 'fmtSec,nowSec' && !g12.more, g12);
ck('⑫ ここまで AI を1回も呼んでいない', aiCalls === 0, aiCalls);
console.log('── ⑦ 保存の中身 ──');
const memoNow = await pg.evaluate(() => window.videos[0].memo);
ck('⑦ 保存されたメモに開閉の印・仕切りの帯が混ざらない', !/vp-memo-sumui|display\s*:\s*none|memo-act-pop|memo-dv|■ 前半の型|■ 腕の使い方/.test(memoNow), memoNow.slice(0, 200));
console.log('── ⑧ スマホ幅 ──');
await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(300);
await pg.evaluate((M) => document.querySelector(M).scrollIntoView(), M);
await press(await idxOf('腕の角度', 'memo-sum-ch'), 'R');
const pm = await pg.evaluate(() => { const r = document.getElementById('memo-act-pop')?.getBoundingClientRect(); return r && { l: r.left, r: r.right, t: r.top, b: r.bottom }; });
ck('⑧ ⋯ のメニューが画面の中に出る', pm && pm.l >= 0 && pm.r <= 390 && pm.t >= 0 && pm.b <= 844, pm);
await shot('8-sp');
ck('⑧ 横にはみ出さない', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await pg.evaluate(() => document.getElementById('memo-act-pop')?.remove()); await pg.waitForTimeout(300);
d9 = await dv();
ck('⑧ スマホ幅でも仕切りの帯がメモの文字に重ならず、メモ欄に収まる（後で足した要約にも帯が付く）', d9.bars.length >= 4 && d9.bars.every(b => b.bot - b.top > 20) && d9.bars.every(b => !overlap(b, d9.kids).length && b.l >= d9.er.l - 1 && b.r <= d9.er.r + 1), { bars: d9.bars, ov: d9.bars.map(b => overlap(b, d9.kids).map(k => k.tx)) });
await shot('8-sp-div');
console.log('── ⑩ 表示の大きさ（body.style.zoom）を変えても帯がずれない（v53.003・オーナーの画面で帯が見出しに重なった）──');
for (const z of ['1.3', '0.85']) {
  await pg.evaluate((z) => { document.body.style.zoom = z; window.wkMemoSumRepaint(); }, z); await pg.waitForTimeout(400);
  d9 = await dv();
  ck(`⑩ zoom ${z}: 帯が見出しのすぐ上・メモの文字に重ならない・メモ欄に収まる`, d9.bars.length >= 4 && d9.bars.every(b => b.bot - b.top > 20 && !overlap(b, d9.kids).length && b.l >= d9.er.l - 2 && b.r <= d9.er.r + 2)
    && d9.bars[0].bot <= d9.kids.find(k => k.k === 'ch' && k.tx.includes('姿勢')).top + 2, { bars: d9.bars, ov: d9.bars.map(b => overlap(b, d9.kids).map(k => k.tx)), er: d9.er });
  await shot('10-zoom-' + z);
}
await pg.evaluate(() => { document.body.style.zoom = ''; window.wkMemoSumRepaint(); });
console.log('── ⑬ 「再生に合わせる」は無い（v53.296・オーナー「要約で使っていたもの。もはや不要」）──');
// 前は 再生中の印・自動で追いかける・再生に合わせて開く・Memo の見出しの ⚙ があった（v53.026〜088・v53.130）
await pg.setViewportSize({ width: 1300, height: 700 }); await pg.waitForTimeout(200);
await pg.evaluate(() => localStorage.setItem('wk_memoFollow', JSON.stringify({ on: true, scope: 'all', leave: 'close' })));   // 前の版で覚えた好みがあっても効かない
const open14 = async () => {
  await pg.evaluate((ID) => {
    const ts = s => `<a class="ts-link" contenteditable="false" data-sec="${s}">▶ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</a>`;
    window.closeVPanel?.();
    window.videos[0].memo = '<div>前のメモ</div><div class="memo-sum-t">✂️ 要約<span class="memo-sum-rg">2:00–15:00</span></div>'
      + `<div class="memo-sum-ch"><span class="memo-sum-no" contenteditable="false">1</span>姿勢${ts(120)}</div><div class="memo-sum-it">${ts(130)}&nbsp;背中を丸める</div>`
      + `<div class="memo-sum-ch"><span class="memo-sum-no" contenteditable="false">2</span>腕の角度${ts(300)}</div><div class="memo-sum-it">${ts(320)}&nbsp;手首を返す</div>`
      + `<div class="memo-sum-ch"><span class="memo-sum-no" contenteditable="false">3</span>移行${ts(600)}</div><div class="memo-sum-it">${ts(620)}&nbsp;足を戻す</div>`
      + `<div>${ts(700)}&nbsp;手で書いた行</div>`;
    window.videos[0].bmDividers = [{ time: 120, label: '前半' }, { time: 600, label: '後半' }];
    window.__T = 0; window.openVPanel(ID);
  }, ID);
  await pg.waitForSelector(M); await pg.waitForTimeout(500);
  await pg.evaluate(() => { window._vpSumKit.nowSec = () => window.__T; window.__saves = 0; });
};
const S14 = () => pg.evaluate((M) => {
  const el = document.querySelector(M), v = e => e && getComputedStyle(e).display !== 'none';
  const it = t => v([...el.children].find(e => e.textContent.includes(t)));
  return { 姿勢: it('背中を丸める'), 腕: it('手首を返す'), 移行: it('足を戻す'),
    lit: [...el.children].filter(e => /inset/.test(getComputedStyle(e).boxShadow)).length + document.querySelectorAll('.memo-dv-now').length,
    bars: [...document.querySelectorAll('.memo-dv')].map(d => d.textContent.replace(/\s+/g, '')), memo: window.videos[0].memo, saves: window.__saves };
}, M);
const at14 = async t => { await pg.evaluate(t => { window.__T = t; window.wkMemoSumNow(); }, t); await pg.waitForTimeout(700); return S14(); };
const bar14 = (name, sel) => pg.evaluate(([n, sel]) => { [...document.querySelectorAll('.memo-dv')].find(d => d.textContent.includes(n)).querySelector(sel).click(); }, [name, sel]).then(() => pg.waitForTimeout(150));
await open14();
const memo14 = await pg.evaluate(() => window.videos[0].memo);
ck('⑬ Memo の見出しに ⚙（再生に合わせる）が無い', await pg.evaluate((ID) => !document.querySelector(`#vp-memo-row-${ID} .vp-memo-gear`) && !document.getElementById('vp-memo-follow-' + ID), ID));
let s14 = await at14(150);
ck('⑬ 再生していても印を付けない・何も開かない（前の好みがオンでも）', s14.lit === 0 && !s14.姿勢 && s14.bars.every(b => /^▸/.test(b)), s14);
s14 = await at14(710);
ck('⑬ 手で書いた ⏱ の行にも印を付けない', s14.lit === 0, s14);
await bar14('前半', '.memo-dv-all'); s14 = await S14();
ck('⑭ 閉じた仕切りの「すべて開く」で仕切りと中のブックマークが全部開き、「すべて閉じる」になる', s14.姿勢 && s14.腕 && !s14.移行 && /^▾前半すべて閉じる/.test(s14.bars[0]), s14);
await bar14('前半', '.memo-dv-all'); s14 = await S14();
ck('⑭ 「すべて閉じる」で中のブックマークが閉じ、仕切りは開いたまま「すべて開く」', !s14.姿勢 && !s14.腕 && /^▾前半すべて開く/.test(s14.bars[0]), s14);
ck('⑭ メモの中身・v.memo は変わらず、保存も呼ばない', s14.memo === memo14 && s14.saves === 0, { saves: s14.saves });
ck('⑭ 前の版で覚えた好み（wk_memoFollow）は消さない', await pg.evaluate(() => !!localStorage.getItem('wk_memoFollow')));
await pg.evaluate(() => { localStorage.removeItem('wk_memoFollow'); delete window.videos[0].bmDividers; });

console.log('── ⑮ 一括の開閉（v53.297・オーナー決定 B「題だけ → 見出しだけ → 全部開く」）──');
await pg.evaluate((ID) => {
  const ts = s => `<a class="ts-link" contenteditable="false" data-sec="${s}">▶ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</a>`;
  window.closeVPanel?.();
  window.videos[0].memo = '<div>自分のメモ</div><div class="memo-sum-t">✂️ 要約<span class="memo-sum-rg">2:00–15:00</span></div>'
    + `<div class="memo-sum-ch"><span class="memo-sum-no" contenteditable="false">1</span>姿勢${ts(120)}</div><div class="memo-sum-it">${ts(130)}&nbsp;背中を丸める</div>`
    + `<div class="memo-sum-ch"><span class="memo-sum-no" contenteditable="false">2</span>移行${ts(600)}</div><div class="memo-sum-it">${ts(620)}&nbsp;足を戻す</div>`
    + '<div class="op-note" data-opus="f1" data-opus-vid="x"><div class="op-h1">解説の題</div><div class="op-lead">リードの文</div>'
    + '<div class="op-sec"><div class="op-h2">パートA</div><div class="op-body">パートAの本文</div></div></div>';
  window.videos[0].bmDividers = [{ time: 120, label: '前半' }, { time: 600, label: '後半' }];
  window.openVPanel(ID);
}, ID);
await pg.waitForSelector(M); await pg.waitForTimeout(500);
await pg.evaluate(() => { window.__saves = 0; });
const memo15 = await pg.evaluate(() => window.videos[0].memo);
const F15 = () => pg.evaluate(([M, ID]) => {
  const el = document.querySelector(M), v = t => { const e = [...el.querySelectorAll('.memo-sum-ch,.memo-sum-it,.op-h1,.op-h2,.op-lead,.op-body')].find(x => x.textContent.includes(t)) || [...el.children].find(x => x.textContent.includes(t)); return !!(e && e.offsetParent); };
  return { btn: document.querySelector(`#vp-memo-foldall-${ID} button`)?.textContent.replace('▾', '') || '', tri: !!document.querySelector(`#vp-memo-foldall-${ID} button .vp-mfa-tri`), 自分: v('自分のメモ'), 見出し: v('姿勢'), 行: v('背中を丸める'), 後半: v('足を戻す'), 題: v('解説の題'), リード: v('リードの文'), パート: v('パートA'), 本文: v('パートAの本文'),
    bars: [...document.querySelectorAll('.memo-dv')].map(d => d.textContent.replace(/\s+/g, '').slice(0, 3)) };
}, [M, ID]);
// v53.303: ボタンは「▾ 表示」1つ。押すとメニュー（すべて閉じる／見出しまで開く／すべて開く）・今の段階に印
const pick15 = async (t) => { if (!await pg.$('#vp-memo-foldall-pop')) await pg.click(`#vp-memo-foldall-${ID} button`); await pg.waitForSelector('#vp-memo-foldall-pop');
  const menu = await pg.evaluate(() => [...document.querySelectorAll('#vp-memo-foldall-pop button')].map(b => ({ t: b.childNodes[0].textContent, on: b.classList.contains('on') })));
  await pg.evaluate(t => [...document.querySelectorAll('#vp-memo-foldall-pop button')].find(b => b.childNodes[0].textContent === t).click(), t);
  await pg.waitForTimeout(200); await shot('foldall-' + t); const f = await F15(); f.menu = menu; return f; };
let f15 = await F15();
ck('⑮ Memo の見出しに「▾ 表示」のボタン', f15.btn === '表示' && f15.tri, f15);
f15 = await pick15('すべて開く');
ck('⑮ メニューは すべて閉じる／見出しまで開く／すべて開く・最初は「見出しまで開く」に印', JSON.stringify(f15.menu.map(m => m.t)) === JSON.stringify(['すべて閉じる', '見出しまで開く', 'すべて開く']) && f15.menu.find(m => m.on)?.t === '見出しまで開く', f15.menu);
ck('⑮ 「すべて開く」: 仕切り・見出し・行・解説のパートの本文まで全部見える', f15.見出し && f15.行 && f15.後半 && f15.題 && f15.リード && f15.パート && f15.本文 && f15.bars.every(b => b.startsWith('▾')), f15);
f15 = await pick15('すべて閉じる');
ck('⑮ 「すべて閉じる」: 題は見え、中身（見出し・行・リード・パート）は隠れる・自分のメモは見える', f15.menu.find(m => m.on)?.t === 'すべて開く' && f15.自分 && f15.題 && !f15.見出し && !f15.行 && !f15.リード && !f15.パート, f15);
f15 = await pick15('見出しまで開く');
ck('⑮ 「見出しまで開く」: 仕切りを開いて見出し・パート名が並び、行と本文は隠れる', f15.見出し && !f15.行 && f15.題 && f15.リード && f15.パート && !f15.本文 && f15.bars.every(b => b.startsWith('▾')), f15);
await pg.mouse.click(5, 5); await pg.waitForTimeout(150);
ck('⑮ メニューの外を押すと閉じる', await pg.evaluate(() => !document.getElementById('vp-memo-foldall-pop')));
ck('⑮ メモの中身は変わらず、保存も呼ばない', await pg.evaluate(() => window.videos[0].memo) === memo15 && await pg.evaluate(() => window.__saves) === 0);
await pg.evaluate((ID) => { window.closeVPanel?.(); window.videos[0].memo = '<div>見出しの無いメモ</div>'; delete window.videos[0].bmDividers; window.openVPanel(ID); }, ID);
await pg.waitForSelector(M); await pg.waitForTimeout(400);
ck('⑮ 題も見出しも無いメモにはボタンを出さない', await pg.evaluate((ID) => !document.querySelector(`#vp-memo-foldall-${ID} button`), ID));

ck('ページのエラーが無い', errs.length === 0, errs);
console.log(fail ? `✗ ${fail} 件` : '✓ すべて通過');
await b.close(); srv.close(); process.exit(fail ? 1 : 0);
