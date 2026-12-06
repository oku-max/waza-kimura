// つぶやきの種類（v53.196・オーナー決定「課題・よかったこと・コツ・発見・やること」・足せる・複数選べる）。
// 本物の js/murmurs.js を最小のページで動かして見る:
//   ・既定の4つが、上の書く欄・書く窓・編集・一覧の切り替えに出る
//   ・いくつでも選べ、記録に kinds: [id…] が入る（付けなければ欄を作らない）
//   ・一覧の切り替えでその種類だけ出る
//   ・設定で足す・名前を変える・外す。どれも記録を書き換えない（外した種類の id は編集して保存しても残る）
//   ・一覧は何も変えなければクラウドに書かない・変えたら kinds の欄だけ送る・クラウドを読む前は送らない
//   ・クラウドの一覧と手元の一覧は新しい方を採る・ほかのアカウントの控えは使わない・送らない
// 使い方: node tools/murmur-kinds-check.mjs
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

async function loadChromium() {
  const { execSync } = await import('child_process');
  const cands = ['playwright'];
  try { cands.push(path.join(execSync('npm root -g', { encoding:'utf8' }).trim(), 'playwright', 'index.mjs')); } catch {}
  for (const c of cands) { try { return (await import(c)).chromium; } catch {} }
  console.error('playwright が見つかりません。`npm i -g playwright` を実行してください。');
  process.exit(2);
}
const chromium = await loadChromium();

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8139;
const MIME = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
  '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.ico':'image/x-icon' };
const IGNORE = /firebase|gstatic|googleapis|accounts\.google|gsi\/client|net::ERR|Failed to load resource/i;

// 検証用の最小ページ。
// murmurs.js は import を持たず window 越しにしか外と繋がらないので、
// Firebase SDK（外部・この環境では取得不可）抜きで本番のコードをそのまま動かせる。
const HARNESS = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/murmurs.css">
</head><body>
<div class="topbar"><div class="tb-row-logo"><div class="tb-logo">WAZA KIMURA</div>
  <button id="acct-btn">👤</button></div></div>
<div class="tab-panel active" id="murmursTab"></div>
<div class="vpanel" id="vpanel"><div class="vpanel-inner">video</div></div>
<div id="toast"></div>
<script src="/js/tag-master.js"><\/script>
<script>
  window.toast = m => { (window.__toasts ||= []).push(m); };
  window.toastUndo = (m, fn) => { (window.__toasts ||= []).push(m); window.__undo = fn; };
  window.videos = [];
<\/script>
<script type="module">
  import { renderMurmurs, openComposer } from '/js/murmurs.js';
  window.renderMurmurs = renderMurmurs;
  window.openMurmurComposer = openComposer;
  window.switchTab = () => renderMurmurs();
  renderMurmurs();
  window.__ready = true;
