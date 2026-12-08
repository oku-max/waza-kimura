// ═══ 解説ノート（v53.200・js/vp-ainote.js・オーナー決定 mock-ainote.html の A＋B）═══
// 使い方: node tools/ainote-check.mjs
// 本物の index.html で（AI のサーバーとクラウドは偽物。クラウドは書いたものを覚える）:
//   ① 動画パネルに「解説」の欄（ブックマークとメモの間）・まだ無ければ「解説を作る」・開いただけでは AI を呼ばず何も書かない
//   ② 字幕が無い動画では作れない
//   ③ 作る: AI には字幕を渡す・保存は ainote_<動画id> の1件と索引の1欄だけ・動画（メモ・ブックマーク）は1文字も同じ・動画の保存を呼ばない
//   ④ ▶時刻で動画が飛ぶ・動画の長さより後ろの時刻は出さない・パートの開閉・判断の地図
//   ⑤ AI が空・壊れた返事を返したら保存しない（今ある解説を空で上書きしない）
//   ⑥ 作り直す: 確かめる（やめれば AI を呼ばない）・できたら入れ替え・「前の解説に戻す」・その後に作り直していたら戻さない
//   ⑦ 今の解説を読めないとき（通信の失敗）は作り始めない・「無い」と言わない
//   ⑧ クラウドに書けなかったら、画面も前のまま
//   ⑨ 索引は1件ぶん足すだけ（ほかの動画の分を消さない）
//   ⑩ ⛶ で大きく読む（メモ・ブックマークを隠すだけ・メモは変えない）・畳むと題が見出しに出る
//   ⑪ ⚙ の AI に「解説ノート」・オーナーでなければ欄も行も出ない・作れない
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 150秒で打ち切り'); process.exit(3); }, 150000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8312;
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  if (p === '/api/yt-videos') { r.writeHead(200, {'Content-Type':'application/json'}); return r.end('{"items":[]}'); }
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, {'Content-Type': MIME[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, locale: 'ja-JP' });
await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => r.abort());
// 偽のクラウド: users/{uid}/data/{id} を window.__fs（Map）に覚える。set(merge) は入れ物（map）を重ね、配列は入れ替える（本物と同じ）
const FB_STUB = `(function(){ if (window.firebase) return;
  const noop=()=>{}; const p=(v)=>Promise.resolve(v);
  const SRT='1\\n00:00:01,000 --> 00:00:04,000\\nこんにちは\\n\\n2\\n00:01:30,000 --> 00:01:39,000\\nグリップの話\\n\\n3\\n00:05:00,000 --> 00:05:09,000\\nスイープ\\n';
  window.__fs = new Map(); window.__fsLog = []; window.__fsFailRead = false; window.__fsFailWrite = false;
  const merge=(a,b)=>{ const o=Object.assign({}, a); for (const k in b){ const x=b[k]; o[k]=(x&&typeof x==='object'&&!Array.isArray(x)&&a&&a[k]&&typeof a[k]==='object'&&!Array.isArray(a[k]))?merge(a[k],x):x; } return o; };
  const doc=(id)=>({ id,
    get:()=>{ id=String(id||'');
      if (id.startsWith('ytsub_')) return p(window.__ytSubs && window.__ytSubs[id.slice(6)] ? {exists:true,data:()=>({tracks:{ja:{srt:SRT}}})} : {exists:false,data:()=>({})});
      if (id.startsWith('ainote')) { window.__fsLog.push(['get',id]); if (window.__fsFailRead) return Promise.reject(new Error('offline'));
        const d=window.__fs.get(id); return p(d?{exists:true,data:()=>JSON.parse(JSON.stringify(d))}:{exists:false,data:()=>undefined}); }
      return p({exists:false,data:()=>({})}); },
    set:(v,o)=>{ id=String(id||''); if (!id.startsWith('ainote')) return p();
      window.__fsLog.push(['set',id,!!(o&&o.merge)]); if (window.__fsFailWrite) return Promise.reject(new Error('denied'));
      v=JSON.parse(JSON.stringify(v)); window.__fs.set(id, o&&o.merge&&window.__fs.get(id) ? merge(window.__fs.get(id), v) : v); return p(); },
    update:()=>p(), delete:()=>p(), collection, onSnapshot:()=>noop });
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
let dialogs = 0; pg.on('dialog', d => { dialogs++; d.dismiss().catch(() => {}); });
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 500) : '')); if (!ok) fail++; };
const wait = ms => pg.waitForTimeout(ms);
const SHOT = process.env.SHOT; const shot = async n => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await pg.screenshot({ path: path.join(SHOT, n + '.png') }); } };
const A = 'AAAAAAAAAAA', B = 'BBBBBBBBBBB', C = 'CCCCCCCCCCC';
const NOTE1 = { headline: '核心その1', lead: 'つなぐ考え方', map: true, sections: [
  { type: 'procedure', name: 'クロスカラー', start: '0:01', end: '1:39', when: '最初の狙い', why: 'なぜなら', steps: [{ text: '腰を押さえる', t: '1:30' }, { text: '長さの外', t: '59:00' }], ng: [{ text: '回りすぎ', t: '5:00' }] },
  { type: 'theory', name: '原則', start: '5:00', end: '5:09', when: '', why: '', points: [{ text: '要点', t: '5:00' }] },
  { type: 'procedure', name: '', why: '名前が無いので捨てる' } ],
  common: ['共通点1'], check: [{ q: '問い', a: '答え' }] };
const NOTE2 = { headline: '核心その2', lead: '', map: false, sections: [{ type: 'drill', name: 'ドリル', points: ['やり方'] }], common: [], check: [] };
await pg.evaluate(() => {
  window.__ytSubs = { AAAAAAAAAAA: 1, CCCCCCCCCCC: 1 };
  window.videos.length = 0;
  const mk = (id, t) => ({ id, ytId: id, pt: 'youtube', title: t, duration: 1200, tb: [], cat: ['x'], pos: [], tags: ['t'], memo: '<div>自分のメモ</div>',
    bookmarks: [{ time: 0, label: 'イントロ', note: '手で書いた説明', star: 2 }, { time: 120, label: '姿勢', note: '' }] });
  window.videos.push(mk('AAAAAAAAAAA', '教則A'), mk('BBBBBBBBBBB', '教則B'), mk('CCCCCCCCCCC', '教則C'));
  window.__me = { uid: 'u1', email: 'owner@example.com', getIdToken: async () => 'tok' };
  window._firebaseCurrentUser = () => window.__me;
  window.__owner = true; window.wkIsOwner = () => window.__owner; if (window._vpAiKit) window._vpAiKit.isOwner = () => window.__owner;
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  window.__toasts = []; window.toast = m => { window.__toasts.push(String(m)); };
  window.__calls = []; window.__reply = null;
  const orig = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    if (String(u) !== '/api/ai-summary') return orig(u, o);
    const body = JSON.parse(o.body); window.__calls.push(body);
    const rep = typeof window.__reply === 'function' ? window.__reply(body) : window.__reply;
    return { ok: true, status: 200, json: async () => rep || { error: 'x' } };
  };
  window.__seeks = []; window._vpNoteKit.seek = s => window.__seeks.push(s);
});
const open = async id => { await pg.evaluate(id => window.openVPanel(id), id); await wait(900); };
// 動画パネルを開くと視聴の記録（最後に見た日時など）が付く。比べるのは自分の中身（題・メモ・ブックマーク・仕切り・タグ）
const vids = () => pg.evaluate(() => JSON.stringify(window.videos.map(v => [v.id, v.title, v.memo, v.bookmarks, v.bmDividers, v.tb, v.cat, v.pos, v.tags, v.tg, v.cf])));
const saves = () => pg.evaluate(() => window.__saves);
const fsGet = k => pg.evaluate(k => { const d = window.__fs.get(k); return d ? JSON.parse(JSON.stringify(d)) : null; }, k);
const calls = () => pg.evaluate(() => window.__calls.length);
const sets = () => pg.evaluate(() => window.__fsLog.filter(x => x[0] === 'set').length);
const reply = n => pg.evaluate(n => { window.__reply = typeof n === 'string' ? { summary: n } : { summary: JSON.stringify(n), costUsd: 0.01 }; }, n);
const before = await vids();

console.log('① 解説の欄');
await open(A);
const s1 = await pg.evaluate(id => { const row = document.getElementById('vp-note-row-' + id), bm = document.getElementById('vp-bm-section-' + id), memo = document.getElementById('vp-memo-row-' + id);
  return { row: !!row, vis: row && row.offsetParent !== null, order: !!(row && bm && memo && (bm.compareDocumentPosition(row) & 4) && (row.compareDocumentPosition(memo) & 4)),
    gen: !!row?.querySelector('[data-an-gen]:not([disabled])'), txt: row?.textContent || '' }; }, A);
ck('欄がブックマークとメモの間に出る', s1.row && s1.vis && s1.order, s1);
ck('まだ無い → 「解説を作る」', s1.gen && /まだありません/.test(s1.txt), s1);
ck('開いただけでは AI を呼ばない・何も書かない', await calls() === 0 && await sets() === 0);

console.log('② 字幕が無い動画');
await open(B);
const s2 = await pg.evaluate(id => { const row = document.getElementById('vp-note-row-' + id); return { dis: !!row?.querySelector('[data-an-gen][disabled]'), txt: row?.textContent || '' }; }, B);
ck('押せない・「先に字幕生成が必要です」', s2.dis && /先に字幕生成が必要です/.test(s2.txt), s2);
const r2 = await pg.evaluate(id => window.wkAiNoteGen(id, { silent: true }), B);
ck('直接呼んでも作らない（AI に送らない・書かない）', !r2.ok && await calls() === 0 && await sets() === 0, r2);

console.log('③ 作る');
await open(A);
await reply(NOTE1);
const sv0 = await saves();
await pg.click(`#vp-note-row-${A} [data-an-gen]`); await wait(700);
const c3 = await pg.evaluate(() => window.__calls[0]);
ck('AI には source:ainote と字幕を渡す', c3 && c3.source === 'ainote' && /\[1:30\]/.test(c3.transcript || '') && c3.title === '教則A', c3 && { s: c3.source, t: (c3.transcript || '').slice(0, 80) });
const d3 = await fsGet('ainote_' + A), i3 = await fsGet('ainoteIndex');
ck('保存は ainote_<動画id>', d3 && d3.vid === A && d3.note.headline === '核心その1' && d3.note.sections.length === 2 && d3.at > 0, d3);
ck('名前の無いパートは保存しない・動画の長さより後ろの時刻は null', d3 && d3.note.sections[0].steps[1].t === null && d3.note.sections[0].steps[0].t === 90, d3 && d3.note.sections[0].steps);
ck('索引に1欄', i3 && i3.items && i3.items[A] && i3.items[A].head === '核心その1' && Object.keys(i3.items).length === 1, i3);
ck('動画（メモ・ブックマーク）は1文字も同じ・動画の保存を呼ばない', await vids() === before && await saves() === sv0);
const h3 = await pg.evaluate(id => { const el = document.getElementById('vp-note-' + id); return { hl: el.querySelector('.an-hl')?.textContent, secs: el.querySelectorAll('.an-tq').length, map: el.querySelectorAll('.an-map-r').length,
  chips: [...el.querySelectorAll('.an-chip')].map(c => c.dataset.anT), shut: [...el.querySelectorAll('.an-tq')].map(x => x.classList.contains('shut')), regen: !!el.querySelector('[data-an-regen]'), q: el.querySelectorAll('details.an-q').length }; }, A);
