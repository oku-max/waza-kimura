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
  const SRT='1\\n00:00:01,000 --> 00:00:04,000\\nこんにちは\\n\\n2\\n00:01:30,000 --> 00:01:39,000\\nグリップの話\\n\\n3\\n00:05:00,000 --> 00:05:09,000\\nスイープの話をします\\n';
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
    update:(v)=>{ id=String(id||''); if (!id.startsWith('ainote')) return p();
      window.__fsLog.push(['update',id,Object.keys(v)]); if (window.__fsFailWrite) return Promise.reject(new Error('denied'));
      const d=window.__fs.get(id); if (!d) return Promise.reject(new Error('not-found'));
      for (const k in v){ const ps=k.split('.'); let o=d; for (let i=0;i<ps.length-1;i++){ o=o[ps[i]]=o[ps[i]]||{}; } if (v[k]&&v[k].__del) delete o[ps[ps.length-1]]; else o[ps[ps.length-1]]=v[k]; }
      return p(); },
    delete:()=>p(), collection, onSnapshot:()=>noop });
  function collection(){ return { doc, get:()=>p({empty:true,docs:[],forEach:noop}), where(){return this}, orderBy(){return this}, limit(){return this}, onSnapshot:()=>noop }; }
  const auth=()=>({ onAuthStateChanged:(cb)=>{ setTimeout(()=>cb(null),0); return noop; }, signInWithPopup:()=>p({user:null}), signOut:()=>p(), currentUser:null });
  auth.GoogleAuthProvider=function(){ this.addScope=noop; this.setCustomParameters=noop; };
  const firestore=()=>({ collection, doc, settings:noop, batch:()=>({set:noop,update:noop,delete:noop,commit:()=>p()}), enablePersistence:()=>p(), runTransaction:()=>p() });
  firestore.FieldValue={ arrayUnion:(...a)=>a, arrayRemove:(...a)=>a, serverTimestamp:()=>new Date(), delete:()=>({__del:true}) };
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
  { type: 'procedure', name: 'クロスカラー', start: '0:01', end: '1:39', when: '最初の狙い', why: 'なぜなら', steps: [{ text: '腰を押さえる', t: '1:30' }, { text: '長さの外', t: '59:00' }], ng: [{ text: '回りすぎ', t: '5:00', q: 'スイープの話をします' }] },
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
  window.__lp = { on: false }; Object.assign(window._vpDrillKit, { loop: (a, b) => { window.__lp = { on: true, a, b }; }, loopStop: () => { window.__lp = { on: false }; }, loopState: () => window.__lp });
  window.__drill = []; window.wkDrillFromRange = (...a) => window.__drill.push(a);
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
const r2 = await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, silent: true }), B);
ck('直接呼んでも作らない（AI に送らない・書かない）', !r2.ok && await calls() === 0 && await sets() === 0, r2);

