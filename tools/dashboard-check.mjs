// ═══ Dashboard（v53.328・試験版・オーナーだけ・js/dashboard.js）═══
// 使い方: node tools/dashboard-check.mjs   （SHOT=ディレクトリ で PC とスマホの画面を撮る）
// 本物の index.html で（AI のサーバーは偽物）: ① オーナーだけタブが出る ② 並べ替え・大きさ・隠す・足す（変えた欄だけ送る）
// ③ 自由なパーツ ④ つぶやきのまとめ（頻度4つ・保存・作り直しは増えたときだけ・根拠の番号）⑤ 見た日の記録 ⑥ 新しい方を採る ⑦ スマホ
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 120秒で打ち切り'); process.exit(3); }, 120000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8361;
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
  const doc=(id)=>({ get:()=>p(String(id||'').startsWith('ytsub_') && (window.__subIds||[]).some(x=>String(id).includes(x)) ? {exists:true,data:()=>({tracks:{ja:{srt:SRT}}})} : {exists:false,data:()=>({})}), set:()=>p(), update:()=>p(), delete:()=>p(), collection, onSnapshot:()=>noop });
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
pg.on('dialog', d => d.dismiss().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 2500) : '')); if (!ok) fail++; };
const wait = ms => pg.waitForTimeout(ms);
const LASTMONTH = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() - 1, 10, 12).toISOString(); })();
const days = n => new Date(Date.now() - n * 86400000).toISOString();
await pg.evaluate(({ LASTMONTH }) => {
  window.videos.length = 0;
  const yt = (id, title, x) => ({ id, ytId: id, pt: 'youtube', title, duration: 600, tb: ['トップ'], cat: [], pos: ['ハーフガード'], tags: [], bookmarks: [], addedAt: '2025-01-01T00:00:00Z', ...x });
  window.videos.push(yt('AAAAAAAAAAA', '教則A', { playCount: 9, lastPlayed: Date.now() - 3600e3 }), yt('BBBBBBBBBBB', '教則B', { playCount: 3, lastPlayed: Date.now() - 86400e3 * 2 }),
    yt('CCCCCCCCCCC', '教則C（まだ見ていない）', {}), yt('DDDDDDDDDDD', 'アーカイブ', { archived: true, playCount: 99 }));
  window.__me = { uid: 'u1', email: 'okujournal@gmail.com', getIdToken: async () => 'tok' };
  window._firebaseCurrentUser = () => window.__me;
  window.__push = []; window.__pushAll = []; window._dashPush = (p, v) => { const x = [p.join('.'), JSON.parse(JSON.stringify(v))]; window.__push.push(x); window.__pushAll.push(x); return true; };
  window._dashCloudReady = () => true; window._murmursIsReady = () => true;
  window.__toasts = []; window.toast = m => window.__toasts.push(String(m));
  window.__calls = []; window.__reply = null;
  const orig = window.fetch.bind(window);
  window.fetch = async (u, o) => { if (String(u) !== '/api/ai-summary') return orig(u, o);
    const body = JSON.parse(o.body); window.__calls.push(body);
    const rep = typeof window.__reply === 'function' ? window.__reply(body) : window.__reply;
    return { ok: !rep?.error, status: rep?.error ? 502 : 200, json: async () => rep || { error: 'x' } }; };
  const M = window._murmursGetData(); M.length = 0;
  M.push({ id: 'm1', ts: LASTMONTH, body: 'ハーフの下でアンダーフックを取られて潰される', tags: ['ハーフガード'], kinds: ['k_problem'] },
         { id: 'm2', ts: LASTMONTH, body: 'ショルダードライブでパスできた', tags: [], kinds: ['k_good'] },
         { id: 'm3', ts: LASTMONTH, body: 'やっぱりハーフで潰される', tags: ['ハーフガード'] });
}, { LASTMONTH });
const before = await pg.evaluate(() => JSON.stringify(window.videos));

console.log('── ① オーナーだけタブが出る ──');
await pg.evaluate(() => { window.__me = { uid: 'u2', email: 'other@example.com', getIdToken: async () => 't' }; window.renderDashboard(); }); await wait(100);
ck('① オーナーでなければ Dashboard のタブは出ない', await pg.evaluate(() => getComputedStyle(document.getElementById('tnav-dashboard')).display === 'none' && getComputedStyle(document.getElementById('mnav-dashboard')).display === 'none'));
await pg.evaluate(() => { window.__me = { uid: 'u1', email: 'okujournal@gmail.com', getIdToken: async () => 'tok' }; window.wkDash.applyRemote({ conf: { freq: 'manual', at: 1 } }, 'u1', false); });
await pg.evaluate(() => window.switchTab('dashboard')); await wait(300);
const d1 = await pg.evaluate(() => ({ tab: getComputedStyle(document.getElementById('tnav-dashboard')).display !== 'none', act: document.getElementById('dashboardTab').classList.contains('active'),
  parts: [...document.querySelectorAll('#dbg .db-w h2')].map(h => h.textContent), lib: getComputedStyle(document.getElementById('homeTab')).display }));
