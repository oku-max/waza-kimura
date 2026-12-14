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
// v53.296 から解説ノートは画面に出さない（js/vp-ainote.js の HIDDEN）。戻したときのために、この検査では出す形に差し替えて中身を踏む
await ctx.route(/\/js\/vp-ainote\.js/, async r => {
  const res = await r.fetch(), src = await res.text();
  if (!src.includes('const HIDDEN = true;')) throw new Error('vp-ainote.js に const HIDDEN = true; が見つからない');
  r.fulfill({ response: res, body: src.replace('const HIDDEN = true;', 'const HIDDEN = false;') });
});
await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done','1'); localStorage.setItem('wk_hint_ts', String(Date.now())); });
const pg = await ctx.newPage();
const errs = [];
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
let dialogs = 0; pg.on('dialog', d => { dialogs++; d.dismiss().catch(() => {}); });
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.evaluate(() => { window.__wkAinoteModelDefault = 'flash'; });   // ①〜⑮ は1つのモデルで踏む（両方は ⑯）
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 500) : '')); if (!ok) fail++; };
const wait = ms => pg.waitForTimeout(ms);
const SHOT = process.env.SHOT; const shot = async n => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await pg.screenshot({ path: path.join(SHOT, n + '.png') }); } };
const A = 'AAAAAAAAAAA', B = 'BBBBBBBBBBB', C = 'CCCCCCCCCCC';
// 引き継ぎ書の形（v53.208）: 型（procedure/theory/live/drill）・判断の地図（map と trig）・番号付き手順（steps は ["文","m:ss","m:ss"]）
const NOTE1 = { title: '核心その1', lead: 'つなぐ考え方', map: true, sections: [
  { type: 'procedure', name: 'クロスカラー', trig: '最初の狙い', shot: '1:30', why: 'なぜなら **襟** が効くから',
    steps: [['腰を押さえる', '1:30', '1:45'], ['長さの外', '59:00', '59:10'], ['終わりなし', '1:00'], ['長いループ', '0:10', '2:10']],
    ng: ['回りすぎ', '5:00', '5:09'] },
  { type: 'theory', name: '原則', trig: '押されたら', why: '体の構造の説明', points: [['要点', '5:00', '5:09']] },
  { type: 'procedure', name: '', why: '名前が無いので捨てる' } ],
  pitfalls: [], common: ['共通点1'], check: [{ q: '問い', a: '答え' }] };
const NOTE2 = { title: '核心その2', lead: '', sections: [{ type: 'drill', name: 'ドリル', how: 'やり方', reps: '10回', focus: '腰' }], common: [], check: [] };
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
  window.__lp = { on: false }; Object.assign(window._vpDrillKit, { loop: (a, b) => { window.__lp = { on: true, a, b }; }, loopStop: () => { window.__lp = { on: false }; }, loopState: () => window.__lp, setRate: r => { window.__rate = r; }, play: () => { window.__plays = (window.__plays || 0) + 1; } });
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
// v53.209（オーナー「字幕がない場合は先に字幕をつくるようにして」）: 押せる。範囲を聞いてから、字幕生成を引数なし＝ボタンと同じに呼び、できたら続けて解説を作る
const s2 = await pg.evaluate(id => { const row = document.getElementById('vp-note-row-' + id); return { dis: !!row?.querySelector('[data-an-gen][disabled]'), txt: row?.textContent || '' }; }, B);
ck('押せる・「先に字幕を作ってから解説を作ります」と出る', !s2.dis && /先に字幕を作ってから解説を作ります/.test(s2.txt), s2);
await pg.evaluate(() => { window.__subCalls = []; window.__subReply = { ok: false, skipped: true };
  window.vpGenSubtitle = async function (id, preset) { window.__subCalls.push({ id, n: arguments.length, preset, picked: !!document.getElementById('vp-an-pick') });
    const r = window.__subReply; if (r.ok) window.__ytSubs[id] = 1; return r; }; });
await pg.click(`#vp-note-row-${B} [data-an-gen]`); await wait(200);
ck('字幕より先に範囲を聞く（まだ字幕を作らない）', await pg.evaluate(() => !!document.getElementById('vp-an-pick') && window.__subCalls.length === 0));
await pg.click('#vp-an-pick [data-mode="all"]'); await pg.click('#vp-an-pick [data-ok]'); await wait(500);
const c2 = await pg.evaluate(() => window.__subCalls);
ck('範囲を決めたら字幕生成を引数なしで呼ぶ（ボタンを押したのと同じ）', c2.length === 1 && c2[0].id === 'BBBBBBBBBBB' && c2[0].preset === undefined && !c2[0].picked, c2);
ck('字幕生成をやめたら AI を呼ばず何も書かない', await calls() === 0 && await sets() === 0 && await vids() === before);
await pg.evaluate(() => { window.__subReply = { ok: true }; });
await reply({ title: '字幕から作った', lead: '', sections: [{ type: 'theory', name: 'パート', why: '本文', points: [['要点', '1:30', '1:40']] }], pitfalls: [], common: [], check: [] });
const r2 = await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, silent: true }), B); await wait(200);
const c2b = await pg.evaluate(() => window.__calls[window.__calls.length - 1]);
ck('字幕ができたら続けて解説を作る（作った字幕を AI に渡す）', r2.ok && await calls() === 1 && /\[1:30\]/.test(c2b.transcript || '') && (await fsGet('ainote_' + B))?.note?.title === '字幕から作った', { r2, n: await calls() });
await pg.evaluate(id => window.wkAiNoteDel(id, 'all', { yes: true }), B); await wait(150);
await pg.evaluate(() => { delete window.__ytSubs.BBBBBBBBBBB; window.__calls.length = 0; window.__fs.delete('ainote_BBBBBBBBBBB'); window.__subCalls.length = 0; });
// v53.260（オーナー「字幕ない場合は字幕つくりからはじめるように伝えたはず」）: 字幕の有無を確かめられなかった（ok でない）ときも、
// 読みに行って無ければ字幕を作る。前は「字幕が見つかりません。先に「AI」の「字幕生成」で…」で止まっていた
const kitSubs = await pg.evaluate(() => { window.__kitSubs0 = window._vpAiKit.subsOf; window._vpAiKit.subsOf = async () => ({ ok: false, why: 'error' }); return true; });
const r2c = await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, silent: true }), B); await wait(200);
await pg.evaluate(() => { window._vpAiKit.subsOf = window.__kitSubs0; });
ck('字幕の有無を確かめられなくても、読んで無ければ字幕を作ってから解説を作る', kitSubs && r2c.ok && await pg.evaluate(() => window.__subCalls.length === 1 && window.__subCalls[0].n === 1) && (await fsGet('ainote_' + B))?.note?.title === '字幕から作った', { r2c, sub: await pg.evaluate(() => window.__subCalls) });
await pg.evaluate(id => window.wkAiNoteDel(id, 'all', { yes: true }), B); await wait(150);
await pg.evaluate(() => { delete window.__ytSubs.BBBBBBBBBBB; window.__calls.length = 0; window.__fsLog.length = 0; window.__fs.delete('ainote_BBBBBBBBBBB'); });
ck('ここまで動画の中身は1文字も同じ', await vids() === before);

