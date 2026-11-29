// ═══ タグの中のタググループ（v53.095・オーナー決定 mock-tag-sections.html）の検査 ═══
// 使い方: node tools/tag-sections-check.mjs
// 本物の index.html で:
//   ・以前の「テクニックの見出し」（tagGroups）を取り込める（足すだけ・以前のデータは変えない・1回だけ聞く）
//   ・＋ タググループ・名前・ドラッグで移す（空のグループへ／タグの前へ）・まとめて選んで移す
//   ・並び: 手動／名前順（表示だけ・手で並べた順は書き換えない）・1回だけ名前順・タググループ自体の並び・⠿ で並べ替え
//   ・名前を変える／まとめる（tag-ops）で場所を引き継ぎ、取り消しで戻る
//   ・動画パネル・プルダウン・フィルターの窓（見出し・全部・畳む）
//   ・★ 動画のデータを1文字も変えない・中のタググループは一覧（tagRegistry）にだけ入る
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 120秒で打ち切り'); process.exit(3); }, 120000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8194;
const LOC = process.argv[2] === 'en' ? 'en' : 'ja';
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, {'Content-Type': MIME[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const ctx = await b.newContext({ viewport: { width: 420, height: 1400 }, locale: LOC === 'en' ? 'en-US' : 'ja-JP' });
await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => r.abort());
// Firebase は読めないと index.html の本体（module）ごと止まるので、何もしない偽物を返す（ログインしていない状態）
const FB_STUB = `(function(){ if (window.firebase) return;
  const noop=()=>{}; const p=(v)=>Promise.resolve(v);
  const doc=()=>({ get:()=>p({exists:false,data:()=>({})}), set:()=>p(), update:()=>p(),
                   delete:()=>p(), collection, onSnapshot:()=>noop });
  function collection(){ return { doc, get:()=>p({empty:true,docs:[],forEach:noop}),
                                  where(){return this}, orderBy(){return this}, limit(){return this},
                                  onSnapshot:()=>noop }; }
  const auth=()=>({ onAuthStateChanged:(cb)=>{ setTimeout(()=>cb(null),0); return noop; },
                    signInWithPopup:()=>p({user:null}), signOut:()=>p(), currentUser:null });
  auth.GoogleAuthProvider=function(){ this.addScope=noop; this.setCustomParameters=noop; };
  const firestore=()=>({ collection, doc, settings:noop, batch:()=>({set:noop,update:noop,delete:noop,commit:()=>p()}),
                         enablePersistence:()=>p(), runTransaction:()=>p() });
  firestore.FieldValue={ arrayUnion:(...a)=>a, arrayRemove:(...a)=>a, serverTimestamp:()=>new Date(), delete:()=>null };
  window.firebase={ initializeApp:()=>({}), apps:[], auth, firestore,
                    storage:()=>({ ref:()=>({ put:()=>p(), getDownloadURL:()=>p('') }) }) };
 })();`;
await ctx.route(/gstatic\.com\/firebasejs/i, r => r.fulfill({ status:200, contentType:'text/javascript', body: FB_STUB }));
await ctx.addInitScript(l => { localStorage.setItem('wk_lang', l); }, LOC);
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.dismiss().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.waitForTimeout(2500);
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 300) : '')); if (!ok) fail++; };
const ev = (fn, arg) => pg.evaluate(fn, arg);
console.log(`── 表示言語: ${LOC} ──`);