ck('① オーナーはタブが出て、押すと Dashboard（ほかのタブは隠れる）', d1.tab && d1.act && d1.lib === 'none', d1);
ck('① 最初から全部のパーツ（17個）が出る（v53.331・360）', d1.parts.length === 17 && d1.parts[0] === '今日の動画' && d1.parts[16] === 'つぶやきから関連動画', d1.parts);
const top = await pg.evaluate(() => [...document.querySelectorAll('.db-w[data-k="top"] .db-t')].map(x => x.textContent));
ck('① よく見てる（これまで）は回数順・アーカイブは出さない', top.join('|') === '教則A|教則B', top);
const tv = await pg.evaluate(() => document.querySelector('.db-w[data-k="today"] .db-big')?.textContent);
await pg.evaluate(() => window.renderDashboard()); await wait(100);
ck('① 今日の動画は開き直しても同じ・アーカイブは選ばない', tv && tv !== 'アーカイブ' && tv === await pg.evaluate(() => document.querySelector('.db-w[data-k="today"] .db-big')?.textContent), tv);

console.log('── ② 並べ替え・大きさ・隠す・足す ──');
await pg.evaluate(() => { window.__push.length = 0; }); await pg.click('#db-ed');
await pg.click('.db-w[data-k="recent"] [data-act="size"][data-v="L"]');
ck('② 大きさを変えると layout の欄だけを送る', await pg.evaluate(() => window.__push.length === 1 && window.__push[0][0] === 'layout' && window.__push[0][1].list.includes('recent|L') && window.__push[0][1].list.every(x => typeof x === 'string')), await pg.evaluate(() => JSON.stringify(window.__push).slice(0, 400)));
await pg.click('.db-w[data-k="genre"] [data-act="hide"]');
ck('② ✕ で隠れる', await pg.evaluate(() => !document.querySelector('.db-w[data-k="genre"]')));
await pg.click('#db-add'); await pg.click('[data-add="genre"]'); await pg.click('#db-dwx');
ck('② 「＋ パーツ」から足すと最後に出る', await pg.evaluate(() => [...document.querySelectorAll('#dbg .db-w')].pop().dataset.k === 'genre'));
const g1 = await pg.locator('.db-w[data-k="murmur"] .db-grip').boundingBox(), g2 = await pg.locator('.db-w[data-k="today"]').boundingBox();
await pg.mouse.move(g1.x + 5, g1.y + 5); await pg.mouse.down(); await pg.mouse.move(g2.x + 30, g2.y + 20, { steps: 12 }); await pg.mouse.up(); await wait(100);
const ord = await pg.evaluate(() => [...document.querySelectorAll('#dbg .db-w')].map(w => w.dataset.k));
ck('② ⠿ をドラッグで並べ替えられる', ord[0] === 'murmur', ord);
ck('② 並びは送ったものと同じ', await pg.evaluate(() => JSON.stringify(window.__push.at(-1)[1].list.map(x => x.split('|')[0])) === JSON.stringify([...document.querySelectorAll('#dbg .db-w')].map(w => w.dataset.k))));

console.log('── ③ 自由なパーツ ──');
await pg.click('#db-add'); await pg.click('[data-new="issue"]'); await wait(100);
const fk = await pg.evaluate(() => [...document.querySelectorAll('#dbg .db-w')].pop().dataset.k);
ck('③ 「直近の課題」を作ると題名とチェックの項目つきで最後に出る', fk.startsWith('free:') && await pg.evaluate(k => document.querySelector(`.db-w[data-k="${k}"] .db-title`).value === '直近の課題' && !!document.querySelector(`.db-w[data-k="${k}"] [data-act="icheck"]`), fk));
const W = s => `.db-w[data-k="${fk}"] ${s}`;
await pg.fill(W('[data-act="itext"]'), 'ハーフの下で肘を床に'); await pg.click(W('[data-act="icheck"]'));
await pg.click(W('[data-act="iadd"][data-t="counter"]')); await pg.click(W('[data-act="icnt"][data-d="1"]')); await pg.click(W('[data-act="icnt"][data-d="1"]')); await pg.click(W('[data-act="icnt"][data-d="-1"]'));
await pg.click(W('[data-act="iadd"][data-t="star"]')); await pg.click(W('[data-act="istar"][data-v="3"]'));
await pg.click(W('[data-act="iadd"][data-t="text"]')); await pg.fill(W('textarea[data-act="itext"]'), '自分への一言');
await wait(900);
const c3 = await pg.evaluate(k => window.wkDash.raw().cards[k.slice(5)], fk);
ck('③ 文・チェック・カウンター・星が中身に入る', c3.items.map(i => i.type).join('|') === 'check|counter|star|text' && c3.items[0].text === 'ハーフの下で肘を床に' && c3.items[0].done === true && c3.items[1].n === 1 && c3.items[2].n === 3 && c3.items[3].text === '自分への一言', c3);
ck('③ 送るのはそのパーツの欄（cards.<id>）だけ', await pg.evaluate(k => window.__push.filter(x => x[0].startsWith('cards.')).every(x => x[0] === 'cards.' + k.slice(5)), fk));
await pg.click(`.db-w[data-k="${fk}"] [data-act="hide"]`); await pg.click('#db-add');
ck('③ 隠した自由なパーツは「作った自由なパーツ」から出し直せる（中身は残る）', await pg.evaluate(k => !!document.querySelector(`[data-add="${k}"]`), fk));
await pg.evaluate(() => { window.confirm = () => true; }); await pg.click(`[data-cdel="${fk.slice(5)}"]`);
ck('③ 削除は欄を消さず {del:true} の印を送る', await pg.evaluate(k => { const x = window.__push.at(-1); return x[0] === 'cards.' + k.slice(5) && x[1].del === true; }, fk));
await pg.click('#db-dwx'); await pg.click('#db-ed');