console.log('③ 作る');
await open(A);
await reply(NOTE1);
const sv0 = await saves();
await pg.click(`#vp-note-row-${A} [data-an-gen]`); await wait(300);
const dg = await pg.evaluate(() => { const d = document.getElementById('vp-an-pick'); return d && { modes: [...d.querySelectorAll('[data-mode]')].map(b => b.textContent), on: d.querySelector('[data-mode].on')?.dataset.mode, rows: d.querySelectorAll('.an-pick-r').length, tastes: d.querySelectorAll('[data-taste]').length }; });
ck('押すと範囲を選ぶ窓（仕切り・ブックマーク・動画全体）。テイストの選択は無い（v53.215）。まだ AI を呼ばない', dg && dg.modes.join() === '仕切り,ブックマーク,時刻を指定,動画全体' && dg.on === 'bm' && dg.rows === 2 && dg.tastes === 0 && await calls() === 0, dg);
await pg.click('#vp-an-pick [data-cancel]'); await wait(150);
ck('キャンセルは AI を呼ばず何も書かない', await calls() === 0 && await sets() === 0 && !(await pg.$('#vp-an-pick')));
await pg.click(`#vp-note-row-${A} [data-an-gen]`); await wait(200);
await pg.click('#vp-an-pick [data-mode="all"]'); await pg.click('#vp-an-pick [data-ok]'); await wait(700);
const c3 = await pg.evaluate(() => window.__calls[0]);
ck('AI には source:ainote と字幕だけを渡す（映像は渡さない＝引き継ぎ書のフェーズ2）', c3 && c3.source === 'ainote' && /\[1:30\]/.test(c3.transcript || '') && c3.title === '教則A' && c3.range === '' && c3.taste === '' && c3.video === undefined && c3.ytId === undefined && c3.gdFileId === undefined, c3 && { s: c3.source, v: c3.video, y: c3.ytId, t: (c3.transcript || '').slice(0, 80) });
const d3 = await fsGet('ainote_' + A), i3 = await fsGet('ainoteIndex');
ck('保存は ainote_<動画id>', d3 && d3.vid === A && d3.note.title === '核心その1' && d3.note.map === true && d3.note.sections.length === 2 && d3.note.sections[0].type === 'procedure' && d3.note.sections[1].type === 'theory' && d3.at > 0 && d3.src === undefined, d3);
ck('名前の無いパートは保存しない・動画の長さより後ろの時刻は null・場面写真の時刻', d3 && JSON.stringify(d3.note.sections[0].steps.map(x => [x.t, x.e])) === JSON.stringify([[90, 105], [null, null], [60, null], [10, 130]]) && d3.note.sections[0].shot === 90 && d3.note.sections[1].shot === 300, d3 && d3.note.sections[0]);
ck('索引に1欄', i3 && i3.items && i3.items[A] && i3.items[A].head === '核心その1' && Object.keys(i3.items).length === 1, i3);
ck('動画（メモ・ブックマーク）は1文字も同じ・動画の保存を呼ばない', await vids() === before && await saves() === sv0);
const h3 = await pg.evaluate(id => { const el = document.getElementById('vp-note-' + id); return { hl: el.querySelector('.an-hl')?.textContent, secs: el.querySelectorAll('.an-sec').length, titles: [...el.querySelectorAll('.an-st')].map(x => x.textContent),
  shots: [...el.querySelectorAll('.an-shot')].map(c => c.dataset.anLp), shotS: el.querySelectorAll('.an-shot-s').length, bold: el.querySelector('.an-why b + span b')?.textContent, why: el.querySelector('.an-why > b')?.textContent,
  steps: el.querySelectorAll('.an-sec[data-type="procedure"] ol.an-steps li').length, map: [...el.querySelectorAll('ol.an-map li')].map(li => li.querySelector('.an-if').textContent + '>' + li.querySelector('a').textContent),
  types: [...el.querySelectorAll('.an-sec')].map(x => x.dataset.type), ngLb: el.querySelector('.an-ng > b')?.textContent, gone: !!el.querySelector('.an-gap, .an-seen, .an-from'),
  rgs: [...el.querySelectorAll('.an-steps .an-rg')].map(c => c.dataset.anLp), ng: el.querySelector('.an-ng .an-rg')?.dataset.anLp, long: [...el.querySelectorAll('.an-long')].map(c => c.dataset.anLp), lens: [...el.querySelectorAll('.an-steps .an-rg small')].map(s => s.textContent),
  loopTog: el.querySelector('[data-an-looptog]')?.classList.contains('on'), regen: !!el.querySelector('[data-an-regen]'), raw: !!el.querySelector('[data-an-raw="all"]'), q: el.querySelectorAll('details.an-q').length, rate: el.querySelectorAll('[data-an-rate]').length }; }, A);
ck('核心の一文・判断の地図（使う場面 → 技）・型ごとのパート・場面・太字・理解チェック・作り直す・AI の返事', h3.hl === '核心その1' && h3.secs === 2 && h3.titles.join() === '1. クロスカラー,2. 原則' && h3.map.join() === '最初の狙い>クロスカラー,押されたら>原則' && h3.types.join() === 'procedure,theory' && JSON.stringify(h3.shots) === '[]' && h3.shotS === 0 && !(await pg.$(`#vp-note-${A} .an-film`)) && h3.bold === '襟' && h3.q === 1 && h3.regen && h3.raw && h3.rate === 3, h3);
ck('手順の型: 「なぜこの順番・この形か」・番号付き手順・よくある失敗（引き継ぎ書）', h3.why === 'なぜこの順番・この形か：' && h3.steps === 4 && h3.ngLb === 'よくある失敗：', h3);
ck('前の版で足した「入っていない所」「映像から」「出どころの印」は出さない・区間ループは最初からオン', !h3.gone && h3.loopTog === true, h3);
ck('ループの札: 要点1つずつ・終わりが無ければ15秒・長さの外は出さない・秒数だけ出す（「長い」の印は出さない・v53.214）', JSON.stringify(h3.rgs) === JSON.stringify(['90|105', '60|75', '10|130', '300|309']) && h3.ng === '300|309' && JSON.stringify(h3.long) === '[]' && h3.lens[0] === '15秒' && h3.lens[2] === '120秒' && !h3.lens.some(x => /長い/.test(x)), h3);

await shot('1-pc-section');
console.log('④ 押す');
await pg.click(`#vp-note-${A} ol.an-map a[data-an-go="1"]`); await wait(80);
ck('判断の地図を押すと、そのパートへ（再生はしない）', await pg.evaluate(() => !window.__lp?.on && JSON.stringify(window.__seeks || []) === '[]'), await pg.evaluate(() => window.__seeks));
await pg.click(`#vp-note-${A} .an-steps [data-an-lp="90|105"]`); await wait(100);
const l4 = await pg.evaluate(id => ({ lp: window.__lp, on: document.querySelector(`#vp-note-${id} .an-steps [data-an-lp="90|105"]`).classList.contains('on'), others: document.querySelectorAll(`#vp-note-${id} .an-rg.on`).length,
  sv: getComputedStyle(document.querySelector(`#vp-note-${id} [data-an-sv="90|105"]`)).display }), A);
ck('ループの札を押すと再生が始まる（頭を出すだけで止まらない）', await pg.evaluate(() => window.__plays === 1), await pg.evaluate(() => window.__plays));
ck('ループの札を押すと、その区間をくり返し再生・同じ区間の札と場面写真に印・「LOOPに保存」が出る', l4.lp.on && l4.lp.a === 90 && l4.lp.b === 105 && l4.on && l4.others === 1 && l4.sv !== 'none', l4);
await pg.click(`#vp-note-${A} [data-an-sv="90|105"]`);
ck('「LOOPに保存」はループのカードを開くだけ（区間と名前を渡す）', JSON.stringify(await pg.evaluate(() => window.__drill)) === JSON.stringify([['AAAAAAAAAAA', 90, 105, '腰を押さえる']]), await pg.evaluate(() => window.__drill));
await pg.click(`#vp-note-${A} .an-steps [data-an-lp="90|105"]`); await wait(100);
ck('もう一度押すと止まる', await pg.evaluate(id => !window.__lp.on && !document.querySelector(`#vp-note-${id} .an-rg.on`), A));
// v53.210: YouTube の動画にはスクショの帯を出さない（埋め込みの中のコマは撮れない。前の「この場面」の札もやめた＝オーナー「リンクよりただのスクショ」）
await pg.click(`#vp-note-${A} [data-an-rate="0.5"]`); await wait(50);
ck('速度 0.5×', await pg.evaluate(id => window.__rate === 0.5 && document.querySelector(`#vp-note-${id} [data-an-rate="0.5"]`).classList.contains('on'), A));
await pg.click(`#vp-note-${A} [data-an-looptog]`); await pg.evaluate(() => { window.__seeks = []; }); await pg.click(`#vp-note-${A} .an-steps [data-an-lp="90|105"]`); await wait(80);
const lt = await pg.evaluate(id => ({ on: window.__lp.on, seeks: window.__seeks, tog: document.querySelector(`#vp-note-${id} [data-an-looptog]`).classList.contains('on') }), A);
ck('区間ループを切ると、札はその位置から再生（くり返さない）', !lt.on && JSON.stringify(lt.seeks) === '[90]' && !lt.tog && await pg.evaluate(() => window.__plays === 2), lt);
await pg.click(`#vp-note-${A} [data-an-looptog]`); await wait(40);
await pg.click(`#vp-note-${A} [data-an-raw="all"]`); await wait(100);
const rw4 = await pg.evaluate(() => { const d = document.getElementById('vp-an-raw'); return d && { ta: d.querySelector('textarea')?.value || '', meta: d.querySelector('.an-pick-hd small')?.textContent || '' }; });
ck('「AI の返事」で、AI が返した文をそのまま見られる（料金つき）', rw4 && /核心その1/.test(rw4.ta) && /\$0\.010/.test(rw4.meta), rw4);
await pg.click('#vp-an-raw [data-cancel]'); await wait(50);
ck('押しても何も書かない', await sets() === 2 && await vids() === before && await saves() === sv0, await sets());