<\/script>
</body></html>`;

const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]);
  if (p === '/') {
    r.writeHead(200, { 'Content-Type': 'text/html' });
    return r.end(HARNESS);
  }
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  r.end(fs.readFileSync(f));
});
await new Promise(r => srv.listen(PORT, r));

const exe = process.env.PLAYWRIGHT_CHROMIUM || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const browser = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => r.abort());

const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push(String(e).split('\n')[0]));
page.on('console', m => { if (m.type() === 'error') errs.push(m.text().split('\n')[0]); });

await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 15000 });

const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok, detail });
const ev = (f, a) => page.evaluate(f, a);
const recs = () => ev(() => JSON.parse(JSON.stringify(window._murmursGetData())));

await ev(() => {
  window.__saves = []; window.__kpush = [];
  window._firebaseSaveMurmurs = p => window.__saves.push(JSON.parse(JSON.stringify(p)));
  window._murmurKindsPush = e => window.__kpush.push(JSON.parse(JSON.stringify(e)));   // firebase.js の代わり（読み終えた後の送り口）
  window._murmursMarkReady();
  window.renderMurmurs();
});
await page.waitForTimeout(200);

// ① 既定の4つが出る
const inKinds = await page.locator('[data-mm-kset="in"] [data-mm-kind]').allTextContents();
check('① 上の書く欄に既定の4つ', JSON.stringify(inKinds) === JSON.stringify(['課題','よかったこと','コツ・発見','やること']), inKinds.join(','));
const bar = await page.locator('#mm-kbar [data-mm-kf]').allTextContents();
check('① 一覧の切り替えに すべて＋4つ', bar.length === 5 && bar[0] === 'すべて', bar.join(','));

// ② 複数選んで書く
await page.locator('#mm-in-text').fill('脇を締めると潰されにくい');
await page.locator('[data-mm-kset="in"] [data-mm-kind="k_tip"]').click();
await page.locator('[data-mm-kset="in"] [data-mm-kind="k_todo"]').click();
await page.locator('#mm-in-post').click();
await page.waitForTimeout(300);
let r = await recs();
check('② 選んだ種類が記録に入る（一覧の順）', JSON.stringify(r[0]?.kinds) === JSON.stringify(['k_tip','k_todo']), JSON.stringify(r[0]));
check('② 書いた後は選択が外れる', await page.locator('[data-mm-kset="in"] [aria-pressed="true"]').count() === 0);
// 種類なし
await page.locator('#mm-in-text').fill('今日は疲れた');
await page.locator('#mm-in-post').click();
await page.waitForTimeout(300);
r = await recs();
check('② 種類を付けなければ kinds の欄を作らない', r[0] && !('kinds' in r[0]), JSON.stringify(r[0]));
// 書く窓
await ev(() => window.openMurmurComposer());
await page.waitForTimeout(200);
check('② 書く窓にも種類が出る', await page.locator('#mm-cp-kinds [data-mm-kind]').count() === 4);
await page.locator('#mm-cp-text').fill('相手にベースを作られた');
await page.locator('#mm-cp-kinds [data-mm-kind="k_problem"]').click();
await page.locator('#mm-cp-post').click();
await page.waitForTimeout(300);
r = await recs();
check('② 書く窓の種類も入る', JSON.stringify(r[0]?.kinds) === JSON.stringify(['k_problem']), JSON.stringify(r[0]));
check('② 一覧に種類の札が出る', (await page.locator('#mm-list .mm-kind-b').allTextContents()).includes('課題'));

// ③ 切り替え
await page.locator('#mm-kbar [data-mm-kf="k_todo"]').click();
await page.waitForTimeout(150);
const shown = await page.locator('#mm-list .mm-body').allTextContents();
check('③ やること だけ出る', shown.length === 1 && shown[0] === '脇を締めると潰されにくい', shown.join('|'));
check('③ 件数が n / 全部', (await page.locator('#mm-cnt').textContent()) === '1 / 3');
await page.locator('#mm-kbar [data-mm-kf=""]').click();
await page.waitForTimeout(150);
check('③ すべて に戻る', await page.locator('#mm-list .mm-row').count() === 3);

// ④ 編集で変える
const id = r.find(x => x.body === '今日は疲れた').id;
await page.locator(`#mm-list [data-mm-edit="${id}"]`).click();
await page.waitForTimeout(150);
await page.locator('[data-mm-kset="ed"] [data-mm-kind="k_good"]').click();
await page.locator(`#mm-list [data-mm-save="${id}"]`).click();
await page.waitForTimeout(200);
r = await recs();
check('④ 編集で種類を付けられる', JSON.stringify(r.find(x => x.id === id).kinds) === JSON.stringify(['k_good']));

// ⑤ 何も変えていなければ一覧は送らない
check('⑤ 既定のままなら一覧をクラウドへ送らない', (await ev(() => window.__kpush.length)) === 0);
check('⑤ 既定のままなら手元にも書かない', (await ev(() => localStorage.getItem('wk_murmur_kinds'))) === null);

// ⑥ 設定: 足す・名前を変える・外す
const before = JSON.stringify(await recs());
await page.locator('#mm-btn-pos').click();
await page.waitForTimeout(150);
await page.locator('#mm-kset-new').fill('スパー');
await page.locator('#mm-kset-add').click();
await page.waitForTimeout(150);
check('⑥ 足した種類が書く欄に出る', (await page.locator('[data-mm-kset="in"] [data-mm-kind]').allTextContents()).includes('スパー'));
const nm = page.locator('[data-mm-kname="k_tip"]');
await nm.fill('コツ'); await nm.press('Enter');
await page.waitForTimeout(150);
check('⑥ 名前を変えると一覧の札も変わる', (await page.locator('#mm-list .mm-kind-b').allTextContents()).includes('コツ'));
await page.locator('[data-mm-kdel="k_todo"]').click();
await page.waitForTimeout(150);
check('⑥ 外した種類は書く欄・切り替えに出ない',
  !(await page.locator('[data-mm-kset="in"] [data-mm-kind]').allTextContents()).includes('やること') &&
  await page.locator('#mm-kbar [data-mm-kf="k_todo"]').count() === 0);
check('⑥ 一覧の操作は記録を1文字も変えない', JSON.stringify(await recs()) === before);
const kp = await ev(() => window.__kpush);
check('⑥ 変えたら一覧だけ送る（新しい at・外した種類は del:true で残す）',
  kp.length === 3 && kp[2].list.some(k => k.id === 'k_todo' && k.del) && kp[2].list.some(k => k.name === 'スパー') && kp[2].at > 0,
  JSON.stringify(kp.at(-1)));
await page.locator('#mm-mx').click();