console.log('── ④ つぶやきのまとめ ──');
await pg.evaluate(() => { window.__calls.length = 0; window.__reply = b => ({ summary: JSON.stringify({ lead: 'ハーフの下が課題', problems: [{ text: 'ハーフの下で潰される', refs: [1, 3, 99] }, { text: '根拠なし', refs: [] }], wins: [{ text: 'ショルダードライブ', refs: [2] }], changes: [] }), costUsd: 0.006 }); });
await pg.evaluate(() => window.renderDashboard()); await wait(200);
ck('④ 「押したときだけ」の間は開いても作らない', await pg.evaluate(() => window.__calls.length === 0));
await pg.selectOption('[data-act="freq"]', 'month'); await wait(400);
const a1 = await pg.evaluate(() => ({ calls: window.__calls.length, body: window.__calls[0], s: window.wkDash.raw().sums }));
const sk = Object.keys(a1.s)[0], sm = a1.s[sk];
ck('④ 頻度「月に1回」: 先月分を1回だけ作る', a1.calls === 1 && /^m_/.test(sk) && a1.body.source === 'murmursum' && a1.body.items.length === 3, a1);
ck('④ 根拠の番号はつぶやきの id に直し、無い番号・根拠の無い課題は捨てる', JSON.stringify(sm.problems) === JSON.stringify([{ text: 'ハーフの下で潰される', refs: ['m1', 'm3'] }]) && sm.wins[0].refs[0] === 'm2', sm);
ck('④ まとめは sums.<id> の欄で送る', await pg.evaluate(k => window.__push.some(x => x[0] === 'sums.' + k), sk));
await pg.evaluate(() => window.renderDashboard()); await wait(300);
ck('④ もう一度開いても AI は呼ばない（保存したものを出す）', await pg.evaluate(() => window.__calls.length === 1));
ck('④ 画面に課題・手応えが出る・「もと」で根拠のつぶやきが開く', await pg.evaluate(async () => { const b = document.querySelector('.db-w[data-k="aisum"] [data-act="ref"]'); b.click(); await new Promise(r => setTimeout(r, 50));
  return /ハーフの下で潰される/.test(document.querySelector('.db-w[data-k="aisum"]').textContent) && /やっぱりハーフで潰される/.test(document.querySelector('.db-ai-refs')?.textContent || ''); }));
ck('④ 前のまとめの後に新しいつぶやきが無いと「まとめ直す」は押せない', await pg.evaluate(() => document.querySelector('[data-act="make"]').disabled));
await pg.evaluate(() => window._murmursGetData().unshift({ id: 'm4', ts: new Date().toISOString(), body: '今日はラッソーが効いた', tags: [] })); await pg.evaluate(() => window.renderDashboard()); await wait(100);
ck('④ 新しいつぶやきが増えると押せる', await pg.evaluate(() => !document.querySelector('[data-act="make"]').disabled));
await pg.click('[data-act="make"]'); await wait(300);
const a2 = await pg.evaluate(() => ({ n: window.__calls.length, b: window.__calls.at(-1), k: Object.keys(window.wkDash.raw().sums) }));
ck('④ 押すと最近30日で作る・前のまとめを渡す', a2.n === 2 && a2.b.prev && a2.b.prev.problems[0] === 'ハーフの下で潰される' && a2.k.some(k => /^x_/.test(k)), a2);
await pg.selectOption('[data-act="freq"]', 'count'); await wait(100);
ck('④ 頻度を変えると conf の欄を送る', await pg.evaluate(() => window.__push.at(-1)[0] === 'conf' && window.__push.at(-1)[1].freq === 'count'));
await wait(60); await pg.evaluate(() => { const M = window._murmursGetData(); for (let i = 0; i < 19; i++) M.unshift({ id: 'n' + i, ts: new Date(Date.now() - 30 + i).toISOString(), body: 'メモ' + i, tags: [] }); window.renderDashboard(); }); await wait(300);
ck('④ 「20件たまったら」: 19件では作らない', await pg.evaluate(() => window.__calls.length === 2));
await pg.evaluate(() => { window._murmursGetData().unshift({ id: 'n19', ts: new Date(Date.now() - 1).toISOString(), body: 'メモ19', tags: [] }); window.renderDashboard(); }); await wait(300);
ck('④ 20件で1回作る', await pg.evaluate(() => window.__calls.length === 3 && window.__calls[2].items.length === 20), await pg.evaluate(() => ({ n: window.__calls.length, items: window.__calls.at(-1).items.length, sums: Object.values(window.wkDash.raw().sums).map(x => [x.id, x.upTo]) })));
await pg.selectOption('[data-act="freq"]', 'manual');
await pg.evaluate(() => { for (let i = 0; i < 30; i++) window._murmursGetData().unshift({ id: 'z' + i, ts: new Date(Date.now() - 1).toISOString(), body: 'z', tags: [] }); window.renderDashboard(); }); await wait(300);
ck('④ 「押したときだけ」は自動で作らない', await pg.evaluate(() => window.__calls.length === 3));
const nsum = await pg.evaluate(() => Object.keys(window.wkDash.raw().sums).length);
await pg.evaluate(() => { window.__reply = { error: 'Gemini の枠切れ' }; }); await pg.click('[data-act="make"]'); await wait(300);
ck('④ 失敗したら理由を出し、何も保存しない', await pg.evaluate(n => /Gemini の枠切れ/.test(document.querySelector('.db-err')?.textContent || '') && Object.keys(window.wkDash.raw().sums).length === n, nsum));