console.log('⑤ AI が空・壊れた返事');
const keep = JSON.stringify(await fsGet('ainote_' + A));
for (const bad of [{ title: 'x', sections: [] }, 'これはJSONではない', { sections: [{ type: 'theory', name: '', why: '' }] }]) {
  await reply(bad); const n0 = await sets();
  const r = await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, yes: true, silent: true }), A);
  ck('保存しない・今の解説はそのまま: ' + JSON.stringify(bad).slice(0, 30), !r.ok && await sets() === n0 && JSON.stringify(await fsGet('ainote_' + A)) === keep, r);
}
ck('理由が欄に出る・解説も出たまま・AI の返事を見られる', await pg.evaluate(id => { const el = document.getElementById('vp-note-' + id); return !!el.querySelector('.an-fail [data-an-raw]') && el.querySelector('.an-hl')?.textContent === '核心その1'; }, A));

console.log('⑥ 作り直す');
await reply(NOTE2);
let n = await calls(); dialogs = 0;
await pg.click(`#vp-note-${A} [data-an-regen]`); await wait(600);
// v53.249: 前の作り方の解説で「作り直す」を押すと、今の作り方（split）で別の欄に作る。前の解説は入れ替えないので確かめは出さない
const rg6 = await pg.evaluate(n => window.__calls.slice(n).map(c => c.source), n);
ck('前の作り方の解説の「作り直す」は今の作り方で頼む（確かめなし・前の解説はそのまま）', dialogs === 0 && rg6.length > 0 && rg6.every(x => x === 'ainote2') && JSON.stringify(await fsGet('ainote_' + A)) === keep, { dialogs, rg6 });
const sv6 = await saves();
const r6 = await pg.evaluate(async id => { const r = await window.wkAiNoteGen(id, { all: true, yes: true, silent: true }); window.__undo = r.undo; return { ok: r.ok, undo: !!r.undo }; }, A);
const d6 = await fsGet('ainote_' + A);
ck('入れ替わる（前の欄が残らない）', r6.ok && d6.note.title === '核心その2' && d6.note.sections.length === 1 && d6.note.common.length === 0 && d6.note.lead === '', d6 && d6.note);
ck('帯に「前の解説に戻す」', await pg.evaluate(() => /前の解説に戻す/.test(document.getElementById('vp-ai-dock')?.textContent || '')));
await pg.evaluate(() => document.querySelector('#vp-ai-dock [data-ai-kind="note"] .vp-chap-chip-t').click()); await wait(200);
ck('帯の文字以外を押しても戻さない', (await fsGet('ainote_' + A)).note.title === '核心その2');
await pg.evaluate(() => document.querySelector('#vp-ai-dock [data-go="note"]').click()); await wait(300);
ck('「前の解説に戻す」で戻る（索引も）', JSON.stringify((await fsGet('ainote_' + A)).note) === JSON.stringify(JSON.parse(keep).note) && (await fsGet('ainoteIndex')).items[A].head === '核心その1');
await pg.evaluate(async id => { const r = await window.wkAiNoteGen(id, { all: true, yes: true, silent: true }); window.__undoOld = r.undo; }, A);
await reply(Object.assign({}, NOTE2, { title: '核心その3' }));
await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, yes: true, silent: true }), A);
await pg.evaluate(() => window.__undoOld()); await wait(200);
ck('その後に作り直していたら、古い「戻す」は何もしない', (await fsGet('ainote_' + A)).note.title === '核心その3');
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
const NOTE3 = { title: '範囲の核心', lead: 'x', table: { cols: ['パス', '閉め方'], rows: [['上を回る', '膝を肩へ'], ['下をくぐる', '腰を伸ばす']] },
  sections: [{ type: 'theory', name: '足を腰より上に置く', shot: '5:00', why: '本文の段落', points: [['説明', '5:00', '5:09'], ['範囲の外', '1:30', '1:39']] }],
  pitfalls: ['膝をそろえる → 横に倒される'], common: [], check: [] };
await reply(NOTE3);
const all0 = JSON.stringify((await fsGet('ainote_' + A)).note);
n = await calls();
await pg.click(`#vp-note-row-${A} [data-an-gen]`); await wait(200);
for (const k of ['0', '1']) { await pg.evaluate(k => { const c = document.querySelector(`#vp-an-pick input[data-k="${k}"]`); if (c.checked !== (k === '1')) c.click(); }, k); await wait(60); }
await shot('6-pick'); await pg.click('#vp-an-pick [data-ok]'); await wait(700); await shot('7-two-parts');
const c12 = await pg.evaluate(() => window.__calls[window.__calls.length - 1]);
ck('選んだブックマークの範囲の字幕だけを渡す（範囲・テイストつき・映像は渡さない）', await calls() === n + 1 && c12.range === '2:00〜20:00' && c12.taste === '' && c12.video === undefined && /\[5:00\]/.test(c12.transcript) && !/\[1:30\]/.test(c12.transcript) && !/\[0:01\]/.test(c12.transcript), c12 && { r: c12.range, t: c12.taste, tr: c12.transcript });
const d12 = await fsGet('ainote_' + A), p12 = d12.parts && d12.parts.r120_1200;
ck('その範囲の1欄（parts.r120_1200）に入る・動画全体の解説はそのまま', p12 && p12.a === 120 && p12.b === 1200 && p12.label === '姿勢' && p12.taste === '' && p12.note.title === '範囲の核心' && JSON.stringify(d12.note) === all0, d12 && { parts: d12.parts && Object.keys(d12.parts) });
ck('範囲の外の時刻は捨てる・表と間違えやすいポイントを保存', p12 && p12.note.sections[0].points.filter(x => x.t != null).length === 1 && p12.note.table.rows.length === 2 && p12.note.pitfalls.length === 1, p12 && p12.note);
ck('テイストは覚えない（v53.215 で選択を無くした）', await pg.evaluate(() => localStorage.getItem('wk_ainoteTaste')) === null);
const v12 = await pg.evaluate(id => { const el = document.getElementById('vp-note-' + id); return { parts: [...el.querySelectorAll('.an-part')].map(p => p.dataset.anPart), tb: el.querySelectorAll('.an-tb tr').length, clip: el.querySelector('[data-an-part="r120_1200"] .an-steps .an-rg')?.textContent, pit: el.querySelectorAll('[data-an-part="r120_1200"] .an-pitbox li').length, why: el.querySelector('[data-an-part="r120_1200"] .an-body')?.textContent }; }, A);
ck('欄に2件（動画全体 → 範囲）・表・ループの札・本文の段落', v12.parts.join() === 'all,r120_1200' && v12.tb === 3 && /5:00–5:09/.test(v12.clip) && v12.pit === 1 && v12.why === '本文の段落', v12);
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