ck('題・パート2つ（1つ目だけ開く）・地図・理解チェック・作り直す', h3.hl === '核心その1' && h3.secs === 2 && h3.shut[0] === false && h3.shut[1] === true && h3.map === 1 && h3.q === 1 && h3.regen, h3);
ck('▶時刻は 90・300・300（長さの外は出さない）', JSON.stringify(h3.chips) === JSON.stringify(['90', '300', '300']), h3.chips);

await shot('1-pc-section');
console.log('④ 押す');
await pg.click(`#vp-note-${A} .an-chip[data-an-t="90"]`);
ck('▶時刻でその場面へ', JSON.stringify(await pg.evaluate(() => window.__seeks)) === '[90]');
await pg.click(`#vp-note-${A} [data-an-tog="1"]`);
ck('パートを開ける', await pg.evaluate(id => !document.querySelector(`#vp-note-${id} [data-an-sec="1"]`).classList.contains('shut'), A));
await pg.click(`#vp-note-${A} [data-an-all]`);
ck('すべて閉じる', await pg.evaluate(id => [...document.querySelectorAll(`#vp-note-${id} .an-tq`)].every(x => x.classList.contains('shut')), A));
await pg.click(`#vp-note-${A} [data-an-map="0"]`);
ck('地図を押すとそのパートが開く', await pg.evaluate(id => !document.querySelector(`#vp-note-${id} [data-an-sec="0"]`).classList.contains('shut'), A));
ck('押しても何も書かない', await sets() === 2 && await vids() === before && await saves() === sv0, await sets());