console.log('── ⑤ 見た日の記録 ──');
await pg.evaluate(() => { const d = new Date(), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  window._playLogLoad = async () => ({ [k]: { BBBBBBBBBBB: 4, AAAAAAAAAAA: 1 }, '2020-01-01': { AAAAAAAAAAA: 50 } }); });
await pg.click('.db-w[data-k="top"] [data-act="per"][data-v="30"]'); await wait(300);
const t30 = await pg.evaluate(() => [...document.querySelectorAll('.db-w[data-k="top"] .db-row')].map(r => r.querySelector('.db-t').textContent + ':' + r.querySelector('.db-n').textContent));
ck('⑤ 「30日」は見た日の記録から数える（30日より前は入れない）', t30.join('|') === '教則B:4回|教則A:1回', t30);
ck('⑤ 動画を開くと見た日の記録に足す（vpanel.js の openVPanel から _playLogAdd）', fs.readFileSync(path.join(ROOT, 'js/vpanel.js'), 'utf8').includes("v.playCount = (v.playCount || 0) + 1;\n  window._playLogAdd?.(id);"));
ck('⑤ 記録は increment で足すだけ・オーナーだけ', /_playLogAdd = async function[\s\S]{0,200}wkIsOwner[\s\S]{0,300}FieldValue\.increment\(1\)/.test(fs.readFileSync(path.join(ROOT, 'js/firebase.js'), 'utf8')));

console.log('── ⑥ クラウドとの受け渡し ──');
const r6 = await pg.evaluate(() => { const L0 = window.wkDash.raw().layout;
  const pushA = window.wkDash.applyRemote({ layout: { list: [['today', 'S']], at: L0.at + 1000, all: 2 }, sums: {}, cards: {} }, 'u1', true);
  const L1 = window.wkDash.raw().layout;
  const pushB = window.wkDash.applyRemote({ layout: { list: [['recent', 'S']], at: 1 } }, 'u1', true);
  const pushC = window.wkDash.applyRemote({ layout: { list: [['notes', 'M']], at: 5, all: 2 } }, 'u9', true);
  return { L1: L1.list, a: pushA.map(x => x[0].join('.')), b: pushB.map(x => x[0].join('.')), c: pushC.length, Lc: window.wkDash.raw().layout.list }; });
ck('⑥ クラウドの方が新しければ採る', JSON.stringify(r6.L1) === '[["today","S"]]', r6);
ck('⑥ 手元の方が新しい欄だけ送り返す', r6.b.includes('layout') && !r6.a.includes('layout'), r6);
ck('⑥ ほかのアカウントの控えは使わない・送らない', r6.c === 0 && JSON.stringify(r6.Lc) === '[["notes","M"]]', r6);
const r6s = await pg.evaluate(() => { window.wkDash.applyRemote({ layout: { list: ['recent|M', 'free:ab|L'], at: Date.now() + 5e9, all: 2 } }, 'u9', false); return window.wkDash.raw().layout.list; });
ck('⑥ クラウドの並び（「キー|大きさ」の文字）を読む', JSON.stringify(r6s) === '[["recent","M"],["free:ab","L"]]', r6s);
ck('⑥ 送る値に配列の中の配列が無い（Firestore が断る形）', await pg.evaluate(() => { const bad = (v, a) => Array.isArray(v) ? (a || v.some(x => bad(x, true))) : (v && typeof v === 'object' ? Object.values(v).some(x => bad(x, false)) : false); return !window.__pushAll.some(x => bad(x[1], false)); }));
ck('⑥ 動画のデータは1文字も変えない', before === await pg.evaluate(() => JSON.stringify(window.videos)));