console.log('⑭ 前の形で保存した解説・型ごとの描き方・並び');
const g14 = await pg.evaluate(() => {
  const K = window._wkAiNoteKit;
  // v53.200〜204 の形（name・why・steps・demo・clips・ng の配列・{bad,result}）
  const old = { headline: 'h', map: true, sections: [{ type: 'procedure', name: '前の名前', why: '前の本文', when: 'w',
    steps: [{ text: '手順', t: '0:10', e: '0:25', q: 'x' }], demo: [{ text: '実演', t: '1:20', e: '1:35' }], clips: [{ text: '場面', t: '0:30', e: '0:40' }],
    ng: [{ text: '早く回る → 亀', t: '1:00', e: '1:15' }, { text: '2つ目', t: '', e: '' }] }], pitfalls: [{ bad: 'やりがち', result: 'こうなる' }] };
  const n = K.normNote(old, { dur: 600 }), s = n.sections[0];
  // v53.205〜207 の形（headline・title・body・points・seen・pitfalls の from）
  const n2 = K.normNote({ headline: 'H2', sections: [{ title: 'T2', when: 'W2', body: 'B2', seen: 'S2', shot: '0:20', points: [{ text: 'p', t: '0:10', e: '0:30' }] }],
    pitfalls: [{ text: '言っている', from: 'video', t: '0:40', e: '0:50' }, '文だけ'] }, { dur: 600 }), s2 = n2.sections[0];
  return { t: n.title, name: s.name, type: s.type, trig: s.trig, why: s.why, steps: s.steps.map(x => [x.text, x.t, x.e]), pts: s.points.map(x => [x.text, x.t, x.e]), ng: [s.ng.text, s.ng.t, s.ng.e], shot: s.shot, pit: n.pitfalls, map: n.map,
    t2: n2.title, s2: [s2.type, s2.name, s2.trig, s2.why, s2.points.length], pit2: n2.pitfalls, };
});
ck('前の形（v53.200〜204）で保存した解説も、今の形で出す（保存は書き換えない）', g14.t === 'h' && g14.name === '前の名前' && g14.type === 'procedure' && g14.trig === 'w' && g14.why === '前の本文' && JSON.stringify(g14.steps) === JSON.stringify([['手順', 10, 25]]) && JSON.stringify(g14.pts) === JSON.stringify([['実演', 80, 95], ['場面', 30, 40]]) && JSON.stringify(g14.ng) === '["早く回る → 亀",60,75]' && g14.shot === 10 && g14.pit[0] === 'やりがち → こうなる' && g14.map === true, g14);
ck('v53.205〜207 の形も読む（理論として・間違えやすい点は文だけ）', g14.t2 === 'H2' && JSON.stringify(g14.s2) === JSON.stringify(['theory', 'T2', 'W2', 'B2', 1]) && JSON.stringify(g14.pit2) === JSON.stringify(['言っている', '文だけ']), g14);
const gdv = await pg.evaluate(() => {
  const K = window._wkAiNoteKit; window.videos.push({ id: 'gd-X1', pt: 'gdrive', title: 'ドライブ', duration: 600 });
  const n = K.normNote({ title: 't', sections: [{ type: 'procedure', name: '技', shot: '0:10', why: 'w', steps: [['一', '0:10', '0:20'], ['二', '0:30', '0:40']] }] }, { dur: 600 });
  const box = document.createElement('div'); box.className = 'vp-an'; box.innerHTML = K.partHTML('gd-X1', { key: 'all', note: n });
  window.videos.pop();
  return { film: !!box.querySelector('.an-film, .an-shot, img'), steps: box.querySelectorAll('ol.an-steps li').length };
});
const dup = await pg.evaluate(() => {
  const K = window._wkAiNoteKit;
  const n = K.normNote({ title: 't', sections: [{ type: 'procedure', name: '技', steps: [['一', '2:57', '3:09'], ['二', '2:57', '3:09'], ['三', '2:57', '3:09'], ['四', '3:20', '3:30'], ['五', '2:57', '3:09']] }] }, { dur: 600 });
  const box = document.createElement('div'); box.innerHTML = K.partHTML('AAAAAAAAAAA', { key: 'all', note: n });
  return [...box.querySelectorAll('ol.an-steps li')].map(li => li.querySelector('[data-an-lp]')?.dataset.anLp || '');
});
const subj = await pg.evaluate(() => {
  const K = window._wkAiNoteKit;
  const n = K.normNote({ title: 't', roles: [{ name: 'トップ', desc: '' }, { name: 'ボトム', desc: '' }], sections: [{ type: 'procedure', name: '技', steps: [['ボトムは、右足を当てる。', '0:01', '0:05'], ['ボトムは左足を差し込む。', '0:05', '0:08'], ['トップが右足を前に出す。', '0:12', '0:17'], ['ボトムは右手を通す。', '0:29', '0:33'], ['ボトムの左足は深い。', '0:21', '0:25']] }] }, { dur: 600 });
  const box = document.createElement('div'); box.innerHTML = K.partHTML('AAAAAAAAAAA', { key: 'all', note: n });
  return { shown: [...box.querySelectorAll('ol.an-steps li > span')].map(x => x.textContent), saved: n.sections[0].steps.map(x => x.text) };
});
ck('続く行が前の行と同じ役の主語なら出さない・主語が変わる行と「ボトムの」はそのまま・保存は変えない（v53.264）', JSON.stringify(subj.shown) === JSON.stringify(['ボトムは、右足を当てる。', '左足を差し込む。', 'トップが右足を前に出す。', 'ボトムは右手を通す。', 'ボトムの左足は深い。']) && subj.saved[1] === 'ボトムは左足を差し込む。', subj);
ck('続く行が同じ区間なら、札は続きの最後の行に1つだけ（v53.261・オーナー「同じループが２つ３つ連続ででてくる意味ねーだろ」）', JSON.stringify(dup) === JSON.stringify(['', '', '177|189', '200|210', '177|189']), dup);
ck('絵は出さない（v53.211・オーナー「じゃあ絵はいらない」）・手順はそのまま', !gdv.film && gdv.steps === 2 && !(await pg.evaluate(() => 'shotsOf' in window._wkAiNoteKit || 'shotAt' in (window._vpNoteKit || {}))), gdv);
const t14 = await pg.evaluate(() => {
  const K = window._wkAiNoteKit;
  const n = K.normNote({ title: 'x', sections: [
    { type: 'live', name: '実戦', what: '起きたこと', principle: '原則', points: [['場面', '0:10', '0:20']] },
    { type: 'drill', name: 'ドリル', how: 'やり方', reps: '10回', focus: '腰', points: [['見本', '0:30', '0:40']] }] }, { dur: 600 });
  const box = document.createElement('div'); box.className = 'vp-an'; box.innerHTML = K.partHTML('zz', { key: 'all', note: n });
  return [...box.querySelectorAll('.an-sec')].map(sec => [sec.dataset.type, [...sec.querySelectorAll('.an-why > b')].map(b => b.textContent).join('|'), sec.querySelectorAll('.an-rg').length]);
});
ck('実戦の型: 何が起きたか → どの原則／ドリルの型: やり方・回数・意識する点（引き継ぎ書）', JSON.stringify(t14) === JSON.stringify([['live', '何が起きたか：|どの原則が出ているか：', 1], ['drill', 'やり方：|回数：|意識する点：', 1]]), t14);
const o14 = await pg.evaluate(() => { const N = { sections: [{ name: 'n', why: 'w' }] }; return window._wkAiNoteKit.partsOf({ parts: { r600_900: { a: 600, b: 900, at: 1, note: N }, r120_300: { a: 120, b: 300, at: 2, note: N }, r0_100: { a: 0, b: 100, at: 3, note: N } }, note: N, noteAt: 9 }).map(p => p.key); });
ck('範囲ごとの解説は作った順ではなく時系列（動画全体 → 開始の早い順）', o14.join() === 'all,r0_100,r120_300,r600_900', o14);