console.log('③ 作る');
await open(A);
await reply(NOTE1);
const sv0 = await saves();
await pg.click(`#vp-note-row-${A} [data-an-gen]`); await wait(300);
const dg = await pg.evaluate(() => { const d = document.getElementById('vp-an-pick'); return d && { modes: [...d.querySelectorAll('[data-mode]')].map(b => b.textContent), on: d.querySelector('[data-mode].on')?.dataset.mode, rows: d.querySelectorAll('.an-pick-r').length, tastes: [...d.querySelectorAll('[data-taste] b')].map(b => b.textContent), ex: [...d.querySelectorAll('[data-taste] i')].every(i => i.textContent.length > 10) }; });
ck('押すと範囲を選ぶ窓（仕切り・ブックマーク・動画全体）とテイスト3つ（見本つき）。まだ AI を呼ばない', dg && dg.modes.join() === '仕切り,ブックマーク,時刻を指定,動画全体' && dg.on === 'bm' && dg.rows === 2 && dg.tastes.length === 3 && dg.ex && await calls() === 0, dg);
await pg.click('#vp-an-pick [data-cancel]'); await wait(150);
ck('キャンセルは AI を呼ばず何も書かない', await calls() === 0 && await sets() === 0 && !(await pg.$('#vp-an-pick')));
await pg.click(`#vp-note-row-${A} [data-an-gen]`); await wait(200);
await pg.click('#vp-an-pick [data-mode="all"]'); await pg.click('#vp-an-pick [data-ok]'); await wait(700);
const c3 = await pg.evaluate(() => window.__calls[0]);
ck('AI には source:ainote と字幕を渡す', c3 && c3.source === 'ainote' && /\[1:30\]/.test(c3.transcript || '') && c3.title === '教則A' && c3.range === '' && c3.taste === 'deep', c3 && { s: c3.source, t: (c3.transcript || '').slice(0, 80) });
const d3 = await fsGet('ainote_' + A), i3 = await fsGet('ainoteIndex');
ck('保存は ainote_<動画id>', d3 && d3.vid === A && d3.note.headline === '核心その1' && d3.note.sections.length === 2 && d3.at > 0, d3);
ck('名前の無いパートは保存しない・動画の長さより後ろの時刻は null', d3 && d3.note.sections[0].steps[1].t === null && d3.note.sections[0].steps[0].t === 90, d3 && d3.note.sections[0].steps);
ck('索引に1欄', i3 && i3.items && i3.items[A] && i3.items[A].head === '核心その1' && Object.keys(i3.items).length === 1, i3);
ck('動画（メモ・ブックマーク）は1文字も同じ・動画の保存を呼ばない', await vids() === before && await saves() === sv0);
const h3 = await pg.evaluate(id => { const el = document.getElementById('vp-note-' + id); return { hl: el.querySelector('.an-hl')?.textContent, secs: el.querySelectorAll('.an-tq').length, map: el.querySelectorAll('.an-map-r').length,
  chips: [...el.querySelectorAll('.an-chip:not(.an-rg)')].map(c => c.dataset.anT), rgs: [...el.querySelectorAll('.an-tq .an-rg')].map(c => c.dataset.anLp), gap: [...el.querySelectorAll('.an-gap .an-rg')].map(c => c.dataset.anLp), shut: [...el.querySelectorAll('.an-tq')].map(x => x.classList.contains('shut')), regen: !!el.querySelector('[data-an-regen]'), q: el.querySelectorAll('details.an-q').length }; }, A);
ck('題・パート2つ（1つ目だけ開く）・地図・理解チェック・作り直す', h3.hl === '核心その1' && h3.secs === 2 && h3.shut[0] === false && h3.shut[1] === true && h3.map === 1 && h3.q === 1 && h3.regen, h3);
ck('場面の札: 終わりが分かるものは区間（無ければ次の項目・パートの終わりまで）・分からないものは時刻だけ・長さの外は出さない', JSON.stringify(h3.chips) === '["300"]' && JSON.stringify(h3.rgs) === JSON.stringify(['1|99', '90|99', '300|309', '300|309']), h3);

await shot('1-pc-section');
console.log('④ 押す');
await pg.click(`#vp-note-${A} .an-chip[data-an-t="300"]`);
ck('時刻の札でその場面へ', JSON.stringify(await pg.evaluate(() => window.__seeks)) === '[300]');
await pg.click(`#vp-note-${A} [data-an-lp="90|99"]`); await wait(100);
const l4 = await pg.evaluate(id => ({ lp: window.__lp, on: document.querySelector(`#vp-note-${id} [data-an-lp="90|99"]`).classList.contains('on'), others: document.querySelectorAll(`#vp-note-${id} .an-rg.on`).length,
  sv: getComputedStyle(document.querySelector(`#vp-note-${id} [data-an-sv="90|99"]`)).display }), A);
ck('区間の札を押すと、その区間をくり返し再生・その札だけに印・「LOOPに保存」が出る', l4.lp.on && l4.lp.a === 90 && l4.lp.b === 99 && l4.on && l4.others === 1 && l4.sv !== 'none', l4);
await pg.click(`#vp-note-${A} [data-an-sv="90|99"]`);
ck('「LOOPに保存」はループのカードを開くだけ（区間と名前を渡す）', JSON.stringify(await pg.evaluate(() => window.__drill)) === JSON.stringify([['AAAAAAAAAAA', 90, 99, '腰を押さえる']]), await pg.evaluate(() => window.__drill));
await pg.click(`#vp-note-${A} [data-an-lp="90|99"]`); await wait(100);
ck('もう一度押すと止まる', await pg.evaluate(id => !window.__lp.on && !document.querySelector(`#vp-note-${id} .an-rg.on`), A));
await pg.click(`#vp-note-${A} [data-an-tog="all:1"]`);
ck('パートを開ける', await pg.evaluate(id => !document.querySelector(`#vp-note-${id} [data-an-sec="all:1"]`).classList.contains('shut'), A));
await pg.click(`#vp-note-${A} [data-an-all]`);
ck('すべて閉じる', await pg.evaluate(id => [...document.querySelectorAll(`#vp-note-${id} .an-tq`)].every(x => x.classList.contains('shut')), A));
await pg.click(`#vp-note-${A} [data-an-map="all:0"]`);
ck('地図を押すとそのパートが開く', await pg.evaluate(id => !document.querySelector(`#vp-note-${id} [data-an-sec="all:0"]`).classList.contains('shut'), A));
ck('押しても何も書かない', await sets() === 2 && await vids() === before && await saves() === sv0, await sets());