console.log('⑤ AI が空・壊れた返事');
const keep = JSON.stringify(await fsGet('ainote_' + A));
for (const bad of [{ headline: 'x', sections: [] }, 'これはJSONではない', { sections: [{ name: '', why: '' }] }]) {
  await reply(bad); const n0 = await sets();
  const r = await pg.evaluate(id => window.wkAiNoteGen(id, { yes: true, silent: true }), A);
  ck('保存しない・今の解説はそのまま: ' + JSON.stringify(bad).slice(0, 30), !r.ok && await sets() === n0 && JSON.stringify(await fsGet('ainote_' + A)) === keep, r);
}
ck('理由が欄に出る・解説も出たまま', await pg.evaluate(id => { const el = document.getElementById('vp-note-' + id); return !!el.querySelector('.an-fail') && el.querySelector('.an-hl')?.textContent === '核心その1'; }, A));

console.log('⑥ 作り直す');
await reply(NOTE2);
let n = await calls(); dialogs = 0;
await pg.click(`#vp-note-${A} [data-an-regen]`); await wait(400);
ck('確かめる。やめれば AI を呼ばない', dialogs === 1 && await calls() === n && JSON.stringify(await fsGet('ainote_' + A)) === keep, { dialogs });
const sv6 = await saves();
const r6 = await pg.evaluate(async id => { const r = await window.wkAiNoteGen(id, { yes: true, silent: true }); window.__undo = r.undo; return { ok: r.ok, undo: !!r.undo }; }, A);
const d6 = await fsGet('ainote_' + A);
ck('入れ替わる（前の欄が残らない）', r6.ok && d6.note.headline === '核心その2' && d6.note.sections.length === 1 && d6.note.common.length === 0 && d6.note.map === false && d6.note.lead === '', d6 && d6.note);
ck('帯に「前の解説に戻す」', await pg.evaluate(() => /前の解説に戻す/.test(document.getElementById('vp-ai-dock')?.textContent || '')));
await pg.evaluate(() => document.querySelector('#vp-ai-dock [data-ai-kind="note"] .vp-chap-chip-t').click()); await wait(200);
ck('帯の文字以外を押しても戻さない', (await fsGet('ainote_' + A)).note.headline === '核心その2');
await pg.evaluate(() => document.querySelector('#vp-ai-dock [data-go="note"]').click()); await wait(300);
ck('「前の解説に戻す」で戻る（索引も）', JSON.stringify((await fsGet('ainote_' + A)).note) === JSON.stringify(JSON.parse(keep).note) && (await fsGet('ainoteIndex')).items[A].head === '核心その1');
await pg.evaluate(async id => { const r = await window.wkAiNoteGen(id, { yes: true, silent: true }); window.__undoOld = r.undo; }, A);
await reply(Object.assign({}, NOTE2, { headline: '核心その3' }));
await pg.evaluate(id => window.wkAiNoteGen(id, { yes: true, silent: true }), A);
await pg.evaluate(() => window.__undoOld()); await wait(200);
ck('その後に作り直していたら、古い「戻す」は何もしない', (await fsGet('ainote_' + A)).note.headline === '核心その3');
ck('作り直し・戻すの間、動画の保存を呼ばない', await saves() === sv6);