console.log('⑮ 見本の形（v53.215・2段で作る）: 原則のパート・区間の札・AI の補足の印・講師の主張の一覧');
const v5 = await pg.evaluate(() => {
  const K = window._wkAiNoteKit;
  // サーバーが返す形（2段目のノート＋1段目の claims・core）
  const raw = { title: 'ニートゥチェストは、{{「空間を先に埋める」の一形態}}', lead: '核心は **真逆の姿勢**', clips: [['3:15', '3:45', '空間という考え方']],
    table: { by: 'ai', cols: ['相手のパス', '閉め方'], rows: [['上を回る', '膝を肩へ']] },
    sections: [{ name: '膝を開いて「膝を肩へ」', shot: '1:47', body: '膝をそろえると{{両脚が棒になり、}}倒される。', clips: [['1:28', '1:51', '膝を開く'], ['4:44', '4:50', '実戦の場面'], ['59:00', '59:10', '長さの外']] }],
    pitfalls: ['膝をそろえる → 倒される'], check: [{ q: '足が腰より上と下で何が変わる？', a: '理由まで' }],
    claims: [['膝は外に開いて肩へ', '1:28', '1:51', '主張'], ['アリが肩を浮かせて追う', '4:44', '4:50', '実戦'], ['柔軟性は取り組み中', '2:20', '2:30', '但し書き'], ['変な種類', '0:10', '0:20', 'xx']],
    core: '空間を先に埋める（3:15）' };
  const n = K.normNote(raw, { dur: 600 }), s = n.sections[0];
  const box = document.createElement('div'); box.className = 'vp-an'; box.innerHTML = K.partHTML('zz', { key: 'all', note: n });
  return { type: s.type, clips: s.clips.map(c => [c.text, c.t, c.e]), top: n.clips.map(c => [c.text, c.t]), by: n.table.by,
    claims: n.claims.map(c => c.k), core: n.core,
    add: [...box.querySelectorAll('.an-add')].map(x => x.textContent), legend: !!box.querySelector('.an-legend'), tbBy: !!box.querySelector('.an-tb-by'),
    chips: [...box.querySelectorAll('.an-sec .an-clips .an-rg')].map(c => c.textContent), topChips: box.querySelectorAll('.an-part > .an-clips .an-rg').length,
    det: box.querySelector('details.an-claims') && !box.querySelector('details.an-claims').open, dl: box.querySelectorAll('.an-claims li').length,
    dlChip: box.querySelectorAll('.an-claims li .an-rg').length, coreTxt: box.querySelector('.an-core span')?.textContent, by2: box.querySelector('h4 .an-by')?.textContent,
    braces: /\{\{|\}\}/.test(box.textContent), body: box.querySelector('.an-sec .an-body')?.textContent };
});
ck('型の無いパートは「原則」として読む・札は [開始, 終了, ラベル]・長さの外は捨てる', v5.type === 'principle' && JSON.stringify(v5.clips) === JSON.stringify([['膝を開く', 88, 111], ['実戦の場面', 284, 290]]) && JSON.stringify(v5.top) === JSON.stringify([['空間という考え方', 195]]), v5);
ck('札にラベルが出る・パートの下と章の頭に並ぶ', v5.chips.length === 2 && /膝を開く/.test(v5.chips[0]) && /実戦の場面/.test(v5.chips[1]) && v5.topChips === 1, v5);
ck('{{…}} は AI の補足の印になり、括弧は画面に出ない・凡例を出す', JSON.stringify(v5.add.slice(1)) === JSON.stringify(['「空間を先に埋める」の一形態', '両脚が棒になり、']) && v5.legend && !v5.braces && v5.body === '膝をそろえると両脚が棒になり、倒される。', v5);
ck('AI の整理の表には「AI の整理です」・問いは AI が作ったもの', v5.by === 'ai' && v5.tbBy && v5.by2 === '問いは AI が作ったもの', v5);
ck('講師の主張の一覧: 畳んで出す・種類（知らない種類は「主張」）・札つき・一番伝えたいこと', v5.det && v5.dl === 4 && v5.dlChip === 4 && JSON.stringify(v5.claims) === JSON.stringify(['主張', '実戦', '但し書き', '主張']) && v5.coreTxt === '空間を先に埋める（3:15）', v5);
// 2段の生の返事を「AI の返事」で両方見られる・保存は claims と core まで入る
await pg.evaluate(n => { window.__reply = { summary: JSON.stringify(n), raw1: '{"claims":[]}', raw2: 'RAW2', costUsd: 0.02 }; }, { title: 'v5', sections: [{ name: '原則', body: '本文', clips: [['0:10', '0:20', '説明']] }], claims: [['言った', '0:10', '0:20', '主張']], core: 'c' });
const r15 = await pg.evaluate(id => window.wkAiNoteGen(id, { ranges: [{ a: 0, b: 100, label: '頭' }], yes: true, silent: true }), A);
const d15 = await fsGet('ainote_' + A), p15 = d15.parts && d15.parts.r0_100;
ck('2段の結果が保存される（原則のパート・claims・core・版5）', r15 && r15.ok !== false && p15 && p15.note.sections[0].type === 'principle' && p15.note.claims.length === 1 && p15.note.core === 'c' && d15.v === 5, { r15, p15 });
await pg.evaluate(() => document.querySelector('[data-an-part="r0_100"] [data-an-raw]')?.click()); await wait(200);
const raw15 = await pg.evaluate(() => document.querySelector('#vp-an-raw textarea')?.value || '');
ck('「AI の返事」で1段目と2段目の両方が見える', /1段目/.test(raw15) && /2段目/.test(raw15) && /RAW2/.test(raw15), raw15.slice(0, 200));
await pg.evaluate(() => document.getElementById('vp-an-raw')?.remove());

console.log('⑯ v53.216: 主張は区間を複数持つ形・Pro の比較は別の欄に残る');
const v16 = await pg.evaluate(() => {
  const K = window._wkAiNoteKit;
  const n = K.normNote({ title: 'x', sections: [{ name: 'n', body: 'b', clips: [['0:10', '0:20', 'c']], from: [1] }],
    claims: [{ text: '膝は肩へ', kind: '主張', at: [['0:10', '0:20'], ['4:44', '4:50']] }, { text: '柔軟性', kind: '但し書き', at: [['1:00', '1:05']] }], core: 'c' }, { dur: 600 });
  const box = document.createElement('div'); box.className = 'vp-an'; box.innerHTML = K.partHTML('zz', { key: 'all', note: n });
  return { k: n.claims.map(c => c.k + ':' + c.text), chips: [...box.querySelectorAll('.an-claims li')].map(li => li.querySelectorAll('.an-rg').length) };
});
ck('主張の新しい形（{text, kind, at:[…]}）を読み、区間ごとに札を出す', JSON.stringify(v16.k) === JSON.stringify(['主張:膝は肩へ', '但し書き:柔軟性']) && JSON.stringify(v16.chips) === '[2,1]', v16);
// 範囲の窓にモデル（比較用）がある・既定は「両方」＝1回で Flash と Pro を同時に作り、別の欄に入る（v53.217）
await pg.evaluate(() => { delete window.__wkAinoteModelDefault; localStorage.setItem('wk_ainoteModel', 'pro'); });   // 前の版が覚えた Pro が残っていても「両方」から（v53.224）
const flashBefore = JSON.stringify((await fsGet('ainote_' + A)).parts.r0_100.note);
await pg.evaluate(() => { window.__calls.length = 0; window.__reply = body => ({ summary: JSON.stringify({ title: body.model || 'flash', sections: [{ name: '原則', body: body.model + ' の本文', clips: [['0:10', '0:20', '説明']] }], claims: [{ text: 'a', kind: '主張', at: [['0:10', '0:20']] }], core: 'c' }), raw1: '{}', raw2: 'R', costUsd: body.model === 'pro' ? 0.08 : 0.02 }); });   // v53.230: 4つ（Flash・Pro・Haiku・Sonnet）
const gp = pg.evaluate(id => window.wkAiNoteGen(id, { yes: true, silent: true }), A);
await wait(300);
const md = await pg.evaluate(() => { const d = document.getElementById('vp-an-pick'); return d && { btns: [...d.querySelectorAll('[data-model]')].map(b => b.dataset.model + (b.classList.contains('on') ? '*' : '')) }; });
ck('範囲の窓にモデルの選択は無い（v53.249・作り方は1つ）', md && md.btns.length === 0, md);
await pg.click('#vp-an-pick [data-cancel]'); await gp; await wait(100);
// 前の版の比べ方（4つ全部）は、呼び方としてだけ残っている（前に作った解説を読む・検査のため）
const r16 = await pg.evaluate(id => window.wkAiNoteGen(id, { all: true, model: 'all4', yes: true, silent: true }), A); await wait(300);
const ms16 = await pg.evaluate(() => window.__calls.map(c => c.model).sort().join());
const d16 = await fsGet('ainote_' + A);
ck('1回押すと4つを頼み、別々の欄に入る（Flash の動画全体は note・ほかは all_pro／all_haiku／all_sonnet）', r16 && r16.ok && r16.n === 4 && ms16 === 'flash,haiku,pro,sonnet' && d16.note.title === 'flash' && d16.noteModel === 'Flash' && d16.parts.all_pro.note.title === 'pro' && d16.parts.all_pro.model === 'Pro' && d16.parts.all_haiku.note.title === 'haiku' && d16.parts.all_haiku.model === 'Haiku' && d16.parts.all_sonnet.note.title === 'sonnet' && d16.parts.all_sonnet.model === 'Sonnet' && Math.abs(r16.cost - 0.14) < 1e-9, { r16, ms16, keys: Object.keys(d16.parts || {}) });
ck('ほかの範囲の解説は書き換えない', JSON.stringify(d16.parts.r0_100.note) === flashBefore);
// v53.261（オーナー「分けて作るってなんだ」「なんにもいらね」）: 作り方の切り替えの行は出さない。同じ範囲は、いちばん新しく作ったものだけを出す
const tab16 = await pg.evaluate(() => ({ tabs: document.querySelectorAll('.an-mtabs').length, parts: document.querySelectorAll('.an-part').length, txt: document.querySelector('.vp-an')?.textContent || '' }));
ck('作り方の切り替えの行は出ない・1つの範囲には解説1つ（作り方の名前も出さない）', tab16.tabs === 0 && tab16.parts === 2 && !/分けて作る|だけです|切り替わります/.test(tab16.txt), tab16);
// 片方だけ失敗しても、できた方は保存する
await pg.evaluate(() => { window.__calls.length = 0; window.__reply = body => body.model === 'pro' ? { summary: '' , error: 'Pro は混んでいます' } : { summary: JSON.stringify({ title: 'f2', sections: [{ name: '原則', body: 'b', clips: [['0:10', '0:20', 'x']] }] }), costUsd: 0.02 }; });
const r16b = await pg.evaluate(id => window.wkAiNoteGen(id, { ranges: [{ a: 0, b: 100, label: 'x' }], model: 'both', yes: true, silent: true }), A);
const d16b = await fsGet('ainote_' + A);
ck('片方（Pro）が失敗しても Flash は保存し、失敗はどちらか名前で出す', r16b.ok && r16b.n === 1 && d16b.parts.r0_100.note.title === 'f2' && !d16b.parts.r0_100_pro && /Pro: /.test(r16b.errors.join()), r16b);
const r16c = await pg.evaluate(id => window.wkAiNoteGen(id, { ranges: [{ a: 0, b: 100, label: 'x' }], model: 'pro', yes: true, silent: true }), A);
ck('Pro だけも選べる', !!r16c, r16c);
// v53.224: 範囲を両方で作った直後、リロードせずに「Flash ｜ Pro」が出て、ほかの範囲も消えない（前は画面の控えで最後の1つしか残らなかった）
await pg.evaluate(() => { window.__reply = body => ({ summary: JSON.stringify({ title: body.model + '-rng', sections: [{ name: '原則', body: 'b', clips: [['0:10', '0:20', 'x']] }] }), costUsd: 0.01 }); });
const r16d = await pg.evaluate(id => window.wkAiNoteGen(id, { ranges: [{ a: 0, b: 100, label: 'x' }], model: 'both', yes: true, silent: true }), A);
await wait(300);
const live16 = await pg.evaluate(() => ({ tabs: document.querySelectorAll('.an-mtabs').length, parts: document.querySelectorAll('.an-part').length }));
ck('範囲を2つの作り方で作った直後（リロードなし）も、その範囲と動画全体が1つずつ出る（ほかの範囲も消えない）', r16d.ok && r16d.n === 2 && live16.tabs === 0 && live16.parts === 2, { r16d, live16 });
await pg.evaluate(id => window.wkAiNoteDel(id, 'r0_100', { yes: true }), A); await wait(300);
ck('同じ範囲の1つを消しても、残っている方が出る', await pg.evaluate(() => document.querySelectorAll('.an-part').length === 2));