// ── 準備: 動画6本・テクニックの選択肢・以前の見出し ──
await ev(() => {
  const mk = (i, tags) => ({ id:'t'+i, ytId:'abcdefghij'+i, pt:'youtube', title:'V'+i, tb:[], cat:[], pos:[], tags, status:'未着手', fav:false, watched:false, archived:false, memo:'' });
  window.videos.length = 0;
  window.videos.push(mk(1,['キムラ','スマッシュパス']), mk(2,['タックル']), mk(3,['ニーカット','内股']), mk(4,['アームバー']), mk(5,['Berimbolo']), mk(6,[]));
  const t = window.tagSettings.find(x => x.key === 'tags');
  t.presets.length = 0; ['キムラ','アームバー','スマッシュパス','ニーカット','タックル','内股','Berimbolo','ダブルレッグ'].forEach(x => t.presets.push(x)); t.label = 'テクニック'; t.visible = true;
  window.tagRegistry.reconcile(null);
  window.tagRegistry.setSlot('f_tags', 3);
  // 以前の「テクニックの見出し」（v52.833 で廃止。settings の tagGroups）が残っている人
  window.__oldHeads = [{ id:'g1', name:'スタンディング', techNames:['タックル','ダブルレッグ','内股','デラヒーバ'] }, { id:'g2', name:'パス系', techNames:['スマッシュパス','ニーカット','タックル'] }];
  window.getTagGroups = () => window.__oldHeads;
  window.__oldSnap = JSON.stringify(window.__oldHeads);
  window.__vsnap = JSON.stringify(window.videos);
  window.renderTagShelf?.();
});
const Q = '#tag-display-settings ';
const click = (sel) => ev(s => { const e = document.querySelector(s); if (!e) return false; e.click(); return true; }, Q + sel);
const tick = () => pg.waitForTimeout(150);
const R = (fn, a) => ev(fn, a);
const presets = () => ev(() => window.tagPresets('tags').slice());
const secs = () => ev(() => window.tagRegistry.group('f_tags').sections.map(s => (s.id ? s.name : '〔なし〕') + ':' + s.values.join('/')));
const shown = () => ev(q => [...document.querySelectorAll(q + '.ts-secs[data-gid="f_tags"] .ts-sec')].map(s => (s.querySelector('.ts-sfold')?.textContent || '').replace(/^[▶▼]\s*/, '').replace(/\s*\d+$/, '') + ':' + [...s.querySelectorAll('.ts-dchip')].map(c => c.dataset.v).join('/')), Q);
await ev(() => window.switchTab?.('settings'));
// 初めて開いたときの案内（オンボーディング）が上に重なるので閉じる（アプリの操作とは関係ない）
await pg.waitForTimeout(1000);
await ev(() => { const o = document.getElementById('ob-start'); if (o) o.style.display = 'none'; });
await ev(() => { document.querySelector('[data-act="exp"][data-key="f_tags"]')?.click(); });
await tick();

console.log('── 以前の見出しの取り込み ──');
ck('タグ4（テクニック）を開くと「以前の見出しが残っています。取り込みますか」が出る', await ev(q => /以前の「テクニックの見出し」が2つ残っています/.test(document.querySelector(q + '.ts-old')?.textContent || ''), Q));
ck('取り込むとどうなるかを見出しごとに出す（選択肢に無いタグ・ほかに入るタグは入れない）', await ev(q => { const t = document.querySelector(q + '.ts-old').textContent; return /スタンディング/.test(t) && /3個/.test(t) && /選択肢に無い1個/.test(t) && /もうほかのタググループに入っている1個/.test(t); }, Q));
await click('[data-act="oldimp"][data-gid="f_tags"]'); await tick();
ck('★ 取り込むと、見出しがタググループになる（1つのタグは1つだけ）', JSON.stringify(await secs()) === JSON.stringify(['スタンディング:タックル/内股/ダブルレッグ', 'パス系:スマッシュパス/ニーカット', '〔なし〕:キムラ/アームバー/Berimbolo']), await secs());
ck('取り込んだら、もう聞かない（一覧に印）・以前の見出しのデータは1文字も変えない', await ev(q => !document.querySelector(q + '.ts-old') && window.tagRegistry.oldHeadingsState('f_tags') === 'done' && JSON.stringify(window.__oldHeads) === window.__oldSnap, Q));
ck('★ 選択肢の中身は同じ（足さない・消さない）・並びはタググループの順', JSON.stringify(await presets()) === JSON.stringify(['タックル','内股','ダブルレッグ','スマッシュパス','ニーカット','キムラ','アームバー','Berimbolo']), await presets());