console.log('⑦ 今の解説を読めないとき');
await pg.evaluate(() => { window.__fsFailRead = true; });
await open(C);
const s7 = await pg.evaluate(id => { const row = document.getElementById('vp-note-row-' + id); return { txt: row?.textContent || '', gen: !!row?.querySelector('[data-an-gen]'), retry: !!row?.querySelector('[data-an-retry]') }; }, C);
ck('「読み込めませんでした」と出す（「まだありません」と言わない・作るボタンを出さない）', /読み込めませんでした/.test(s7.txt) && !s7.gen && s7.retry, s7);
await reply(NOTE1); n = await calls(); let ns = await sets();
const r7 = await pg.evaluate(id => window.wkAiNoteGen(id, { yes: true, silent: true }), C);
ck('作り始めない（AI を呼ばない・書かない）', !r7.ok && await calls() === n && await sets() === ns, r7);
await pg.evaluate(() => { window.__fsFailRead = false; });
await pg.click(`#vp-note-row-${C} [data-an-retry]`); await wait(300);
ck('もう一度読み込むと「解説を作る」', await pg.evaluate(id => !!document.querySelector(`#vp-note-row-${id} [data-an-gen]:not([disabled])`), C));

console.log('⑧ クラウドに書けなかったら');
await pg.evaluate(() => { window.__fsFailWrite = true; });
const r8 = await pg.evaluate(id => window.wkAiNoteGen(id, { silent: true }), C);
ck('失敗と出る・画面に解説を出さない', !r8.ok && await fsGet('ainote_' + C) === null && await pg.evaluate(id => !document.querySelector(`#vp-note-${id} .an-hl`) && !!document.querySelector(`#vp-note-${id} .an-fail`), C), r8);
await pg.evaluate(() => { window.__fsFailWrite = false; });