// v53.238（オーナー「3通りできるようにしろ」）: Haiku 3通りを同時に頼み、別々の欄に入り、かかった時間・料金がその解説と一緒に残って見出しに出る
await pg.evaluate(() => { window.__calls.length = 0; window.__reply = body => ({ summary: JSON.stringify({ title: body.model + '-h3', sections: [{ name: '原則', body: 'b', clips: [['0:10', '0:20', 'x']] }] }), costUsd: body.model === 'haikum' ? 0.01 : 0.04, usage: { promptTokenCount: 100, candidatesTokenCount: body.model === 'haikum' ? 20000 : 80000 }, timing: [{ step: '1段目', ms: 30000, out: 1 }, { step: '2段目', ms: body.model === 'haikum' ? 60000 : 150000, out: 1 }].concat(body.model === 'haikunr' ? [] : [{ step: '見直し', ms: 90000, out: 1 }]) }); });
const r38 = await pg.evaluate(id => window.wkAiNoteGen(id, { ranges: [{ a: 0, b: 90, label: "h" }], model: "haiku3", yes: true, silent: true }), A);
await wait(300);
const d38 = await fsGet('ainote_' + A);
const ms38 = await pg.evaluate(() => window.__calls.map(c => c.model).sort().join());
ck('Haiku 3通り: haiku・haikum・haikunr を頼み、r0_90_haiku／_haikum／_haikunr に入る・時間と料金も残る', r38.ok && r38.n === 3 && ms38 === 'haiku,haikum,haikunr' && d38.parts.r0_90_haiku?.note?.title === 'haiku-h3' && d38.parts.r0_90_haikum?.model === 'Haiku 考え少なめ' && d38.parts.r0_90_haikunr?.model === 'Haiku 見直しなし' && d38.parts.r0_90_haiku.stat.sec === 270 && d38.parts.r0_90_haikunr.stat.sec === 180 && d38.parts.r0_90_haikum.stat.out === 20000 && d38.parts.r0_90_haiku.stat.steps.length === 3, { r38, ms38, keys: Object.keys(d38.parts || {}), st: d38.parts.r0_90_haiku?.stat });
ck('3通り作っても、画面に出るのは1つの範囲につき1つ', await pg.evaluate(() => document.querySelectorAll('.an-mtabs').length === 0));

console.log('⑱ v53.249: 新しい作り方（抜き出し → 骨組み → 土台 → 点検 → 補足）');
// 段ごとの偽の AI: 抜き出しは区切りの頭の時刻で1項目、点検は「〇〇しない」の文だけ ng、補足は1つ・補足の点検は通す
await pg.evaluate(() => { window.__calls.length = 0; window.__reply = body => {
  if (body.source !== 'ainote2') return { error: 'x' };
  const J = json => ({ json, costUsd: 0.001, usage: { promptTokenCount: 10, candidatesTokenCount: 100 }, ms: 1000 });
  if (body.step === 'ex') return J({ items: [{ ja: '講師が言ったこと ' + body.a, quote: 'q ' + body.a, kind: '手順', t: body.a, e: body.a.replace(/:(\d\d)$/, (m, x) => ':' + String(Math.min(59, +x + 10)).padStart(2, '0')) }, { ja: 'あいさつ', quote: 'hi', kind: '雑談', t: body.a, e: body.a }] });
  if (body.step === 'ol') return J({ title: '題', sections: [{ start: 1, name: 'パート1', type: '手順' }] });
  if (body.step === 'wr') return J({ steps: [{ text: '足を上げます。', src: [1] }, { text: '相手を押さない。', src: [1] }], points: [{ text: '要点です。', src: [1] }] });
  if (body.step === 'ck') return J({ v: [{ id: 's1', ok: true }, { id: 's2', ok: false, why: '字幕に無い' }, { id: 'p1', ok: true }] });
  if (body.step === 'ad') return J({ text: '例えです。' });
  if (body.step === 'adck') return J({ ok: true });
  return { error: 'x' }; }; });