// ⑦ 外した種類の id は、編集して保存しても記録に残る
const tid = (await recs()).find(x => x.body === '脇を締めると潰されにくい').id;
await page.locator(`#mm-list [data-mm-edit="${tid}"]`).click();
await page.waitForTimeout(150);
await page.locator(`#mm-list [data-mm-save="${tid}"]`).click();
await page.waitForTimeout(200);
check('⑦ 外した種類の id を編集で消さない', JSON.stringify((await recs()).find(x => x.id === tid).kinds) === JSON.stringify(['k_tip','k_todo']),
  JSON.stringify((await recs()).find(x => x.id === tid).kinds));
// 同じ名前を足すと戻る
await page.locator('#mm-btn-pos').click(); await page.waitForTimeout(100);
await page.locator('#mm-kset-new').fill('やること'); await page.locator('#mm-kset-add').click();
await page.waitForTimeout(150);
await page.locator('#mm-mx').click();
check('⑦ 同じ名前を足すと前の種類が戻り、付けていたつぶやきにまた出る',
  (await ev(() => window._murmursGetKinds().list.filter(k => k.name === 'やること').length)) === 1 &&
  (await page.locator(`#mm-list [data-mm-row="${tid}"] .mm-kind-b`).allTextContents()).includes('やること'));

// ⑧ クラウドとの比べ方
const mineAt = await ev(() => window._murmursGetKinds().at);
let push = await ev(at => window._murmursKindsApplyRemote({ list: [{ id: 'k_problem', name: '古い' }], at: at - 1000 }, 'uA', true), mineAt);
check('⑧ 手元の方が新しければ（同じアカウント）送る分を返し、手元を使う', push && push.at === mineAt &&
  (await ev(() => window._murmursGetKinds().list.some(k => k.name === 'スパー'))));
push = await ev(at => window._murmursKindsApplyRemote({ list: [{ id: 'k_problem', name: '別の端末' }], at: at + 1000 }, 'uA', false), mineAt);
check('⑧ クラウドの方が新しければクラウドで置き換え、送らない', push === null &&
  JSON.stringify(await ev(() => window._murmursGetKinds().list)) === JSON.stringify([{ id: 'k_problem', name: '別の端末' }]));
check('⑧ 一覧が変わると書く欄も変わる', JSON.stringify(await page.locator('[data-mm-kset="in"] [data-mm-kind]').allTextContents()) === JSON.stringify(['別の端末']));
push = await ev(() => window._murmursKindsApplyRemote(null, 'uB', true));
check('⑧ ほかのアカウントの控えは使わない・送らない（既定に戻る）', push === null &&
  (await ev(() => window._murmursGetKinds())) === null &&
  (await page.locator('[data-mm-kset="in"] [data-mm-kind]').count()) === 4);
push = await ev(() => window._murmursKindsApplyRemote({ list: [{ id: 'bad id!', name: 'x' }, { id: 'k_a', name: '' }], at: 5 }, 'uB', false));
check('⑧ 壊れた項目は読まない', (await ev(() => JSON.stringify(window._murmursGetKinds().list))) === '[]');

// ⑨ 記録の保存: ふつうの保存経路のまま（kinds は記録の中）
await page.waitForTimeout(700);
const sv = await ev(() => window.__saves.at(-1));
check('⑨ つぶやきの保存に kinds が入る', sv && sv.data.some(m => Array.isArray(m.kinds)), JSON.stringify(sv?.data?.[0]));

if (process.env.SHOT) {   // 途中の画面を撮る: SHOT=ディレクトリ
  await ev(() => window._murmursKindsApplyRemote(null, 'uC', false));
  for (const w of [1100, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    await ev(() => window.renderMurmurs()); await page.waitForTimeout(200);
    await page.screenshot({ path: `${process.env.SHOT}/kinds-${w}.png`, fullPage: true });
  }
  await page.locator('#mm-btn-pos').click(); await page.waitForTimeout(200);
  await page.screenshot({ path: `${process.env.SHOT}/kinds-set-390.png` });
}
console.log('');
for (const c of checks) console.log((c.ok ? '✓ ' : '✗ ') + c.name + (c.ok || !c.detail ? '' : '  → ' + c.detail));
const unexpected = errs.filter(e => !IGNORE.test(e));
console.log('');
if (unexpected.length) { console.log('✗ JSエラー:'); unexpected.forEach(e => console.log('   ' + e)); }
const failed = checks.filter(c => !c.ok).length;
console.log(failed || unexpected.length ? `✗ 失敗 ${failed}件 / エラー ${unexpected.length}件` : `✓ つぶやきの種類 通過（${checks.length}項目）`);
await browser.close(); srv.close();
process.exit(failed || unexpected.length ? 1 : 0);