console.log('── ⑧ 自由なパーツは並びに無くても出る・前の並びには足りないパーツを1回だけ足す（v53.331）──');
await pg.evaluate(() => { window.__push.length = 0; window.wkDash.applyRemote({ layout: { list: [['today', 'L'], ['recent', 'S']], at: 10 }, cards: { k1: { id: 'k1', title: 'ほかの端末で作った', items: [], at: 20 }, k2: { id: 'k2', title: '隠したもの', items: [], hidden: true, at: 20 } } }, 'u1', false); window.renderDashboard(); });
await pg.waitForTimeout(200);
const r8 = await pg.evaluate(() => ({ ks: [...document.querySelectorAll('#dbg .db-w')].map(w => w.dataset.k), push: window.__push.map(x => x[0]), lay: window.wkDash.raw().layout }));
ck('⑧ ほかの端末で作った自由なパーツは、この端末の並びに入っていなくても出る', r8.ks.includes('free:k1'), r8.ks);
ck('⑧ 隠した印のある自由なパーツは出さない', !r8.ks.includes('free:k2'), r8.ks);
ck('⑧ 印の無い前の並びには、足りない用意したパーツを最後に足して1回だけ送る（今の並びの順・大きさはそのまま）', r8.lay.all === 2 && r8.lay.list[0][0] === 'today' && r8.lay.list[1][0] === 'recent' && r8.lay.list.length === 17 && r8.push.filter(x => x === 'layout').length === 1, JSON.stringify(r8));
await pg.evaluate(() => { window.__push.length = 0; window.renderDashboard(); }); await pg.waitForTimeout(150);
ck('⑧ 2回目からは足さない・送らない', await pg.evaluate(() => window.__push.length === 0));
await pg.click('#db-ed'); await pg.click('.db-w[data-k="free:k1"] [data-act="hide"]'); await pg.waitForTimeout(100);
ck('⑧ ✕ で隠すと、そのパーツに隠した印が付いて送られる（ほかの端末でも出ない）', await pg.evaluate(() => window.wkDash.raw().cards.k1.hidden === true && window.__push.some(x => x[0] === 'cards.k1') && !document.querySelector('.db-w[data-k="free:k1"]')));
await pg.click('#db-add'); await pg.click('[data-add="free:k1"]'); await pg.click('#db-dwx'); await pg.click('#db-ed');
ck('⑧ 「出す」で印が外れてまた出る', await pg.evaluate(() => !window.wkDash.raw().cards.k1.hidden && !!document.querySelector('.db-w[data-k="free:k1"]')));
console.log('── ⑦ スマホ ──');
await pg.evaluate(() => window.wkDash.applyRemote({ layout: { list: [['today', 'L'], ['aisum', 'L'], ['top', 'M'], ['murmur', 'M'], ['cal', 'S'], ['counter', 'S']], at: Date.now() + 9e6 } }, 'u1', false));
await pg.setViewportSize({ width: 390, height: 844 }); await pg.evaluate(() => window.renderDashboard()); await wait(300);
const sp = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, over: [...document.querySelectorAll('#dbg .db-w')].filter(w => w.getBoundingClientRect().right > 391).map(w => w.dataset.k), nav: getComputedStyle(document.getElementById('mnav-dashboard')).display }));
ck('⑦ 390px で横にはみ出さない・下のタブに出る', sp.sw <= 391 && !sp.over.length && sp.nav !== 'none', sp);
await pg.evaluate(() => window.wkDash.applyRemote({ layout: { list: [['cal', 'L']], at: Date.now() + 9e7 } }, 'u1', false)); await wait(200);
const cal = await pg.evaluate(() => { const c = document.querySelector('.db-cal'), td = c?.querySelector('i.td'); if (!c || !td) return null; const r = c.getBoundingClientRect(), t = td.getBoundingClientRect(); return { wide: c.scrollWidth > c.clientWidth, in: t.left >= r.left - 1 && t.right <= r.right + 1 }; });
ck('⑦ スマホで入りきらないカレンダー（大）は今日（右の端）が見えている', cal && cal.wide && cal.in, cal);
// ⑦ 指で ⠿ をドラッグして並べ替えられる（v53.332・オーナー「スマホでドラッグできない」。本物の指と同じ Input.dispatchTouchEvent で踏む）
await pg.evaluate(() => window.wkDash.applyRemote({ layout: { list: [['today', 'S'], ['stats', 'S'], ['top', 'S'], ['murmur', 'S']], at: Date.now() + 9e8 } }, 'u1', false)); await wait(200);
await pg.evaluate(() => { scrollTo(0, 0); if (!document.querySelector('.db-wrap.edit')) document.getElementById('db-ed').click(); }); await wait(150);
const cdp = await ctx.newCDPSession(pg); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const tg = await pg.locator('.db-w[data-k="stats"] .db-grip').boundingBox(), tt = await pg.locator('.db-w[data-k="today"]').boundingBox();
const tp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
const sx = tg.x + tg.width / 2, sy = tg.y + tg.height / 2, ex = tt.x + 40, ey = tt.y + 20;
await pg.evaluate(() => { window.__ev = []; ['pointerdown','pointermove','pointerup','pointercancel'].forEach(t => addEventListener(t, e => window.__ev.push(t + ':' + (e.target.className||e.target.tagName)), true)); }); await tp('touchStart', sx, sy); for (let i = 1; i <= 15; i++) { await tp('touchMove', sx + (ex - sx) * i / 15, sy + (ey - sy) * i / 15); await wait(16); } await tp('touchEnd'); await wait(200);
const tord = await pg.evaluate(() => [...document.querySelectorAll('#dbg .db-w')].map(w => w.dataset.k));
ck('⑦ スマホで ⠿ を指でドラッグして並べ替えられる', tord[0] === 'stats', [tord.slice(0,4), await pg.evaluate(() => window.__ev.slice(0,8)), sx, sy]);
// 行き先が画面の外: 下のパーツを画面の上の端まで持っていくと画面が動き、一番上に入れられる
await pg.evaluate(() => document.querySelector('.db-w[data-k="murmur"]').scrollIntoView({ block: 'center' })); await wait(150);
const mg = await pg.locator('.db-w[data-k="murmur"] .db-grip').boundingBox();
const mx = mg.x + mg.width / 2, my = mg.y + mg.height / 2;
await tp('touchStart', mx, my); for (let i = 1; i <= 10; i++) { await tp('touchMove', mx, my + (20 - my) * i / 10); await wait(16); }
for (let i = 0; i < 40; i++) { await tp('touchMove', mx, 60 + (i % 2)); await wait(20); } await tp('touchEnd'); await wait(200);
const tord2 = await pg.evaluate(() => [...document.querySelectorAll('#dbg .db-w')].map(w => w.dataset.k));
ck('⑦ 指で画面の上の端まで持っていくと画面が動き、画面の外の一番上に入れられる', tord2[0] === 'murmur', tord2.slice(0, 4));
await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
if (process.env.SHOT) { await pg.screenshot({ path: process.env.SHOT + '/dash-sp.png', fullPage: true }); await pg.setViewportSize({ width: 1400, height: 1000 }); await wait(200); await pg.evaluate(() => scrollTo(0, 0)); await wait(100); await pg.screenshot({ path: process.env.SHOT + '/dash-pc.png' }); }

