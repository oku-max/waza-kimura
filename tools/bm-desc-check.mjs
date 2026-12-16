// ═══ ブックマークの説明（v53.199・オーナー決定「要約という概念はなくす。ブックマークの詳細説明と解説ノート、メモは自分用」）═══
// 使い方: node tools/bm-desc-check.mjs
// 本物の index.html で（AI のサーバーは偽物）:
//   ① 説明の分量: なし／短く／ふつう／くわしく・それぞれに見本・選んだものはこの端末に覚える・自動ブックマークは AI に desc を渡す
//   ② あとから説明を入れる窓（なしは出ない）・キャンセルは何も書かない・AI も呼ばない
//   ③ 既定は説明が空のブックマークだけ・AI には番号で頼む・書くのは note だけ・メモとほかの欄は1文字も変えない
//   ④ AI が空・知らない番号・頼んでいない番号を返しても書かない（空で上書きしない）
//   ⑤ 待っている間に手で書いた説明は上書きしない
//   ⑥ 元に戻す: 「元に戻す」の文字を押したときだけ・その後に手で直した説明は戻さない
//   ⑦ 「説明がある分も作り直す」: 入れ替える。AI が返さなかった分は前の説明のまま
//   ⑧ くわしく: 改行（箇条書き）を残す
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 120秒で打ち切り'); process.exit(3); }, 120000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8311;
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
  const doc=(id)=>({ get:()=>p(String(id||'').startsWith('ytsub_') && window.__ytSubs ? {exists:true,data:()=>({tracks:{ja:{srt:SRT}}})} : {exists:false,data:()=>({})}), set:()=>p(), update:()=>p(), delete:()=>p(), collection, onSnapshot:()=>noop });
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
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 400) : '')); if (!ok) fail++; };
const wait = ms => pg.waitForTimeout(ms);
const ID = 'AAAAAAAAAAA';
await pg.evaluate(() => {
  window.__ytSubs = true;
  window.videos.length = 0;
  window.videos.push({ id:'AAAAAAAAAAA', ytId:'AAAAAAAAAAA', pt:'youtube', title:'教則A', duration: 1200, tb:[], cat:['x'], pos:[], tags:['t'], memo:'<div>自分のメモ</div>',
    bookmarks:[{time:0,label:'イントロ',note:''},{time:120,label:'姿勢',note:'手で書いた説明',star:2},{time:300,label:'腕',note:''},{time:500,label:'脚',note:'',auto:true}] });
  window.__me = { uid:'u1', email:'owner@example.com', getIdToken: async () => 'tok' };
  window._firebaseCurrentUser = () => window.__me;
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  window.__toasts = []; window.toast = m => { window.__toasts.push(String(m)); };
  window.__calls = []; window.__reply = null; window.__gate = null;
  const orig = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    if (String(u) !== '/api/ai-summary') return orig(u, o);
    const body = JSON.parse(o.body); window.__calls.push(body);
    if (window.__gate) await window.__gate;
    const rep = typeof window.__reply === 'function' ? window.__reply(body) : window.__reply;
    return { ok: true, status: 200, json: async () => rep || { error: 'x' } };
  };
});
await pg.evaluate(id => window.openVPanel(id), ID); await wait(900);
const vid = () => pg.evaluate(() => JSON.parse(JSON.stringify(window.videos[0])));
const notes = async () => (await vid()).bookmarks.map(b => b.note);
const rest = v => { const c = JSON.parse(JSON.stringify(v)); c.bookmarks = c.bookmarks.map(b => ({ ...b, note: null })); delete c.lastPlayed; delete c.playCount; return JSON.stringify(c); };
const reply = pts => pg.evaluate(p => { window.__reply = { summary: JSON.stringify({ points: p }), costUsd: 0.01 }; }, pts);
const base = await vid();

console.log('── ① 説明の分量 ──');
const k = await pg.evaluate(() => { const K = window._vpChapKit; const d = document.createElement('div'); d.innerHTML = K.descPickHTML(K.descKey()); document.body.appendChild(d);
  const out = { keys: K.descKeys, def: K.descKey(), labels: [...d.querySelectorAll('.vp-chap-desc-opt')].map(b => b.textContent), samples: {} };
  K.descPickWire(d, x => K.descSet(x));
  for (const b of d.querySelectorAll('.vp-chap-desc-opt')) { b.click(); out.samples[b.dataset.d] = d.querySelector('.vp-chap-desc-sample').textContent; }
  out.ls = localStorage.getItem('wk_chapDesc'); out.cur = K.descKey(); d.remove(); K.descSet('short'); return out; });