console.log('⑤ AI が空・壊れた返事');
const keep = JSON.stringify(await fsGet('ainote_' + A));
for (const bad of [{ headline: 'x', sections: [] }, 'これはJSONではない', { sections: [{ name: '', why: '' }] }]) {
  await reply(bad); const n0 = await sets();
  const r = await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, yes: true, silent: true }), A);
  ck('保存しない・今の解説はそのまま: ' + JSON.stringify(bad).slice(0, 30), !r.ok && await sets() === n0 && JSON.stringify(await fsGet('ainote_' + A)) === keep, r);
}
ck('理由が欄に出る・解説も出たまま', await pg.evaluate(id => { const el = document.getElementById('vp-note-' + id); return !!el.querySelector('.an-fail') && el.querySelector('.an-hl')?.textContent === '核心その1'; }, A));

console.log('⑥ 作り直す');
await reply(NOTE2);
let n = await calls(); dialogs = 0;
await pg.click(`#vp-note-${A} [data-an-regen]`); await wait(400);
ck('確かめる。やめれば AI を呼ばない', dialogs === 1 && await calls() === n && JSON.stringify(await fsGet('ainote_' + A)) === keep, { dialogs });
const sv6 = await saves();
const r6 = await pg.evaluate(async id => { const r = await window.wkAiNoteGen(id, { all: true, yes: true, silent: true }); window.__undo = r.undo; return { ok: r.ok, undo: !!r.undo }; }, A);
const d6 = await fsGet('ainote_' + A);
ck('入れ替わる（前の欄が残らない）', r6.ok && d6.note.headline === '核心その2' && d6.note.sections.length === 1 && d6.note.common.length === 0 && d6.note.map === false && d6.note.lead === '', d6 && d6.note);
ck('帯に「前の解説に戻す」', await pg.evaluate(() => /前の解説に戻す/.test(document.getElementById('vp-ai-dock')?.textContent || '')));
await pg.evaluate(() => document.querySelector('#vp-ai-dock [data-ai-kind="note"] .vp-chap-chip-t').click()); await wait(200);
ck('帯の文字以外を押しても戻さない', (await fsGet('ainote_' + A)).note.headline === '核心その2');
await pg.evaluate(() => document.querySelector('#vp-ai-dock [data-go="note"]').click()); await wait(300);
ck('「前の解説に戻す」で戻る（索引も）', JSON.stringify((await fsGet('ainote_' + A)).note) === JSON.stringify(JSON.parse(keep).note) && (await fsGet('ainoteIndex')).items[A].head === '核心その1');
await pg.evaluate(async id => { const r = await window.wkAiNoteGen(id, { all: true, yes: true, silent: true }); window.__undoOld = r.undo; }, A);
await reply(Object.assign({}, NOTE2, { headline: '核心その3' }));
await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, yes: true, silent: true }), A);
await pg.evaluate(() => window.__undoOld()); await wait(200);
ck('その後に作り直していたら、古い「戻す」は何もしない', (await fsGet('ainote_' + A)).note.headline === '核心その3');
ck('作り直し・戻すの間、動画の保存を呼ばない', await saves() === sv6);