console.log('── ⑨ 文の欄の高さを覚える（v53.351）──');
await pg.evaluate(() => { window.__push.length = 0; window.wkDash.applyRemote({ cards: { t9: { id: 't9', title: '目標', items: [{ type: 'text', text: 'a' }], at: Date.now() + 9e9 } } }, 'u1', false); window.renderDashboard(); });
await wait(300);
const h0 = await pg.evaluate(() => { const t = document.querySelector('.db-w[data-k="free:t9"] textarea'); t.scrollIntoView(); return t.offsetHeight; });
await wait(800);
ck('⑨ 描いただけでは高さを書かない・送らない', await pg.evaluate(() => !window.wkDash.raw().cards.t9.items[0].h && !window.__push.some(x => x[0] === 'cards.t9')));
const bx = await pg.evaluate(() => { const r = document.querySelector('.db-w[data-k="free:t9"] textarea').getBoundingClientRect(); return { x: r.right - 3, y: r.bottom - 3 }; });
await pg.mouse.move(bx.x, bx.y); await pg.mouse.down(); await pg.mouse.move(bx.x, bx.y + 120, { steps: 6 }); await pg.mouse.up();
await wait(1600);
const r9 = await pg.evaluate(() => ({ h: window.wkDash.raw().cards.t9.items[0].h, push: window.__push.some(x => x[0] === 'cards.t9' && x[1].items[0].h > 0) }));
ck('⑨ つまみで高さを変えると、その項目の h に入って送られる', r9.h >= h0 + 100 && r9.push, { h0, r9 });
await pg.evaluate(() => window.renderDashboard()); await wait(200);
const h2 = await pg.evaluate(() => document.querySelector('.db-w[data-k="free:t9"] textarea').offsetHeight);
ck('⑨ 描き直しても（ほかの端末で開いても）その高さで出る', Math.abs(h2 - r9.h) <= 2, { h2, r9 });

console.log('── ⑩ リンクの項目（v53.359）──');
await pg.setViewportSize({ width: 1300, height: 900 });
await pg.evaluate(() => {
  const A = window.videos.find(v => v.id === 'AAAAAAAAAAA'), B = window.videos.find(v => v.id === 'BBBBBBBBBBB'), C = window.videos.find(v => v.id === 'CCCCCCCCCCC');
  A.channel = 'Ch <b>1</b>'; A.pl = 'パス集'; B.channel = 'Ch2'; B.pl = 'パス集'; C.channel = 'Ch2'; C.pl = 'ほか';
  window._cvApplyLoadedViews([{ id: 'cv1', label: '手動リスト', viewType: 'table', saveMode: 'static', videoIds: ['BBBBBBBBBBB'], columns: [], rowData: {} }]);
  window.__opened = []; window.__ov = window.openVPanel; window.openVPanel = id => window.__opened.push(id);
  window.__push.length = 0;
  window.wkDash.applyRemote({ cards: { l1: { id: 'l1', title: 'みるどうが', items: [{ id: 'i0', type: 'check', text: 'のこす' }], at: Date.now() + 9e9 } } }, 'u1', false); window.switchTab('dashboard'); window.renderDashboard(); });