console.log('\n── タググループを作る・名前・ドラッグで移す ──');
await click('[data-act="secadd"][data-gid="f_tags"]'); await tick();
ck('「＋ タググループ」で作ると、名前の欄が開く', await ev(q => !!document.querySelector(q + '#ts-secname'), Q));
await ev(() => { document.getElementById('ts-secname').value = 'サブミッション'; });
await click('[data-act="secrename"][data-gid="f_tags"]'); await tick();
ck('名前を変えられる', (await secs()).some(x => x.startsWith('サブミッション:')), await secs());
const dragTo = async (srcV, dst, side) => {
  const src = `${Q}.ts-dchip[data-gid="f_tags"][data-v="${srcV}"]`;
  await pg.locator(src).scrollIntoViewIfNeeded();
  const a = await pg.locator(src).boundingBox();
  await pg.mouse.move(a.x + 6, a.y + a.height / 2); await pg.mouse.down();
  await pg.mouse.move(a.x + 20, a.y + a.height / 2 + 3, { steps: 3 });
  const d = await pg.locator(dst).boundingBox();
  await pg.mouse.move(side === 'after' ? d.x + d.width - 3 : side === 'mid' ? d.x + d.width / 2 : d.x + 3, d.y + d.height / 2, { steps: 12 });
  await pg.mouse.up(); await tick();
};
const sidOf = name => ev(n => window.tagRegistry.group('f_tags').sections.find(s => s.name === n)?.id, name);
const subId = await sidOf('サブミッション');
await dragTo('キムラ', `${Q}.ts-sbody[data-sid="${subId}"]`, 'mid');
ck('★ タグを空のタググループへドラッグすると、そこへ移る', (await secs()).includes('サブミッション:キムラ'), await secs());
await dragTo('アームバー', `${Q}.ts-dchip[data-v="キムラ"]`, 'before');
ck('★ タグの前に落とすと、その前に入る（ほかのタググループから）', (await secs()).includes('サブミッション:アームバー/キムラ'), await secs());
ck('画面の並びと一覧の並びが同じ', JSON.stringify(await shown()) === JSON.stringify((await secs()).map(x => x.replace('〔なし〕', 'グループなし'))), { shown: await shown(), secs: await secs() });

console.log('\n── まとめて選ぶ ──');
await click('[data-act="pick"][data-gid="f_tags"]'); await tick();
await click('[data-act="pickone"][data-v="Berimbolo"]'); await click('[data-act="pickone"][data-v="スマッシュパス"]'); await tick();
ck('選んだ数が下の欄に出る', await ev(q => /2個/.test(document.querySelector(q + '.ts-pickbar')?.textContent || ''), Q));
await ev(id => { const s = document.getElementById('ts-pickto'); s.value = id; }, subId);
await click('[data-act="pickmove"][data-gid="f_tags"]'); await tick();
ck('★ 「へ移す」で選んだタグがまとめてそのタググループへ移る', (await secs()).includes('サブミッション:アームバー/キムラ/スマッシュパス/Berimbolo') || (await secs()).includes('サブミッション:アームバー/キムラ/Berimbolo/スマッシュパス'), await secs());
await click('[data-act="pick"][data-gid="f_tags"]'); await tick();

if (process.env.SHOT) { await pg.setViewportSize({ width: 390, height: 844 }); await pg.locator(`${Q}.ts-secs[data-gid="f_tags"]`).scrollIntoViewIfNeeded(); await pg.evaluate(() => window.scrollBy(0, -120)); await pg.screenshot({ path: process.env.SHOT + '/set.png' }); await pg.setViewportSize({ width: 420, height: 1400 }); }
console.log('\n── 並び: 手動／名前順 ──');
const manualBefore = await presets();
await click(`[data-act="ssort"][data-sid="${subId}"][data-v="name"]`); await tick();
const sub1 = (await secs()).find(x => x.startsWith('サブミッション:'));
ck('★ 名前順にすると、英語→かなの順に並ぶ（Berimbolo が先頭・あいうえお順）', sub1 === 'サブミッション:Berimbolo/アームバー/キムラ/スマッシュパス', sub1);
ck('★ 名前順は表示だけで、手で並べた順（選択肢の並び）は書き換えない', JSON.stringify(await presets()) === JSON.stringify(manualBefore), await presets());
ck('名前順のタググループは斜線の背景（手で並べられない印）', await ev(([q, id]) => document.querySelector(q + `.ts-sbody[data-sid="${id}"]`)?.classList.contains('auto'), [Q, subId]));
await click(`[data-act="ssort"][data-sid="${subId}"][data-v="manual"]`); await tick();
ck('手動に戻すと、前に手で並べた順に戻る', (await secs()).find(x => x.startsWith('サブミッション:')) !== sub1, await secs());
await click(`[data-act="smenu"][data-sid="${subId}"]`); await tick();
await click(`[data-act="sortonce"][data-sid="${subId}"]`); await tick();
ck('★「いま名前順に並べる（1回だけ）」で手で並べた順が名前順になり、手動のまま', (await secs()).find(x => x.startsWith('サブミッション:')) === sub1 && await ev(id => window.tagRegistry.group('f_tags').sections.find(s => s.id === id).sort === 'manual', subId), await secs());
await click('[data-act="secsort"][data-gid="f_tags"][data-v="name"]'); await tick();
ck('タググループそのものの並びも名前順にできる', JSON.stringify((await secs()).map(x => x.split(':')[0])) === JSON.stringify(['サブミッション','スタンディング','パス系','〔なし〕']), await secs());
ck('名前順のあいだは、タググループの ⠿ は動かせない印', await ev(q => [...document.querySelectorAll(q + '.ts-sgrip')].every(g => g.classList.contains('off')), Q));
await click('[data-act="secsort"][data-gid="f_tags"][data-v="manual"]'); await tick();
// タググループの ⠿ で並べ替え（パス系を先頭へ）
{
  const pas = await sidOf('パス系'), sta = await sidOf('スタンディング');
  const g = await pg.locator(`${Q}.ts-sec[data-sid="${pas}"] .ts-sgrip`).boundingBox();
  await pg.locator(`${Q}.ts-sec[data-sid="${sta}"]`).scrollIntoViewIfNeeded();
  const t = await pg.locator(`${Q}.ts-sec[data-sid="${sta}"]`).boundingBox();
  await pg.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await pg.mouse.down();
  await pg.mouse.move(t.x + 30, t.y + 4, { steps: 12 }); await pg.mouse.up(); await tick();
  ck('★ タググループの ⠿ をドラッグすると、タググループごと並べ替えられる', (await secs())[0].startsWith('パス系:'), await secs());
}