const vids18 = await vids(), sv18 = await saves();
const d16c0 = (await fsGet('ainote_' + A)).note;
const r18 = await pg.evaluate(id => window.wkAiNoteGen(id, { ranges: [{ a: 0, b: 100, label: 's' }], model: 'split', yes: true, silent: true }), A);
await wait(300);
const c18 = await pg.evaluate(() => window.__calls.map(c => c.step));
const d18 = await fsGet('ainote_' + A), p18 = d18.parts && d18.parts.r0_100_split;
ck('段ごとに source:ainote2 で頼む（役 → 抜き出し → 骨組み → 土台 → 点検 → 補足 → 補足の点検）', r18.ok && c18[0] === 'role' && c18[1] === 'ex' && c18.includes('ol') && c18.includes('wr') && c18.includes('ck') && c18.includes('ad') && c18.includes('adck') && c18.indexOf('ol') > c18.lastIndexOf('ex'), { r18, c18 });
ck('r0_100_split に入る・点検で ng の文は残らない・雑談は入らない・補足は別枠', !!p18 && p18.model === 'Haiku（分けて作る）' && p18.note.sections[0].type === 'procedure' && p18.note.sections[0].steps.map(x => x.text).join() === '足を上げます。' && p18.note.sections[0].points.length === 1 && p18.note.sections[0].extra === '例えです。' && !JSON.stringify(p18.note).includes('相手を押さない') && !JSON.stringify(p18.note.claims).includes('あいさつ') && /^手順\d+割/.test(p18.note.mix), p18 && p18.note);
ck('文の時刻は根拠の項目の区間・かかった時間と料金・消した文の数が残る', p18 && p18.note.sections[0].steps[0].t != null && p18.note.sections[0].steps[0].e === p18.note.sections[0].steps[0].t + 10 && p18.stat && p18.stat.dropped === 1 && p18.stat.steps.length === 3 && p18.stat.cost > 0, p18 && { st: p18.stat, s: p18.note.sections[0].steps });
ck('前に作った解説（ほかの欄）は書き換えない・動画のデータは変えない・動画の保存を呼ばない', JSON.stringify(d18.note) === JSON.stringify(d16c0) && await vids() === vids18 && await saves() === sv18, Object.keys(d18.parts || {}));
const h18 = await pg.evaluate(() => { const part = [...document.querySelectorAll('.an-part')].find(p => p.querySelector('.an-xtra')); return part && { on: 'ok', x: part?.querySelector('.an-xtra')?.textContent, mix: part?.querySelector('.an-mix')?.textContent, legend: !!part?.querySelector('.an-legend') }; });
ck('画面: 今の作り方の解説が出て、補足は「補足（AI）」として本文と分けて出る・中身の配合', h18 &&  /補足（AI）例えです。/.test(h18.x || '') && /手順\d+割・原則\d+割/.test(h18.mix || '') && h18.legend, h18);
const noRole18 = await pg.evaluate(() => window.__calls.filter(c => ['ex', 'wr', 'ck'].includes(c.step)).every(c => !c.roles));
ck('役を決められなければ（v53.259）、抜き出し・土台・点検に役を渡さない（今までの頼み方のまま）', noRole18, null);
// 役が決まれば（v53.259）、抜き出し・土台・点検に同じ役と場面を渡し、解説に役の名前を残す
await pg.evaluate(() => { const f = window.__reply; window.__calls.length = 0; window.__reply = body => body.step === 'role'
  ? { json: { roles: [{ name: 'トップ', desc: '上からパスする人' }, { name: 'ボトム', desc: 'ガードの人' }, { name: '3人目', desc: 'x' }], scenes: [{ t: '0:00', e: '1:40', speaker: 'トップ' }] }, costUsd: 0.001, ms: 500 } : f(body); });