ck('① つけない・短く・ふつう・くわしく の4つ', JSON.stringify(k.labels) === '["つけない","短く","ふつう","くわしく"]' && JSON.stringify(k.keys) === '["none","short","mid","long"]', k);
ck('① 何も選んでいなければ「短く」（今までと同じ）', k.def === 'short', k.def);
ck('① 短く・ふつう・くわしく に見本が出て、長さがその順', k.samples.short.length > 10 && k.samples.mid.length > k.samples.short.length && k.samples.long.length > k.samples.mid.length, k.samples);
ck('① 選んだものはこの端末に覚える', k.ls === 'long' && k.cur === 'long', k);
await pg.evaluate(async id => { await window.vpGenChapters(id, { silent: true, via: 'sub', grain: 20, desc: 'long' }); }, ID);
const c1 = await pg.evaluate(() => window.__calls.splice(0));
ck('① 自動ブックマークは AI に分量（desc）を渡す', c1.length === 1 && c1[0].chapOpts?.desc === 'long' && c1[0].source !== 'bmdesc', c1.map(c => [c.source, c.chapOpts]));
ck('① AI が失敗しても動画は変わらない', JSON.stringify(await vid()) === JSON.stringify(base));

await pg.evaluate(() => { window.__saves = 0; });
console.log('── ② あとから説明を入れる窓 ──');
let pr = pg.evaluate(id => window.vpBmDescAuto(id), ID); await pg.waitForSelector('#vp-bmdesc-bg');
const d2 = await pg.evaluate(() => { const g = document.getElementById('vp-bmdesc-bg'); return { opts: [...g.querySelectorAll('.vp-chap-desc-opt')].map(b => b.textContent),
  tg: g.querySelector('#vp-bmdesc-target').textContent, all: g.querySelector('#vp-bmdesc-all').checked, sample: g.querySelector('.vp-chap-desc-sample').textContent.length }; });
ck('② 分量は 短く・ふつう・くわしく（なしは出ない）・見本つき', JSON.stringify(d2.opts) === '["短く","ふつう","くわしく"]' && d2.sample > 10, d2);
ck('② 「説明が空の3件に入れます（説明がある1件は変えません）」・作り直すのチェックは外れている', /空の3件/.test(d2.tg) && /ある1件は変えません/.test(d2.tg) && !d2.all, d2);
await pg.click('#vp-bmdesc-cancel'); const r2 = await pr;
ck('② キャンセル: AI を呼ばない・何も書かない・保存しない', r2.skipped && await pg.evaluate(() => window.__calls.length === 0 && window.__saves === 0) && JSON.stringify(await vid()) === JSON.stringify(base), r2);

console.log('── ③④ 空のブックマークだけ・番号で・note だけ ──');
// 1=イントロ(空) 2=姿勢(説明あり・頼まない) 3=腕(空) 4=脚(空)
await reply([{ i: 1, text: '  襟を深く持つ  ' }, { i: 2, text: '頼んでいないのに返ってきた' }, { i: 3, text: '' }, { i: 9, text: '無い番号' }, { i: 4, text: '膝を乗せる' }, { i: 4, text: '同じ番号が2回' }]);
pr = pg.evaluate(id => window.vpBmDescAuto(id), ID); await pg.waitForSelector('#vp-bmdesc-bg'); await pg.click('#vp-bmdesc-ok'); const r3 = await pr; await wait(200);
const c3 = (await pg.evaluate(() => window.__calls.splice(0)))[0], v3 = await vid();
ck('③ AI に source:bmdesc・分量・字幕・ブックマークの名前と「頼むか」を渡す', c3 && c3.source === 'bmdesc' && c3.desc === 'short' && /グリップ/.test(c3.transcript) && JSON.stringify(c3.items.map(x => [x.label, x.want])) === '[["イントロ",true],["姿勢",false],["腕",true],["脚",true]]', c3);
ck('③ 空だった2件に入る（前後の空白は落とす）', v3.bookmarks[0].note === '襟を深く持つ' && v3.bookmarks[3].note === '膝を乗せる', v3.bookmarks.map(b => b.note));
ck('④ 説明があったブックマークは、AI が返しても変えない', v3.bookmarks[1].note === '手で書いた説明');
ck('④ AI が空を返したブックマークは空のまま（書かない）・無い番号は捨てる', v3.bookmarks[2].note === '' && v3.bookmarks.length === 4);
ck('③ 書くのは note だけ（メモ・★・auto・タグ・ほかの欄は1文字も同じ）', rest(v3) === rest(base) && v3.memo === '<div>自分のメモ</div>', [rest(v3), rest(base)]);
ck('③ 保存は1回・結果は2件', r3.ok && r3.n === 2 && await pg.evaluate(() => window.__saves === 1), r3);
const dk = await pg.evaluate(() => { const d = document.getElementById('vp-ai-dock'); return { txt: d?.textContent || '', go: d?.querySelector('[data-go]')?.textContent || '' }; });
ck('③ 帯に「説明を2件入れました」「1件は字幕から読み取れず、変えていません」「元に戻す」', /説明を2件入れました/.test(dk.txt) && /1件は字幕から読み取れず/.test(dk.txt) && dk.go === '元に戻す', dk);
await pg.evaluate(id => window.vpBmNoteSet?.(id, 'all'), ID); await wait(200);
ck('③ 一覧にも出る（説明を全部表示にすると見える）', await pg.evaluate(id => [...document.querySelectorAll('#vp-bm-section-' + id + ' .vp-bm-note')].some(e => /襟を深く持つ/.test(e.textContent)), ID));