await wait(300);
const bef10 = await pg.evaluate(() => JSON.stringify([window.videos, window._cvGetViews().map(v => [v.id, v.label, v.videoIds])]));
const L1 = '.db-w[data-k="free:l1"]';
const addL = async k => { await pg.click(`${L1} [data-act="iadd"][data-t="link"]`); await pg.click(`#db-dl [data-lkk="${k}"]`); await wait(300); };
await addL('v'); await pg.locator('#uni-popup .uni-vc-row[onclick*="AAAAAAAAAAA"]').first().click(); await wait(400);
// v53.361 いつものフィルターの窓で選ぶ（自作の一覧は無い）
await pg.evaluate(() => { window.filters.channel.add('Ch2'); window.AF(); });
const fBef = await pg.evaluate(() => JSON.stringify(Object.entries(window.filters).map(([k, v]) => [k, v instanceof Set ? [...v] : v]).filter(x => x[1] && x[1].length)));
await addL('ch');
ck('⑩ チャンネルは、いつものフィルターの窓で選ぶ（自作の一覧・ノートに追加・カスタムビューとして保存は出ない）', await pg.evaluate(() => document.getElementById('uni-popup').classList.contains('open') && !document.getElementById('db-lkl') && document.querySelectorAll('#uni-popup .uni-lkadd[data-k="ch"]').length === 2 && !/ノートに追加|手動で選択/.test(document.getElementById('uni-popup').innerText) && [...document.querySelectorAll('#uni-popup .uni-save-modal-btn')].every(x => !x.offsetParent)));
if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/lk-ch.png' });
await pg.locator('#uni-popup .uni-row[data-k="channel"]', { hasText: 'Ch2' }).locator('.uni-nm').click(); await wait(200);
ck('⑩ 名前を押すと今までどおり絞り込み（プレイリストの列もそのチャンネルの分だけ）・まだ貼らない', await pg.evaluate(() => document.querySelectorAll('#uni-popup .uni-row[data-k="playlist"]').length === 2 && document.querySelectorAll('#uni-popup .uni-vc-row').length === 2 && window.wkDash.raw().cards.l1.items.length === 2), await pg.evaluate(() => document.getElementById('uni-content').innerText));
await pg.locator('#uni-popup .uni-row[data-k="channel"]', { hasText: '<b>1</b>' }).locator('.uni-lkadd').click(); await wait(200);
const fAft = await pg.evaluate(() => JSON.stringify(Object.entries(window.filters).map(([k, v]) => [k, v instanceof Set ? [...v] : v]).filter(x => x[1] && x[1].length)));
ck('⑩ ＋ で貼ると窓が閉じ、ライブラリの絞り込みは元のまま', fBef.includes('Ch2') && fBef === fAft && await pg.evaluate(() => !document.getElementById('uni-popup').classList.contains('open')), { fBef, fAft });
await addL('pl'); await pg.locator('#uni-popup .uni-row[data-k="playlist"]', { hasText: 'パス集' }).locator('.uni-lkadd').click(); await wait(200);
await pg.evaluate(() => window.uniOpen('src', 'lib')); await wait(100);
ck('⑩ ふだんのフィルターの窓には ＋ も案内も出ない', await pg.evaluate(() => !document.querySelector('#uni-popup .uni-lkadd, #uni-popup .uni-lknote') && !!document.querySelector('#uni-popup .uni-row')));
await pg.evaluate(() => window.uniClose()); await wait(950);
await addL('cv'); await pg.locator('#cv-picker-overlay .cv-picker-item', { hasText: '手動リスト' }).click(); await wait(300);
const it10 = await pg.evaluate(() => window.wkDash.raw().cards.l1.items);
ck('⑩ 4種類を貼れる・前の項目は残る・クラウドへ送る', it10.map(x => [x.type, x.lk, x.ref].join()).join('|') === 'check,,|link,v,AAAAAAAAAAA|link,ch,Ch <b>1</b>|link,pl,パス集|link,cv,cv1' && await pg.evaluate(() => window.__push.at(-1)?.[1].items.length === 5), it10);
ck('⑩ 名前・サムネ・本数が出る・名前の HTML は文字のまま', await pg.evaluate(S => { const e = document.querySelector(S); return !!e.querySelector('.db-lkth') && e.textContent.includes('Ch <b>1</b>') && e.textContent.includes('2本') && e.textContent.includes('手動リスト'); }, L1));
if (process.env.SHOT) { await pg.locator(L1).screenshot({ path: process.env.SHOT + '/dash-link.png' }); }
const go = async n => { await pg.evaluate(() => window.switchTab('dashboard')); await wait(200); await pg.locator(`${L1} [data-act="lgo"]`).nth(n).click(); await wait(700); };
await go(0); ck('⑩ 動画のリンクでその動画が開く', (await pg.evaluate(() => window.__opened.join())) === 'AAAAAAAAAAA');
const shown = () => pg.evaluate(() => ({ home: document.getElementById('homeTab').classList.contains('active'), cur: window._cvCurId?.() || null, ids: (window._libViewMode === 'org' ? [...document.querySelectorAll('#homeTab [id^="org-row-"]')].map(x => x.id.slice(8)) : [...document.querySelectorAll('#cardList .card-wrap, #cardList .card')].map(x => (x.outerHTML.match(/[ABCD]{11}/) || [])[0])).filter((x, i, a) => x && a.indexOf(x) === i).sort().map(x => x[0]).join('') }));
for (const mode of ['card', 'org']) {
  await pg.evaluate(m => { window.switchTab('home'); window._libView(m); window.wkSetSearchWord('zzz'); window.AF(); }, mode);
  await go(3); const s3 = await shown(); ck(`⑩ リストのリンクでそのリストが開く（${mode}）`, s3.home && s3.cur === 'cv1' && s3.ids === 'B', s3);
  await go(2); const s2 = await shown(); ck(`⑩ プレイリストのリンク: 開いていたリスト・検索語を外して全部の中から（${mode}）`, s2.home && !s2.cur && s2.ids === 'AB', s2);
  await pg.evaluate(() => { window.wkSetSearchWord('zzz'); window.AF(); });
  await go(1); const s1 = await shown(); ck(`⑩ チャンネルのリンク: 前の絞り込みは残らない（${mode}）`, s1.home && !s1.cur && s1.ids === 'A', s1);
}
ck('⑩ 動画・リストは1文字も変えない', bef10 === await pg.evaluate(() => JSON.stringify([window.videos, window._cvGetViews().map(v => [v.id, v.label, v.videoIds])])), { bef10, now: await pg.evaluate(() => JSON.stringify(window.videos)) });
console.log('── ⑪ ループ・Picks のリスト・ノート・タグ・URL のリンク（v53.360）──');
await pg.evaluate(() => {
  window.wkDrills.importMerge({ items: { dr1: { id: 'dr1', vid: 'AAAAAAAAAAA', title: 'ループ1', a: 10, b: 20, at: 5 } }, menus: { dm1: { id: 'dm1', name: '毎日のリスト', ids: ['dr1'], at: 5, created: 1 } } });
  window._notesGetRoot().push({ id: 'nn1', name: 'ノート1', blocks: [] });
  window.__urls = []; window.open = (u, t, f) => { window.__urls.push([u, t, f]); return null; };
  window.switchTab('dashboard'); });