const r18r = await pg.evaluate(id => window.wkAiNoteGen(id, { ranges: [{ a: 0, b: 100, label: 's' }], model: 'split', yes: true, silent: true }), A);
await wait(300);
const cr = await pg.evaluate(() => window.__calls.filter(c => ['ex', 'wr', 'ck'].includes(c.step)).map(c => ({ s: c.step, r: (c.roles || []).map(x => x.name).join('/'), sc: (c.scenes || []).length })));
const roleTxt = await pg.evaluate(() => window.__calls.find(c => c.step === 'role')?.text || '');
const p18r = (await fsGet('ainote_' + A)).parts.r0_100_split;
ck('役の段は範囲の字幕を読む・役は2つだけ・抜き出し／土台／点検のどれにも同じ役と場面を渡す・解説に役の名前を残す', r18r.ok && /\[0:/.test(roleTxt) && cr.length >= 3 && cr.every(x => x.r === 'トップ/ボトム' && x.sc === 1) && ['ex', 'wr', 'ck'].every(s => cr.some(x => x.s === s)) && JSON.stringify(p18r.note.roles.map(x => x.name)) === '["トップ","ボトム"]', { r18r, cr });
// v53.263: Drive の動画は講師の上下を映像から取る（vrole）。取れれば字幕から推測する役の段は呼ばない・範囲の外の場面と立っている場面は渡さない。
// 映像が失敗・上下が無ければ、今までどおり字幕から（role）
const vr = await pg.evaluate(async () => {
  const f = window.__reply, cues = window._wkAiNoteCues('[0:00] a\n[0:30] b\n[1:00] c\n[1:30] d');
  const go = async (vreply) => { const calls = []; const call = async (step, p) => { calls.push({ step, ...p }); return step === 'vrole' ? vreply : f(Object.assign({ source: 'ainote2', step }, p)); };
    const R = await window._wkAiNoteRun2(cues, 0, 100, call, null, { gd: { gdFileId: 'X', accessToken: 'T' } });
    return { steps: calls.map(c => c.step), vr: calls.find(c => c.step === 'vrole'), ex: calls.find(c => c.step === 'ex'), src: R.roleSrc, roles: R.note.roles.map(x => x.name).join('/'), noteSrc: R.note.roleSrc }; };
  const ok = await go({ json: { segments: [{ t: '0:00', e: '0:03', position: 'standing' }, { t: '0:03', e: '1:15', position: 'bottom' }, { t: '1:15', e: '1:19', position: 'top' }, { t: '9:00', e: '9:30', position: 'bottom' }] }, costUsd: 0.018 });
  const fail = await go({ error: 'Drive を読めません' });
  const none = await go({ json: { segments: [{ t: '0:00', e: '3:00', position: 'standing' }] } });
  return { ok, fail, none };
});
ck('Drive の動画は講師の上下を映像から取り（字幕から推測する役の段は呼ばない）、上下の場面だけを役の名前トップ／ボトムで渡す', vr.ok.src === 'video' && vr.ok.noteSrc === 'video' && vr.ok.steps[0] === 'vrole' && !vr.ok.steps.includes('role') && vr.ok.vr.gdFileId === 'X' && vr.ok.vr.accessToken === 'T' && vr.ok.roles === 'トップ/ボトム'
  && JSON.stringify(vr.ok.ex.scenes) === JSON.stringify([{ t: '0:03', e: '1:15', speaker: 'ボトム' }, { t: '1:15', e: '1:19', speaker: 'トップ' }]), vr.ok);
ck('映像が失敗・上下が取れなければ、今までどおり字幕から役を決める', vr.fail.src === 'text' && vr.fail.steps.includes('role') && vr.none.src === 'text' && vr.none.steps.includes('role'), { fail: vr.fail.steps, none: vr.none.steps });
// 点検を1つも通らなければ保存しない（確かめていない文は出さない）
await pg.evaluate(() => { const f = window.__reply; window.__reply = body => body.step === 'ck' ? { json: { v: [] }, costUsd: 0.001 } : f(body); });
const keep18 = JSON.stringify(await fsGet('ainote_' + A));
const r18b = await pg.evaluate(id => window.wkAiNoteGen(id, { ranges: [{ a: 0, b: 100, label: 's' }], model: 'split', yes: true, silent: true }), A);
ck('点検を1つも通らなければ保存しない・今の解説はそのまま', !r18b.ok && JSON.stringify(await fsGet('ainote_' + A)) === keep18, r18b);
// 今の作り方の解説があるときの「作り直す」は確かめる。やめれば AI を呼ばない
dialogs = 0; const n18 = await calls();
await pg.click(`#vp-note-${A} [data-an-regen="r0_100_split"]`); await wait(400);
ck('今の作り方の解説の「作り直す」は確かめる・やめれば AI を呼ばない', dialogs === 1 && await calls() === n18, { n18 });

console.log('⑰ v53.228: 場面写真（Drive）: 候補を数で絞り、AI が1枚選び、写真と時刻を保存・選び直さない・手で差し替え・戻す');
const r17 = await pg.evaluate(() => {
  const K = window._wkAiNoteKit;
  // 数だけの決まり: 暗い・ブレ・場面の切り替わりを外し、くっきり＆止まっているものから最大8枚（時刻の順）
  const fr = [];
  for (let k = 0; k <= 16; k++) fr.push({ t: k / 2, mean: k < 2 ? 3 : 100, sharp: k < 2 ? 400 : k === 5 ? 5 : 200 + k, dPrev: k ? (k === 9 ? 90 : k <= 2 || (k >= 11 && k <= 14) ? 1 : 8) : null, dNext: k < 16 ? (k === 8 ? 90 : k <= 1 || (k >= 10 && k <= 13) ? 1 : 8) : null });   // 暗いコマはくっきり・止まっていても外れること
  const top = K.rankFrames(fr).map(f => f.t);
  return { top };
});
ck('暗いコマ（0・0.5秒）・ブレたコマ（2.5秒）・場面の切り替わり（4・4.5秒）を外し、止まっているコマ（5〜7秒）を含む8枚以下を時刻の順で', r17.top.length === 8 && !r17.top.some(t => t < 1 || t === 2.5 || t === 4 || t === 4.5) && [5.5, 6, 6.5].every(t => r17.top.includes(t)) && r17.top.every((t, i, a) => !i || a[i - 1] < t), r17);
const G = 'gd-SHOT1';
await pg.evaluate(G => {
  window.videos.push({ id: G, pt: 'gdrive', title: 'ドライブの教則', duration: 600, memo: '<div>メモ</div>', bookmarks: [{ time: 0, label: 'b' }], tb: [], cat: [], pos: [], tags: [] });
  window.getDriveTokenIfAvailable = () => 'gdtok';
  // 偽の撮影: t<31 は真っ黒、それ以外は市松模様（33〜35秒は止まっていて、それ以外は毎回ずれる）
  const paint = t => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d');
    if (t < 31) { x.fillStyle = '#000'; x.fillRect(0, 0, 320, 180); return c; }
    const sh = t >= 33 && t <= 35 ? 0 : Math.round(t * 10) % 16;
    for (let y = 0; y < 180; y += 8) for (let xx = 0; xx < 320; xx += 8) { x.fillStyle = ((xx + y + sh) / 8) % 2 ? '#fff' : '#333'; x.fillRect(xx, y, 8, 8); } return c; };
  window.__grabs = [];
  Object.assign(window._vpNoteKit, { gdVideo: async () => ({ duration: 600, pause() {}, removeAttribute() {}, load() {}, remove() {} }), grab: async (v, t) => { window.__grabs.push(t); return paint(t); },
    liveGrab: async () => ({ canvas: paint(42), t: 42.3 }) });
  window.__fs.set('ainote_' + G, { v: 5, vid: G, title: 'ドライブの教則', at: 1000, noteAt: 1000, note: { title: 'T', lead: '', sections: [
    { type: 'principle', name: '膝を肩へ', shot: 30, why: '本文', clips: [{ text: 'x', t: 30, e: 40 }] },
    { type: 'principle', name: '足を高く', shot: 100, why: '本文2', clips: [{ text: 'y', t: 100, e: 110 }] }], pitfalls: [], check: [], common: [], clips: [], claims: [], core: '' } });
  window.__toastUndo = null; window.toastUndo = (m, fn) => { window.__toasts.push(String(m)); window.__toastUndo = fn; };
  window.__calls.length = 0;
  window.__reply = body => body.source === 'ainoteshot' ? (body.name === '足を高く' ? { error: '混んでいます' } : { index: 2, reason: '膝と肩が見える', costUsd: 0.003 }) : { error: 'x' };
}, G);
const vb17 = await vids();
await pg.evaluate(async G => { await window._wkAiNoteKit.load(G, true); window._wkAiNoteKit.queueShots(G, ['all']); }, G);
for (let i = 0; i < 60 && await pg.evaluate(() => window._wkAiNoteKit.shotPending('gd-SHOT1', 'all', 0) || window._wkAiNoteKit.shotPending('gd-SHOT1', 'all', 1)); i++) await wait(150);
await wait(300);
const d17 = await fsGet('ainote_' + G);
const sc17 = await pg.evaluate(() => window.__calls.filter(c => c.source === 'ainoteshot').map(c => ({ n: c.images.length, name: c.name, body: c.body })));
const gr17 = await pg.evaluate(() => window.__grabs.slice());
const s0 = d17.note.sections[0], s1b = d17.note.sections[1];
const img0 = s0.img ? await fsGet(s0.img) : null;
ck('shot から +0〜+8 秒を 0.5 秒ごとに撮る（1パート17コマ＋選んだ1枚）', gr17.filter(t => t >= 30 && t <= 38).length >= 17 && [30, 30.5, 34, 38].every(t => gr17.includes(t)), gr17.slice(0, 20));
ck('AI には候補を8枚以下・パートの名前と本文を送る（真っ黒なコマは送らない）', sc17.length === 2 && sc17.every(c => c.n >= 1 && c.n <= 8) && sc17[0].name === '膝を肩へ' && sc17[0].body === '本文', sc17);
ck('AI が選んだコマの時刻を shot に・shotBy=ai・写真の文書を img に（真っ黒の 30〜30.5 秒は選ばない）', s0.shotBy === 'ai' && s0.shot >= 31 && s0.shot <= 38 && /^ainoteimg_/.test(s0.img || '') && img0 && /^data:image\/jpeg/.test(img0.img), { s0, img: !!img0 });
ck('AI が答えなければ、数がいちばん良いコマ（shotBy=score）', s1b.shotBy === 'score' && s1b.shot >= 100 && s1b.shot <= 108 && !!s1b.img, s1b);
ck('写真の欄のほか（名前・本文・区間・解説の題）は変えない・動画のデータも変えない', s0.name === '膝を肩へ' && s0.why === '本文' && s0.clips.length === 1 && d17.note.title === 'T' && d17.noteAt === 1000 && await vids() === vb17);
await pg.evaluate(() => { window.__calls.length = 0; window.__grabs.length = 0; });
await pg.evaluate(G => window._wkAiNoteKit.queueShots(G, ['all']), G); await wait(400);
ck('一度選んだパートは選び直さない（AI も撮影も呼ばない）', await pg.evaluate(() => window.__calls.length === 0 && window.__grabs.length === 0));
await open(G); await wait(600);
const ph17 = await pg.evaluate(G => { const el = document.getElementById('vp-note-' + G); const im = el?.querySelector('.an-ph img'); return { img: !!im && /^data:image/.test(im.src), w: im ? im.getBoundingClientRect().width : 0, btn: el?.querySelectorAll('[data-an-setshot]').length }; }, G);
ck('ノートに小さく出る（幅160px以下）・パートごとに「この場面をサムネにする」', ph17.img && ph17.w > 0 && ph17.w <= 160 && ph17.btn === 2, ph17);
await pg.click(`#vp-note-${G} .an-ph`); await wait(150);
ck('写真を押すと大きく見る', await pg.evaluate(() => { const z = document.getElementById('vp-an-zoom'); return !!z && /^data:image/.test(z.querySelector('img').src); }));
await pg.click('#vp-an-zoom'); await wait(100);
const prevImg = s0.img;
await pg.click(`#vp-note-${G} [data-an-setshot="all|0"]`); await wait(500);
const d17b = await fsGet('ainote_' + G);
ck('「この場面をサムネにする」で、再生中のコマ（42.3秒）・shotBy=hand・新しい写真（前の写真の文書は残す）', d17b.note.sections[0].shot === 42.3 && d17b.note.sections[0].shotBy === 'hand' && d17b.note.sections[0].img !== prevImg && !!(await fsGet(prevImg)), d17b.note.sections[0]);
await pg.evaluate(() => window.__toastUndo && window.__toastUndo()); await wait(400);
const d17c = await fsGet('ainote_' + G);
ck('元に戻すと前の写真・時刻・選び方に戻る', d17c.note.sections[0].img === prevImg && d17c.note.sections[0].shotBy === 'ai' && d17c.note.sections[0].shot === s0.shot, d17c.note.sections[0]);
ck('ここまで動画のデータは1文字も変えない', await vids() === vb17);

console.log('⑪ ⚙ の AI・オーナーでない人');
const rows = await pg.evaluate(id => new Promise(res => { const get = () => window.wkAiRows(id, () => res(get())).map(r => ({ k: r.k, dis: r.dis, go: r.go, st: r.st })); const r = get(); setTimeout(() => res(get()), 600); }), A);
const rn = rows.find(r => r.k === 'note');
ck('AI に「解説ノート」・作ってあれば「開く」', rn && !rn.dis && rn.go === '開く', rows);
const rowsB = await pg.evaluate(id => new Promise(res => { const get = () => window.wkAiRows(id, () => {}).map(r => ({ k: r.k, dis: r.dis, st: r.st })); get(); setTimeout(() => res(get()), 600); }), B);
ck('字幕が無く解説も無い動画でも押せる・「字幕を作ってから解説を作ります」（v53.209）', rowsB.find(r => r.k === 'note')?.dis === false && /字幕を作ってから解説を作ります/.test(rowsB.find(r => r.k === 'note')?.st || ''), rowsB);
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