console.log('\n── 名前を変える・まとめる（js/tag-ops.js）──');
await ev(() => { window.__ren = window.wkTagOps.renameValue('f_tags', 'ニーカット', 'ニースライス'); });   // 確かめる画面を待つので、ここでは待たない
await pg.waitForTimeout(200);
await ev(() => document.getElementById('tagops-ok')?.click()); await ev(() => window.__ren); await tick();
ck('★ 名前を変えると、新しい名前が前の名前のタググループと位置を引き継ぐ', (await secs()).find(x => x.startsWith('パス系:')) === 'パス系:ニースライス', await secs());
await ev(() => window.wkTagOps.undo()); await tick();
ck('★ 取り消すと、前の名前がそのタググループ・位置に戻る', (await secs()).find(x => x.startsWith('パス系:')) === 'パス系:ニーカット', await secs());

console.log('\n── タグを付ける画面・フィルターの窓 ──');
{
  const html = await ev(() => window.vpV4SectionHTML('t1'));
  ck('動画パネル: タグの並びがタググループの名前の線で区切られる', /wk-tsec/.test(html) && /パス系/.test(html) && /グループなし/.test(html) === (await secs()).some(x => x.startsWith('〔なし〕:') && x !== '〔なし〕:'), html.slice(0, 200));
  const lst = await ev(() => { const g = window.tagRegistry.group('f_tags'); return window.tagRegistry.sectionList(g, g.options, v => `<i data-v="${v}"></i>`, { q: '' }); });
  ck('プルダウン: タググループの見出しが付く（押すと畳める）', /wk-tsec-hd/.test(lst) && /tagRegistry\._fold/.test(lst));
  ck('中のタググループの無いタグは、今までと同じ（区切りを出さない）', await ev(() => !/wk-tsec/.test(window.tagRegistry.sectionChips('f_cat', ['a', 'b'], v => v))));
  await ev(() => window.uniOpen('tag', 'lib')); await pg.waitForTimeout(500);
  const hd = await ev(() => [...document.querySelectorAll('#uni-popup .uni-sech')].map(h => h.textContent));
  ck('フィルターの窓: タグの列がタググループの見出しで区切られる', hd.some(t => /パス系/.test(t)) && hd.some(t => /サブミッション/.test(t)), hd);
  await ev(() => { const h = [...document.querySelectorAll('#uni-popup .uni-sech')].find(h => /スタンディング/.test(h.textContent)); h.querySelector('.uni-secall').click(); });
  await pg.waitForTimeout(300);
  const sel = await ev(() => [...(window.filters.tags || [])]);
  // ダブルレッグはどの動画にも付いていないので列に出ない（今までどおり0本の行は出さない）＝選ぶのは出ている行だけ
  ck('★ 見出しの「全部」で、そのタググループのタグ（列に出ているもの）を全部選ぶ', ['タックル','内股'].every(x => sel.includes(x)) && sel.length === 2, sel);
  await ev(() => { const h = [...document.querySelectorAll('#uni-popup .uni-sech')].find(h => /スタンディング/.test(h.textContent)); h.querySelector('.uni-secall').click(); });
  await pg.waitForTimeout(300);
  ck('もう一度押すと全部外れる', await ev(() => !(window.filters.tags || new Set()).size));
  await ev(() => { const h = [...document.querySelectorAll('#uni-popup .uni-sech')].find(h => /パス系/.test(h.textContent)); h.click(); });
  await pg.waitForTimeout(200);
  ck('見出しを押すと畳める', await ev(() => { const h = [...document.querySelectorAll('#uni-popup .uni-sech')].find(h => /パス系/.test(h.textContent)); return /▶/.test(h.textContent) && h.nextElementSibling?.classList.contains('uni-sech') !== false; }));
  if (process.env.SHOT) { await pg.setViewportSize({ width: 1100, height: 800 }); await pg.waitForTimeout(300); await pg.screenshot({ path: process.env.SHOT + '/fw.png' }); await pg.setViewportSize({ width: 420, height: 1400 }); }
  await ev(() => window.uniClose?.());
}