console.log('⑦ 今の解説を読めないとき');
await pg.evaluate(() => { window.__fsFailRead = true; });
await open(C);
const s7 = await pg.evaluate(id => { const row = document.getElementById('vp-note-row-' + id); return { txt: row?.textContent || '', gen: !!row?.querySelector('[data-an-gen]'), retry: !!row?.querySelector('[data-an-retry]') }; }, C);
ck('「読み込めませんでした」と出す（「まだありません」と言わない・作るボタンを出さない）', /読み込めませんでした/.test(s7.txt) && !s7.gen && s7.retry, s7);
await reply(NOTE1); n = await calls(); let ns = await sets();
const r7 = await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, yes: true, silent: true }), C);
ck('作り始めない（AI を呼ばない・書かない）', !r7.ok && await calls() === n && await sets() === ns, r7);
await pg.evaluate(() => { window.__fsFailRead = false; });
await pg.click(`#vp-note-row-${C} [data-an-retry]`); await wait(300);
ck('もう一度読み込むと「解説を作る」', await pg.evaluate(id => !!document.querySelector(`#vp-note-row-${id} [data-an-gen]:not([disabled])`), C));

console.log('⑧ クラウドに書けなかったら');
await pg.evaluate(() => { window.__fsFailWrite = true; });
const r8 = await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, silent: true }), C);
ck('失敗と出る・画面に解説を出さない', !r8.ok && await fsGet('ainote_' + C) === null && await pg.evaluate(id => !document.querySelector(`#vp-note-${id} .an-hl`) && !!document.querySelector(`#vp-note-${id} .an-fail`), C), r8);
await pg.evaluate(() => { window.__fsFailWrite = false; });

console.log('⑨ 索引は足すだけ');
const r9 = await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, silent: true }), C);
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

console.log('⑫ 範囲を選んで作る・テイスト・消す');
const NOTE3 = { headline: '範囲の核心', lead: 'x', map: false, table: { cols: ['パス', '閉め方'], rows: [['上を回る', '膝を肩へ'], ['下をくぐる', '腰を伸ばす']] },
  sections: [{ type: 'theory', name: '足を腰より上に置く', start: '5:00', end: '5:09', why: '本文の段落', clips: [{ text: '説明', t: '5:00', e: '5:09' }, { text: '範囲の外', t: '1:30', e: '1:39' }], steps: [] }],
  pitfalls: [{ bad: '膝をそろえる', result: '横に倒される' }], common: [], check: [] };