console.log('⑨ 索引は足すだけ');
const r9 = await pg.evaluate(id => window.wkAiNoteGen(id, { silent: true }), C);
const i9 = await fsGet('ainoteIndex');
ck('2本目を作っても1本目の欄が残る', r9.ok && i9.items[A] && i9.items[C] && i9.items[C].head === '核心その1' && i9.items[A].head === '核心その3', i9);
ck('書き込みは全部 merge（ほかの欄を消さない書き方）', await pg.evaluate(() => window.__fsLog.filter(x => x[0] === 'set').every(x => x[2] === true)));

console.log('⑩ 大きく読む・畳む');
await open(A);
const memo0 = await pg.evaluate(id => document.getElementById('vp-memo-' + id).innerHTML, A);
await pg.click(`#vp-note-full-${A}`); await wait(200);
const f10 = await pg.evaluate(id => ({ cls: document.getElementById('vpanelInner').classList.contains('vp-note-focus'), memo: document.getElementById('vp-memo-row-' + id).offsetParent === null,
  bm: document.getElementById('vp-bm-section-' + id).offsetParent === null, note: document.getElementById('vp-note-' + id).offsetParent !== null, btn: document.getElementById('vp-note-full-' + id).textContent }), A);
await shot('2-pc-focus');
ck('⛶ で解説だけ（メモ・ブックマークは隠す）・ボタンは「閉じる」', f10.cls && f10.memo && f10.bm && f10.note && f10.btn === '閉じる', f10);
await pg.click(`#vp-note-full-${A}`); await wait(200);
const b10 = await pg.evaluate(id => ({ cls: document.getElementById('vpanelInner').classList.contains('vp-note-focus'), memo: document.getElementById('vp-memo-row-' + id).offsetParent !== null, same: document.getElementById('vp-memo-' + id).innerHTML }), A);
ck('もう一度で元に戻る・メモはそのまま', !b10.cls && b10.memo && b10.same === memo0, b10);
await pg.click(`#vp-note-full-${A}`); await open(C);
ck('別の動画を開くと元の形', await pg.evaluate(() => !document.getElementById('vpanelInner').classList.contains('vp-note-focus')));
await open(A);
await pg.evaluate(() => window.wkVpFold('note')); await wait(150);
const g10 = await pg.evaluate(id => ({ body: document.getElementById('vp-note-' + id).offsetParent === null, sum: document.getElementById('vp-fold-sum-note-' + id).textContent, ls: localStorage.getItem('wk_vpFold') }), A);
ck('畳むと中身が隠れ、見出しに題', g10.body && g10.sum === '核心その3' && /"note":true/.test(g10.ls), g10);
await pg.evaluate(() => window.wkVpFold('note'));
ck('ここまで動画の中身（題・メモ・ブックマーク・タグ）は1文字も同じ', await vids() === before);