console.log('\n── 前の版のアプリが一覧を書き戻しても消えない ──');
{
  // 前の版（v53.066）の tag-registry.js をそのまま動かし、中のタググループの入った一覧を受け取らせて、
  // 枠の入れ替え・選択肢の追加・並べ替えをしてから書き出す。sec / secOf / secSort / uncSort / oldHead が残ること
  const vm = await import('vm');
  const oldSrc = execSync('git show 946d32a:js/tag-registry.js', { cwd: ROOT, encoding: 'utf8' });
  const store = {};
  const ctxO = { localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }, CustomEvent: function () {}, console };
  ctxO.window = Object.assign(ctxO, { dispatchEvent() {}, saveTagRegistry() {}, tagSettings: [], tagPresets: () => [] });
  vm.createContext(ctxO); vm.runInContext(oldSrc, ctxO);
  const cur = await ev(() => window.tagRegistry.raw());
  cur.groups.find(g => g.id === 'mark').sec = [{ id: 'sx', name: 'よく見る', sort: 'name' }];
  cur.groups.find(g => g.id === 'mark').secOf = { 'お気に入り': 'sx' };
  const OR = ctxO.window.tagRegistry;
  OR.applyRemote(cur);
  OR.setSlot('status', 5); OR.addOption('mark', '新しい印'); OR.setOptionOrder('mark', OR.group('mark').options.slice().reverse()); OR.setName('mark', 'マーク2');
  const back = OR.raw(), ft = back.groups.find(g => g.id === 'f_tags'), mk = back.groups.find(g => g.id === 'mark');
  const want = cur.groups.find(g => g.id === 'f_tags');
  ck('★ 前の版のアプリが一覧を書いても、中のタググループ（sec・secOf・並び方・取り込みの印）は残る',
    JSON.stringify(ft.sec) === JSON.stringify(want.sec) && JSON.stringify(ft.secOf) === JSON.stringify(want.secOf) && ft.oldHead === want.oldHead
    && JSON.stringify(mk.sec) === JSON.stringify([{ id: 'sx', name: 'よく見る', sort: 'name' }]) && mk.secOf['お気に入り'] === 'sx', { ft, mk });
}

console.log('\n── 消す・データ ──');
const before = await presets();
await click(`[data-act="smenu"][data-sid="${subId}"]`); await tick();
await click(`[data-act="secdel"][data-sid="${subId}"]`); await tick();
ck('★ タググループを消すと、中のタグは「グループなし」に戻る（タグは消えない）', !(await secs()).some(x => x.startsWith('サブミッション:')) && JSON.stringify((await presets()).slice().sort()) === JSON.stringify(before.slice().sort()), await secs());
ck('★★ ここまでの操作で動画のデータは1文字も変わっていない', await ev(() => JSON.stringify(window.videos) === window.__vsnap));
ck('中のタググループは一覧（wk_tagRegistry）に入り、tagSettings には入らない', await ev(() => { const r = JSON.parse(localStorage.getItem('wk_tagRegistry')); const g = r.groups.find(x => x.id === 'f_tags'); const ts = localStorage.getItem('wk_tagSettings') || ''; return Array.isArray(g.sec) && g.sec.length >= 2 && g.secOf && !/secOf|"sec"/.test(ts); }));
ck('画面を触っている間にエラーが出ていない', !errs.length, errs);

await b.close(); srv.close();
console.log(fail ? `\n❌ ${fail}件 失敗` : '\n✅ タググループ: 問題なし');
process.exit(fail ? 1 : 0);