console.log('── ⑥ 元に戻す ──');
await pg.evaluate(() => { window.videos[0].bookmarks[3].note = '膝を乗せる（自分で直した）'; });
await pg.evaluate(() => { const r = document.querySelector('#vp-ai-dock [data-go]').parentElement; r.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await wait(150);
ck('⑥ 帯の「元に戻す」以外の所を押しても戻さない', (await notes())[0] === '襟を深く持つ');
await pg.click('#vp-ai-dock [data-go]'); await wait(200);
const n6 = await notes();
ck('⑥ 「元に戻す」: 入れた説明が前（空）に戻る', n6[0] === '', n6);
ck('⑥ その後に手で直した説明は戻さない・前からの説明もそのまま', n6[3] === '膝を乗せる（自分で直した）' && n6[1] === '手で書いた説明', n6);

console.log('── ⑤ 待っている間に手で書いた説明は上書きしない ──');
await pg.evaluate(() => { window.__saves = 0; window.__gate = new Promise(r => { window.__open = r; }); });
await reply([{ i: 1, text: 'AI の説明1' }, { i: 3, text: 'AI の説明3' }]);
pr = pg.evaluate(id => window.vpBmDescAuto(id, { desc: 'short' }), ID); await wait(400);
ck('⑤ 作成中は帯に出る・もう1つは始めない', await pg.evaluate(() => /説明を作成中/.test(document.getElementById('vp-ai-dock')?.textContent || '') && !!window.vpBmDescBusy()));
await pg.evaluate(() => { window.videos[0].bookmarks[0].note = '待っている間に自分で書いた'; window.__open(); }); await pr; await wait(150);
const n5 = await notes();
ck('⑤ 自分で書いた方が残る・ほかの空の1件には入る', n5[0] === '待っている間に自分で書いた' && n5[2] === 'AI の説明3', n5);
await pg.evaluate(() => { window.__gate = null; window.__calls.length = 0; });

console.log('── ⑦ 説明がある分も作り直す ──');
await reply([{ i: 1, text: '作り直し1' }, { i: 2, text: '' }, { i: 3, text: '作り直し3' }]);
pr = pg.evaluate(id => window.vpBmDescAuto(id), ID); await pg.waitForSelector('#vp-bmdesc-bg');
await pg.click('#vp-bmdesc-all'); const t7 = await pg.evaluate(() => document.getElementById('vp-bmdesc-target').textContent);
await pg.evaluate(() => [...document.querySelectorAll('#vp-bmdesc-bg .vp-chap-desc-opt')].find(b => b.dataset.d === 'mid').click());
await pg.click('#vp-bmdesc-ok'); await pr; await wait(150);
const c7 = (await pg.evaluate(() => window.__calls.splice(0)))[0], n7 = await notes();
ck('⑦ 「4件のブックマーク全部に入れます」・全部を頼む・選んだ分量（ふつう）', /4件のブックマーク全部/.test(t7) && c7.items.every(x => x.want) && c7.desc === 'mid', [t7, c7 && c7.desc]);
ck('⑦ 返ってきた分は入れ替える', n7[0] === '作り直し1' && n7[2] === '作り直し3', n7);
ck('⑦ AI が空を返した・返さなかった分は前の説明のまま（中身→空にしない）', n7[1] === '手で書いた説明' && n7[3] === '膝を乗せる（自分で直した）', n7);
ck('⑦ 窓で選んだ分量をこの端末に覚える', await pg.evaluate(() => localStorage.getItem('wk_chapDesc') === 'mid'));
await pg.click('#vp-ai-dock [data-go]'); await wait(150);
ck('⑦ 元に戻すと前の説明に戻る', JSON.stringify(await notes()) === JSON.stringify(['待っている間に自分で書いた', '手で書いた説明', 'AI の説明3', '膝を乗せる（自分で直した）']), await notes());

console.log('── ⑧ くわしく: 改行を残す ──');
await pg.evaluate(() => { window.videos[0].bookmarks[0].note = ''; });
await reply([{ i: 1, text: '要点を1文。\\n・手順その1\n・手順その2' }]);
await pg.evaluate(id => window.vpBmDescAuto(id, { desc: 'long' }), ID); await wait(150);
const n8 = (await notes())[0];
ck('⑧ 改行が残る（文字の \\n も改行に直す）', n8 === '要点を1文。\n・手順その1\n・手順その2', n8);
const v9 = await vid();
ck('メモは最初から最後まで1文字も変わらない・ブックマークの数と時刻・名前も同じ', v9.memo === base.memo && JSON.stringify(v9.bookmarks.map(b => [b.time, b.label])) === JSON.stringify(base.bookmarks.map(b => [b.time, b.label])));
ck('JSエラーなし', errs.length === 0, errs);
await b.close(); srv.close();
console.log(fail ? `\n✗ ${fail}件の失敗` : '\n✓ ブックマークの説明: 問題なし');
process.exit(fail ? 1 : 0);