console.log('⑪ ⚙ の AI・オーナーでない人');
const rows = await pg.evaluate(id => new Promise(res => { const get = () => window.wkAiRows(id, () => res(get())).map(r => ({ k: r.k, dis: r.dis, go: r.go, st: r.st })); const r = get(); setTimeout(() => res(get()), 600); }), A);
const rn = rows.find(r => r.k === 'note');
ck('AI に「解説ノート」・作ってあれば「開く」', rn && !rn.dis && rn.go === '開く', rows);
const rowsB = await pg.evaluate(id => new Promise(res => { const get = () => window.wkAiRows(id, () => {}).map(r => ({ k: r.k, dis: r.dis, st: r.st })); get(); setTimeout(() => res(get()), 600); }), B);
ck('字幕が無く解説も無い動画では押せない', rowsB.find(r => r.k === 'note')?.dis === true && /字幕生成/.test(rowsB.find(r => r.k === 'note')?.st || ''), rowsB);
await pg.evaluate(() => { window.__owner = false; });
await open(B);
ck('オーナーでなければ、解説の無い動画に欄を出さない', await pg.evaluate(id => document.getElementById('vp-note-row-' + id).style.display === 'none', B));
n = await calls(); ns = await sets();
const r11 = await pg.evaluate(id => window.wkAiNoteGen(id, { yes: true, silent: true }), A);
ck('オーナーでなければ作れない（AI を呼ばない・書かない）', !r11.ok && await calls() === n && await sets() === ns, r11);
ck('AI の行にも出ない', await pg.evaluate(id => !window.wkAiRows(id, () => {}).some(r => r.k === 'note'), A));

if (SHOT) {   // スマホの見え方（見るだけ）
  await pg.evaluate(() => { window.__owner = true; });
  await pg.setViewportSize({ width: 390, height: 800 }); await open(A); await wait(400);
  await pg.evaluate(id => document.getElementById('vp-note-row-' + id).scrollIntoView(), A); await wait(300); await shot('3-sp-section');
  await pg.evaluate(() => window.vpNoteFocusToggle()); await wait(400); await shot('4-sp-focus');
  await pg.evaluate(() => { document.body.classList.add('dark'); }); await wait(200); await shot('5-sp-focus-dark');
}
ck('ページのエラーなし', errs.length === 0, errs);
await b.close(); srv.close();
console.log(fail ? `\n✗ ${fail}件 失敗` : '\n✓ 解説ノート: すべて通過');
process.exit(fail ? 1 : 0);