await reply(NOTE3);
const all0 = JSON.stringify((await fsGet('ainote_' + A)).note);
n = await calls();
await pg.click(`#vp-note-row-${A} [data-an-gen]`); await wait(200);
for (const k of ['0', '1']) { await pg.evaluate(k => { const c = document.querySelector(`#vp-an-pick input[data-k="${k}"]`); if (c.checked !== (k === '1')) c.click(); }, k); await wait(60); }
await pg.click('#vp-an-pick [data-taste="plain"]'); await shot('6-pick'); await pg.click('#vp-an-pick [data-ok]'); await wait(700); await shot('7-two-parts');
const c12 = await pg.evaluate(() => window.__calls[window.__calls.length - 1]);
ck('選んだブックマークの範囲の字幕だけを渡す（範囲・テイストつき）', await calls() === n + 1 && c12.range === '2:00〜20:00' && c12.taste === 'plain' && /\[5:00\]/.test(c12.transcript) && !/\[1:30\]/.test(c12.transcript) && !/\[0:01\]/.test(c12.transcript), c12 && { r: c12.range, t: c12.taste, tr: c12.transcript });
const d12 = await fsGet('ainote_' + A), p12 = d12.parts && d12.parts.r120_1200;
ck('その範囲の1欄（parts.r120_1200）に入る・動画全体の解説はそのまま', p12 && p12.a === 120 && p12.b === 1200 && p12.label === '姿勢' && p12.taste === 'plain' && p12.note.headline === '範囲の核心' && JSON.stringify(d12.note) === all0, d12 && { parts: d12.parts && Object.keys(d12.parts) });
ck('範囲の外の時刻は捨てる・表と間違えやすいポイントを保存', p12 && p12.note.sections[0].clips.length === 1 && p12.note.table.rows.length === 2 && p12.note.pitfalls.length === 1, p12 && p12.note);
ck('テイストはこの端末に覚える', await pg.evaluate(() => localStorage.getItem('wk_ainoteTaste')) === 'plain');
const v12 = await pg.evaluate(id => { const el = document.getElementById('vp-note-' + id); return { parts: [...el.querySelectorAll('.an-part')].map(p => p.dataset.anPart), tb: el.querySelectorAll('.an-tb tr').length, clip: el.querySelector('[data-an-part="r120_1200"] .an-clips .an-rg')?.textContent, pit: el.querySelectorAll('.an-pit li').length, why: el.querySelector('[data-an-part="r120_1200"] .an-why')?.textContent }; }, A);
ck('欄に2件（動画全体 → 範囲）・表・場面の札（名前つき）・本文の段落', v12.parts.join() === 'all,r120_1200' && v12.tb === 3 && /5:00–5:09/.test(v12.clip) && /説明/.test(v12.clip) && v12.pit === 1 && v12.why === '本文の段落', v12);
ck('索引は件数つき', (await fsGet('ainoteIndex')).items[A].n === 2);
const rg = await pg.evaluate(() => { const K = window._wkAiNoteKit; const arr = [{ t: 0, label: 'a' }, { t: 60, label: 'b' }, { t: 200, label: 'c' }, { t: 300, label: 'd' }]; return [K.rangesOf(arr, new Set([0, 1, 3]), 400), K.rangesOf(arr, new Set([3]), 0)]; });
ck('隣り合うものは1つの範囲につなぐ・最後は動画の終わり（長さが分からなければ字幕の最後まで）', JSON.stringify(rg) === JSON.stringify([[{ a: 0, b: 200, label: 'a ／ b' }, { a: 300, b: 400, label: 'd' }], [{ a: 300, b: null, label: 'd' }]]), rg);
dialogs = 0; await pg.click(`#vp-note-${A} [data-an-del="r120_1200"]`); await wait(200);
ck('「消す」は確かめる。やめれば消えない', dialogs === 1 && !!(await fsGet('ainote_' + A)).parts.r120_1200, { dialogs });
await pg.evaluate(id => window.wkAiNoteDel(id, 'r120_1200', { yes: true }), A); await wait(200);
const d12b = await fsGet('ainote_' + A);
ck('消えるのはその範囲の1欄だけ（動画全体の解説は残る）', !d12b.parts.r120_1200 && JSON.stringify(d12b.note) === all0 && await pg.evaluate(id => document.querySelectorAll(`#vp-note-${id} .an-part`).length, A) === 1, d12b && Object.keys(d12b));
ck('ここまで動画の中身は1文字も同じ', await vids() === before);

console.log('⑬ 時刻を自分で打って範囲を決める（v53.202）');
n = await calls();
await pg.click(`#vp-note-row-${A} [data-an-gen]`); await wait(200);
await pg.click('#vp-an-pick [data-mode="time"]'); await wait(80);
await pg.fill('#vp-an-pick input[data-tm="a"]', '6:00'); await pg.fill('#vp-an-pick input[data-tm="b"]', '4:50'); await wait(60);
const t13a = await pg.evaluate(() => ({ dis: document.querySelector('#vp-an-pick [data-ok]').disabled, err: document.querySelector('#vp-an-pick .an-pick-tmerr').textContent, foc: document.activeElement?.dataset?.tm }));
ck('終了が開始より前なら押せず、理由を出す・打っている欄は作り直さない', t13a.dis && /終了は開始より後/.test(t13a.err) && t13a.foc === 'b', t13a);
await pg.fill('#vp-an-pick input[data-tm="a"]', 'abc'); await wait(40);
ck('読めない時刻は押せない', await pg.evaluate(() => document.querySelector('#vp-an-pick [data-ok]').disabled));
await pg.fill('#vp-an-pick input[data-tm="a"]', '４：５０'); await pg.fill('#vp-an-pick input[data-tm="b"]', '5:30'); await wait(60); await shot('8-pick-time');
await pg.click('#vp-an-pick [data-ok]'); await wait(700);
const c13 = await pg.evaluate(() => window.__calls[window.__calls.length - 1]);
ck('打った範囲（全角も読む）の字幕だけを渡す', await calls() === n + 1 && c13.range === '4:50〜5:30' && /\[5:00\]/.test(c13.transcript) && !/\[1:30\]/.test(c13.transcript), c13 && { r: c13.range, tr: String(c13.transcript).slice(0, 80) });
const d13 = await fsGet('ainote_' + A);
ck('その範囲の1欄（parts.r290_330）に入る・動画全体の解説はそのまま', d13.parts && d13.parts.r290_330 && d13.parts.r290_330.label === '4:50〜5:30' && JSON.stringify(d13.note) === all0, d13.parts && Object.keys(d13.parts));
await pg.evaluate(id => window.wkAiNoteDel(id, 'r290_330', { yes: true }), A); await wait(200);
ck('ここまで動画の中身は1文字も同じ', await vids() === before);