await wait(200);
await addL('lp'); await pg.locator('#uni-popup .uni-vc-row', { hasText: 'ループ1' }).click(); await wait(300);
await addL('pk'); ck('⑪ Picks のリストは、いつものリストの窓で選ぶ（すべて・新しく作る・編集は出ない）', await pg.evaluate(() => { const o = document.getElementById('drl-picker-overlay'); return o.style.display === 'flex' && o.querySelectorAll('.cv-picker-item').length === 1 && !o.querySelector('.cv-picker-edit-btn'); }));
await pg.locator('#drl-picker-overlay .cv-picker-item', { hasText: '毎日のリスト' }).click(); await wait(80);
ck('⑪ ふだんの Picks のリストの窓は今までどおり', await pg.evaluate(() => { window.wkDrillPicker(); const o = document.getElementById('drl-picker-overlay'), r = o.querySelectorAll('.cv-picker-item').length === 3 && !!o.querySelector('.cv-picker-edit-btn'); window.wkDrillPickerClose(); return r; }));
const nBef = await pg.evaluate(() => JSON.stringify(window._notesGetRoot()));
await addL('nt'); ck('⑪ ノートは、いつものノートの一覧で選ぶ', await pg.evaluate(() => document.getElementById('notesVpSheet').classList.contains('vis') && !document.getElementById('notesVpSheet').innerText.includes('新しいノートを作成')));
await pg.click('#notesVpSheet [data-nid="nn1"]'); await wait(80);
ck('⑪ ノートには何も書かない・閉じる', nBef === await pg.evaluate(() => JSON.stringify(window._notesGetRoot())) && await pg.evaluate(() => !document.getElementById('notesVpSheet').classList.contains('vis')));
await pg.evaluate(() => window.tagOptAdd('pos', 'ハーフガード'));
await addL('tg'); if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/lk-tg.png' });
await pg.locator('#uni-popup .uni-row', { hasText: 'ハーフガード' }).locator('.uni-lkadd').first().click(); await wait(200);
await addL('url'); await pg.fill('#db-lku [name=u]', 'javascript:alert(1)'); await pg.click('#db-lku button'); await wait(50);
ck('⑪ http 以外の URL は貼れない', (await pg.evaluate(() => window.wkDash.raw().cards.l1.items.length)) === 9);
await pg.fill('#db-lku [name=u]', 'example.com/a'); await pg.fill('#db-lku [name=t]', '道場'); await pg.click('#db-lku button'); await wait(100);
const it11 = await pg.evaluate(() => window.wkDash.raw().cards.l1.items.slice(5));
ck('⑪ 5種類を貼れる', it11.map(x => [x.lk, x.ref, x.text].join()).join('|') === 'lp,dr1,ループ1|pk,dm1,毎日のリスト|nt,nn1,ノート1|tg,ハーフガード,ハーフガード|url,https://example.com/a,道場' && it11[3].gid, it11);
if (process.env.SHOT) await pg.locator(L1).screenshot({ path: process.env.SHOT + '/dash-link.png' });
await go(7); ck('⑪ タグのリンク: そのタグの動画だけ', (await shown()).ids === 'ABC', await shown());
await go(5); ck('⑪ Picks のリストのリンク', await pg.evaluate(() => document.getElementById('drillsTab').classList.contains('active') && document.getElementById('drillsTab').textContent.includes('毎日のリスト')));
await go(6); ck('⑪ ノートのリンク', await pg.evaluate(() => document.getElementById('notesTab').classList.contains('active') && window._notesActiveId() === 'nn1'), await pg.evaluate(() => [[...document.querySelectorAll('.tab-panel.active')].map(x => x.id).join(), window.openVPanelId, String(window._notesOpenNote).slice(0,80), window._notesActiveId(), window._notesGetRoot().length]));
await go(8); ck('⑪ URL は別のタブで開く', await pg.evaluate(() => JSON.stringify(window.__urls)) === JSON.stringify([['https://example.com/a', '_blank', 'noopener,noreferrer']]));
await go(4); ck('⑪ ループのリンク: その動画が開く', (await pg.evaluate(() => window.__opened.at(-1))) === 'AAAAAAAAAAA');
await pg.evaluate(() => { const g = window.wkDash.raw().cards.l1.items[8].gid; window.__ren = window.wkDash.renameTag(g, 'ハーフガード', 'ハーフ'); });
ck('⑪ タグの名前を変えるとリンクも新しい名前・取り消しで戻る', await pg.evaluate(() => { const r = () => window.wkDash.raw().cards.l1.items[8].ref; const a = r(); window.wkDash.restoreTag(window.__ren); return a === 'ハーフ' && r() === 'ハーフガード'; }));
await pg.evaluate(() => { const i = window.videos.findIndex(v => v.id === 'AAAAAAAAAAA'); window.videos.splice(i, 1); window.__toasts.length = 0; }); await go(0);
ck('⑩ 無くなったリンク先は知らせるだけ（名前は残る）', await pg.evaluate(S => window.__toasts.some(x => x.includes('リンク先が見つかりません')) && document.querySelector(S + ' .db-lk.gone')?.textContent.includes('教則A'), L1));
await pg.setViewportSize({ width: 390, height: 844 }); await wait(200);
ck('⑩ 390px で横にはみ出さない', await pg.evaluate(() => document.documentElement.scrollWidth <= 391));
for (const k of ['ch', 'pl', 'tg']) { await pg.evaluate(() => window.switchTab('dashboard')); await addL(k); const r = await pg.evaluate(k => { const b = document.querySelector(`#uni-popup .uni-lkadd[data-k="${k}"]`), x = b.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.right), b === document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2)]; }, k);
  ck(`⑩ 390px でも開いた時点で ＋ が画面の中にあって押せる（${k}）`, r[0] >= 0 && r[1] <= 390 && r[2], r); if (process.env.SHOT) await pg.screenshot({ path: `${process.env.SHOT}/lk-m-${k}.png` }); await pg.evaluate(() => window.uniClose()); await wait(100); }

ck('JSエラーなし', errs.length === 0, errs);
await b.close(); srv.close();
console.log(fail ? `✗ ${fail}件` : '✓ Dashboard: 問題なし');
process.exit(fail ? 1 : 0);