console.log('⑭ 時刻の裏取り・実演・入っていない所（v53.203）');
ck('どのパートにも入っていない時間帯を「この解説に入っていない所」に出す', JSON.stringify(h3.gap) === JSON.stringify(['99|300', '309|1200']), h3.gap);
const g14 = await pg.evaluate(() => {
  const K = window._wkAiNoteKit;
  const tr = '[0:10] first we grab the collar here\n[0:30] like this, right here\n[1:00] if you turn too early they go to turtle\n[1:20] one more time full speed';
  const raw = { headline: 'h', sections: [{ type: 'procedure', name: 'n', why: 'w',
    steps: [{ text: '近い', t: '0:10', e: '0:25', q: 'grab the collar' }, { text: 'ずれ', t: '0:10', e: '0:20', q: 'One more time, full speed!' }, { text: '無い引用', t: '0:30', e: '0:40', q: 'this sentence is not in the subtitles' }, { text: '引用なし', t: '0:30', e: '0:40' }],
    demo: [{ text: '通しの実演', t: '1:20', e: '1:35', q: 'one more time' }],
    ng: [{ text: '早く回る → 亀', t: '1:00', e: '1:15', q: 'turn too early they go to turtle' }, { text: 'AIの解釈', t: '0:30', e: '0:40' }, { text: '嘘の引用', t: '0:30', e: '0:40', q: 'totally made up words here' }] }] };
  const n = K.normNote(raw, { dur: 600, tr }), s = n.sections[0];
  const old = K.normNote(raw, { dur: 600 }).sections[0];
  return { steps: s.steps.map(x => [x.t, x.e]), ng: s.ng.map(x => [x.t, x.e]), demo: s.demo.map(x => [x.t, x.e, x.text]), old: old.ng.map(x => x.t),
    gaps: [K.gapsOf({ sections: [{ a: 10, b: 60 }, { a: 50, b: 100 }, { a: 400, b: 420 }] }, 0, 600), K.gapsOf({ sections: [{ a: 0, b: 590 }] }, 0, 600), K.gapsOf({ sections: [] }, 0, 600)] };
});
ck('引用がその時刻の近くにあればそのまま・別の場所にあればそこの時刻に直す・どこにも無ければ時刻を外す・引用なしの手順はそのまま', JSON.stringify(g14.steps) === JSON.stringify([[10, 25], [80, 90], [null, null], [30, 40]]), g14.steps);
ck('よくある失敗: 引用が字幕にあるものだけ時刻を残す（AI の解釈・嘘の引用には付けない）', JSON.stringify(g14.ng) === JSON.stringify([[60, 75], [null, null], [null, null]]), g14.ng);
ck('実演（demo）を保存する', JSON.stringify(g14.demo) === JSON.stringify([[80, 95, '通しの実演']]), g14.demo);
ck('字幕を渡さないとき（前に保存した解説）は時刻を変えない', JSON.stringify(g14.old) === '[60,30,30]', g14.old);
const o14 = await pg.evaluate(() => { const N = { sections: [{ name: 'n', why: 'w' }] }; return window._wkAiNoteKit.partsOf({ parts: { r600_900: { a: 600, b: 900, at: 1, note: N }, r120_300: { a: 120, b: 300, at: 2, note: N }, r0_100: { a: 0, b: 100, at: 3, note: N } }, note: N, noteAt: 9 }).map(p => p.key); });
ck('範囲ごとの解説は作った順ではなく時系列（動画全体 → 開始の早い順）', o14.join() === 'all,r0_100,r120_300,r600_900', o14);
ck('入っていない所: 60秒以上の空きだけ・重なるパートはつなぐ・パートが無ければ出さない', JSON.stringify(g14.gaps) === JSON.stringify([[[100, 400], [420, 600]], [], []]), g14.gaps);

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
const r11 = await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, yes: true, silent: true }), A);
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
