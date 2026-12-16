// ═══ 解説ノート（Opus）を一括で（v53.299・オーナー「複数トラックを一括で解説できるように」「今と同じようにトラックごとに選べるように」・決定 2B・3B）═══
// 使い方: node tools/opus-bulk-check.mjs
// 本物の index.html と本物の docs/ainote-opus/index.html で、Claude と Google ドライブを偽物にして踏む:
//   ① WAZA の一括送信: 依頼のファイルは { v:3, prompt（ファイルのまま・全体に1つ）, items:[1本ずつ・1本のときと同じ中身] }
//   ② 字幕が無い動画は、先に字幕を作ってから送る（作らない選び方なら送らずに理由を返す）・動画のデータは書かない
//   ③ ページ: トラックの一覧・トラックごとに範囲を選べる（切り替えても選んだ範囲は残る）・範囲を選んだトラックだけ頼む
//   ④ ページ: 各トラックの文はそのトラックの字幕・結果のファイルはそのトラックの動画の名前と vid
//   ⑤ 開いていない動画にも、結果をメモの最後に入れる（今のメモの文字列はそのまま）・二度入れない・開いている動画は触らない
//   ⑥ クラウドの動画を読み終える前は入れない・「元に戻す」で入れる前のメモに戻る（その後に変わった動画は戻さない）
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
const FILE = fs.readFileSync(path.join(ROOT, 'prompts/ainote-opus.txt'), 'utf8');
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
  const SRT='1\\n00:00:01,000 --> 00:00:04,000\\nこんにちは\\n\\n2\\n00:00:05,000 --> 00:00:09,000\\nラストを深く入れて\\n\\n3\\n00:01:10,000 --> 00:01:12,000\\n{{roles}} は字幕の中の文字\\n';
  const doc=(id)=>({ get:()=>p(String(id||'').startsWith('ytsub_') && !(window.__nosub && window.__nosub.has(String(id).slice(6))) ? {exists:true,data:()=>({tracks:{ja:{srt:SRT}}})} : {exists:false,data:()=>({})}), set:()=>p(), update:()=>p(), delete:()=>p(), collection, onSnapshot:()=>noop });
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
pg.on('console', m => { if (/opusnote/.test(m.text())) console.log('    [console]', m.text()); });
pg.on('dialog', d => d.dismiss().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.waitForFunction(() => window.videos && window.vpOpusNoteSendBulk && window.vpOpusNoteImportAll, null, { timeout: 15000 });
const A = 'AAAAAAAAAAA', B = 'BBBBBBBBBBB', C = 'CCCCCCCCCCC';
const ORIG = '<div>自分のメモ <a class="ts-link" contenteditable="false" data-sec="5">▶ 0:05</a></div><div>2行目</div>';
await pg.evaluate(({ A, B, C, orig }) => {
  window.videos.length = 0;
  const mk = (id, title, extra) => Object.assign({ id, ytId: id, pt: 'youtube', title, duration: 232, tb: [], cat: [], pos: [], tags: [], memo: orig, bookmarks: [] }, extra || {});
  window.videos.push(mk(A, '1本目', { bookmarks: [{ time: 0, label: '最初' }, { time: 60, label: '次' }] }), mk(B, '2本目'), mk(C, '3本目'));
  window.__me = { uid: 'u1', email: 'okujournal@gmail.com', getIdToken: async () => 'tok' };
  window._firebaseCurrentUser = () => window.__me;
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  window.wkSaveNow = async () => { window.__saves++; return window.__saveOk !== false; };
  window.__nosub = new Set([B]);
}, { A, B, C, orig: ORIG });
const snap0 = await pg.evaluate(() => JSON.stringify(window.videos));
const send = async (o) => pg.evaluate(async ({ ids, o }) => {
  let clip = '';
  const cw = navigator.clipboard.writeText; navigator.clipboard.writeText = async t => { clip = t; };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => null;
  const gs = window.vpGenSubtitle; window.__subCalls = [];
  window.vpGenSubtitle = async (id, preset) => { window.__subCalls.push({ id, preset }); window.__nosub.delete(id); return { ok: true, cost: 0.01 }; };
  let r; try { r = await window.vpOpusNoteSendBulk(ids, o); } finally { navigator.clipboard.writeText = cw; window.getDriveTokenIfAvailable = tk; window.vpGenSubtitle = gs; }
  return { r, clip, subCalls: window.__subCalls };
}, { ids: [A, B], o });
const s0 = await send({ makeSub: false });
ck('② 字幕を作らない選び方なら、字幕の無い動画は送らずに理由を返す（字幕生成を呼ばない）',
  s0.r.ok && s0.r.n === 1 && s0.r.skipped.length === 1 && /字幕がありません/.test(s0.r.skipped[0].why) && !s0.subCalls.length, s0.r);
const s1 = await send({ makeSub: true, subLang: 'ja', srcLang: 'ja' });
const pk = JSON.parse(s1.clip || '{}');
ck('① 依頼のファイルは v:3・頼み方の文はファイルのまま全体に1つ・items は1本ずつ（prompt を持たない）',
  s1.r.ok && pk.kind === 'waza-ainote-request' && pk.v === 3 && pk.prompt === FILE && Array.isArray(pk.items) && pk.items.length === 2
  && pk.items.every(x => !('prompt' in x)) && pk.items[0].vid === A && pk.items[1].vid === B && pk.items[0].bookmarks.length === 2, { ok: s1.r.ok, v: pk.v, n: (pk.items || []).length });
ck('① 1本ずつの中身は1本のときと同じ形（字幕は1行ずつ・講師の上下・ブックマーク）',
  pk.items && pk.items[0].transcript === '[0:01] こんにちは\n[0:05] ラストを深く入れて\n[1:10] {{roles}} は字幕の中の文字' && pk.items[0].roles && pk.items[0].kind === 'waza-ainote-request', pk.items && pk.items[0]);
ck('② 字幕の無い動画は、先に字幕を作ってから送る（字幕の一括生成と同じ呼び方）',
  s1.r.made === 1 && s1.subCalls.length === 1 && s1.subCalls[0].id === B && s1.subCalls[0].preset.silent === true && s1.subCalls[0].preset.existing === 'skip' && pk.items[1].transcript.length > 0, s1.subCalls);
ck('② 送るだけでは動画のデータ（メモ・ブックマーク等）を1文字も変えない',
  await pg.evaluate(s => JSON.stringify(window.videos) === s, snap0));

// ── ページ ──
const NOTE = { title: '題', lead: '説明', sections: [{ name: 'パート', body: '本文', clips: [['0:01', '0:05', '札']] }] };
const RESP = JSON.stringify(NOTE);
const runPage = async (packText, act) => {
  const p2 = await ctx.newPage();
  p2.on('pageerror', e => errs.push('page: ' + String(e).split('\n')[0]));
  await p2.addInitScript(({ packText, resp }) => {
    window.__calls = []; window.__made = [];
    const b64 = t => { const u = new TextEncoder().encode(t); let s = ''; u.forEach(c => s += String.fromCharCode(c)); return btoa(s); };
    const mcp = { callTool: async (srv, tool, args) => {
      if (tool === 'search_files') return { payload: { files: [{ id: 'Q1', modifiedTime: JSON.parse(packText).at }] } };
      if (tool === 'download_file_content') return { content: [{ type: 'resource', resource: { uri: 'x', mimeType: 'text/plain', blob: b64(packText) } }] };
      if (tool === 'create_file') { window.__made.push(args); return { payload: { id: 'R' + window.__made.length } }; }
      throw { code: 'x' };
    } };
    const sample = async (input, opts) => { window.__calls.push({ input, model: opts.model, effort: opts.effort }); if (window.__slow) await new Promise(r => setTimeout(r, 2000)); if (window.__failN > 0) { window.__failN--; throw { code: 'network', message: 'the connection was lost' }; } return { text: resp, truncated: false, modelApplied: 'claude-opus-5-5' }; };
    window.claude = { use: n => Promise.resolve(n === 'mcp' ? mcp : n === 'sample' ? sample : null) };
  }, { packText, resp: RESP });
  await p2.goto(`http://localhost:${PORT}/docs/ainote-opus/index.html`, { waitUntil: 'domcontentloaded' });
  await p2.waitForFunction(() => document.getElementById('pickSc').textContent.length > 0, null, { timeout: 8000 }).catch(() => {});
  const r = await act(p2);
  await p2.close(); return r;
};
const go = async p2 => { const ok = await p2.evaluate(() => !document.getElementById('go').disabled); if (ok) { await p2.click('#go'); await p2.waitForFunction(() => !document.getElementById('busy').querySelector('.spin'), null, { timeout: 8000 }).catch(() => {}); await p2.waitForTimeout(200); } return ok; };
const pr1 = await runPage(s1.clip, async p2 => {
  const rows = await p2.$$eval('#pickSc tr[data-row]', xs => xs.map(x => x.textContent));
  const sum0 = await p2.textContent('#sum'); const goTxt = await p2.textContent('#go');
  const ok0 = await go(p2);   // 1本目はブックマークの選び方（何も選んでいない）→ 2本目（動画全体）だけ
  const c0 = await p2.evaluate(() => window.__calls.map(c => c.input));
  const m0 = await p2.evaluate(() => window.__made.map(m => m.title));
  return { rows, sum0, goTxt, ok0, c0, m0 };
});
ck('③ 1枚の表に全部のトラックが並ぶ（2本・何を作るかが行ごとに見える）', pr1.rows.length === 2 && /1本目/.test(pr1.rows[0]) && /選んでいません → 作りません/.test(pr1.rows[0]) && /2本目/.test(pr1.rows[1]) && /動画全体/.test(pr1.rows[1]) && /1本まとめて作る/.test(pr1.sum0 + pr1.goTxt), pr1.rows);
ck('③ 範囲を選んだトラックだけ頼む（1本目は選んでいないので頼まない）・結果のファイルはそのトラックの動画の名前',
  pr1.ok0 && pr1.c0.length === 1 && pr1.m0.length === 1 && pr1.m0[0].startsWith(`WAZA_解説ノート結果_${B}_`), { c: pr1.c0.length, m: pr1.m0 });
const pr2 = await runPage(s1.clip, async p2 => {
  await p2.click('#pickSc [data-i="0"][data-c="1"]'); await p2.waitForTimeout(100);   // 1本目のブックマーク「次」の札
  const d0 = await p2.textContent('#mds0'), d1 = await p2.textContent('#mds1');
  const kept = await p2.evaluate(() => document.querySelector('#pickSc [data-i="0"][data-c="1"]').classList.contains('on') && !document.querySelector('#pickSc [data-i="0"][data-c="0"]').classList.contains('on'));
  const sum = await p2.textContent('#sum'); const goT = await p2.textContent('#go');
  const ok = await go(p2);
  const calls = await p2.evaluate(() => window.__calls);
  const made = await p2.evaluate(() => window.__made.map(m => ({ title: m.title, pack: JSON.parse(m.textContent) })));
  const out = await p2.textContent('#out');
  return { d0, d1, kept, sum, go: goT, ok, calls, made, out };
});
ck('③ 行の札を押すとその行だけ選ばれ、行の下に何を作るかが出る（ほかの行は変わらない）',
  /ブックマーク: 次/.test(pr2.d0) && /動画全体/.test(pr2.d1) && pr2.kept && /2本まとめて作る/.test(pr2.go) && /2本のトラック・2個の範囲/.test(pr2.sum), { d0: pr2.d0, d1: pr2.d1, kept: pr2.kept, sum: pr2.sum });
const prAll = await runPage(s1.clip, async p2 => {
  await p2.click('#pickSc [data-all="bm"]'); await p2.waitForTimeout(100);
  if (process.env.SHOT) { await p2.setViewportSize({ width: 390, height: 800 }); await p2.screenshot({ path: process.env.SHOT + '/opus-table-390.png', fullPage: true }); await p2.setViewportSize({ width: 1200, height: 800 }); await p2.screenshot({ path: process.env.SHOT + '/opus-table-1200.png', fullPage: true }); }
  const a1 = [await p2.textContent('#mds0'), await p2.textContent('#mds1')];
  await p2.click('#pickSc [data-all="none"]'); await p2.waitForTimeout(100);
  const a2 = [await p2.textContent('#mds0'), await p2.textContent('#mds1'), await p2.evaluate(() => document.getElementById('go').disabled)];
  await p2.click('#pickSc [data-all="all"]'); await p2.waitForTimeout(100);
  const a3 = [await p2.textContent('#mds0'), await p2.textContent('#mds1'), await p2.textContent('#go')];
  await p2.click('#pickSc [data-i="1"][data-m="time"]'); await p2.waitForTimeout(100);
  await p2.fill('#pickSc input[data-i="1"][data-tm="b"]', '0:30'); await p2.waitForTimeout(100);
  const a4 = await p2.textContent('#mds1');
  return { a1, a2, a3, a4 };
});
ck('③ 「全部」のボタン: ブックマークがある動画だけブックマークを全部／全部外すと押せない／全部「動画全体」',
  /ブックマーク: /.test(prAll.a1[0]) && /動画全体/.test(prAll.a1[1]) && /作りません/.test(prAll.a2[0]) && /作りません/.test(prAll.a2[1]) && prAll.a2[2] === true
  && /動画全体/.test(prAll.a3[0]) && /動画全体/.test(prAll.a3[1]) && /2本まとめて作る/.test(prAll.a3[2]), prAll);
ck('③ 行の中で時刻を入れると、その行の下の文がその場で変わる', /時刻 0:00〜0:30/.test(prAll.a4), prAll.a4);
const trOf = s => (s.match(/\[\d+:\d\d\][^\n]*/g) || []).join('|');
ck('④ 各トラックの文はそのトラックの字幕（1本目は選んだ範囲 1:00〜 の行だけ・2本目は全文）・Opus・high',
  pr2.ok && pr2.calls.length === 2 && trOf(pr2.calls[0].input) === '[1:10] {{roles}} は字幕の中の文字' && trOf(pr2.calls[1].input) === trOf(pk.items[1].transcript)
  && pr2.calls.every(c => c.model === 'claude-opus-5-5' && c.effort === 'high'), pr2.calls.map(c => trOf(c.input)));
ck('④ 結果のファイルはトラックごとに、その動画の vid・名前・範囲で書く',
  pr2.made.length === 2 && pr2.made[0].pack.vid === A && pr2.made[0].pack.items[0].a === 60 && pr2.made[0].pack.items[0].label === '次'
  && pr2.made[1].pack.vid === B && pr2.made[1].title.includes(B) && /1本目：次/.test(pr2.out) && /2本目：動画全体/.test(pr2.out), pr2.made.map(m => ({ t: m.title, vid: m.pack.vid, a: m.pack.items[0].a })));
const pr5 = await runPage(s1.clip, async p2 => {
  await p2.evaluate(() => { window.__failN = 1; });   // 1つ目の範囲だけ失敗させる
  await p2.click('#pickSc [data-i="0"][data-c="1"]'); await p2.waitForTimeout(100);
  await go(p2);
  const msg1 = await p2.textContent('#busy'); const btn = await p2.textContent('#retry').catch(() => '');
  const c1 = await p2.evaluate(() => window.__calls.map(c => c.input)); const m1 = await p2.evaluate(() => window.__made.length);
  await p2.click('#retry'); await p2.waitForFunction(() => !document.getElementById('busy').querySelector('.spin'), null, { timeout: 8000 }).catch(() => {}); await p2.waitForTimeout(200);
  const c2 = await p2.evaluate(() => window.__calls.map(c => c.input)); const m2 = await p2.evaluate(() => window.__made.map(m => JSON.parse(m.textContent).vid));
  const msg2 = await p2.textContent('#busy'); const out = await p2.textContent('#out'); const again = await p2.$('#retry');
  return { msg1, btn, c1, m1, c2, m2, msg2, out, again: !!again };
});
ck('⑦ 失敗した範囲があると「作れなかった1個をもう一度作る」が出る',
  /1個の範囲を作れませんでした/.test(pr5.msg1) && /作れなかった1個をもう一度作る/.test(pr5.btn) && pr5.c1.length === 2 && pr5.m1 === 1, { msg: pr5.msg1, btn: pr5.btn, c: pr5.c1.length, m: pr5.m1 });
ck('⑦ 押すと失敗した範囲だけを頼み直す（できた方は頼まない・送り直さない）・できた方の解説は残る',
  pr5.c2.length === 3 && pr5.c2[2] === pr5.c1[0] && pr5.m2.length === 2 && pr5.m2[0] === B && pr5.m2[1] === A && !pr5.again && !/作れませんでした/.test(pr5.msg2) && /1本目：次/.test(pr5.out) && /2本目：動画全体/.test(pr5.out),
  { c: pr5.c2.length, m: pr5.m2, msg: pr5.msg2, again: pr5.again });
const pr3 = await runPage(JSON.stringify(pk.items[0] && Object.assign({}, pk.items[0], { prompt: FILE })), async p2 => ({ trks: await p2.$$('#pickSc .mtab, #pickSc [data-all]'), vid: await p2.textContent('#vid') }));
const pr4 = await runPage(s1.clip, async p2 => {
  await p2.evaluate(() => { window.__slow = true; });
  await p2.click('#go'); await p2.waitForTimeout(50);
  const busyList = await p2.evaluate(() => document.getElementById('pickSc').classList.contains('trk-busy'));
  return { busyList };
});
ck('③ 作っている間は表を押せない形にする', pr4.busyList, pr4);
ck('③ 1本だけの依頼（前からの形）は今までどおり表を出さない（前の範囲の選び方のまま）', !pr3.trks.length && /1本目/.test(pr3.vid), pr3.vid);

// ── 開いていない動画に取り込む ──
const results = pr2.made;   // ページが書いた結果のファイル
const imp = await pg.evaluate(async ({ results, A, B, C }) => {
  const files = results.map((m, i) => ({ id: 'F' + i, name: m.title, body: JSON.stringify(m.pack) }));
  window.__patch = [];
  const of = window.fetch;
  window.fetch = async (u, o) => {
    u = String(u);
    if (u.includes('/drive/v3/files?q=')) return new Response(JSON.stringify({ files: files.map(f => ({ id: f.id, name: f.name })) }), { status: 200 });
    const m = u.match(/\/drive\/v3\/files\/([^?]+)\?alt=media/); if (m) { const f = files.find(x => x.id === decodeURIComponent(m[1])); return new Response(f ? f.body : '', { status: f ? 200 : 404 }); }
    if (/\/drive\/v3\/files\/[^?]+\?fields=id/.test(u) && o && o.method === 'PATCH') { window.__patch.push(u); return new Response('{}', { status: 200 }); }
    return of(u, o);
  };
  window.getDriveTokenIfAvailable = () => 'tk';
  const before = Object.fromEntries(window.videos.map(v => [v.id, v.memo]));
  window._wkVideosReady = () => false;
  const r0 = await window.vpOpusNoteImportAll();
  const same0 = window.videos.every(v => v.memo === before[v.id]);
  window._wkVideosReady = () => true;
  window.openVPanelId = B;   // 2本目は開いている＝ここでは触らない
  // 保存できなかったら名前は変えない（v53.306）。読み直しでメモが消えた形にして、次はもう一度入ることを見る
  window.__saveOk = false;
  const rf = await window.vpOpusNoteImportAll();
  await new Promise(r => setTimeout(r, 50));
  const failPatch = window.__patch.length, failIn = /class="op-note"/.test(window.videos.find(v => v.id === A).memo);
  window.videos.find(v => v.id === A).memo = before[A];
  window.__saveOk = true;
  const r1 = await window.vpOpusNoteImportAll();
  await new Promise(r => setTimeout(r, 50));
  const memA = window.videos.find(v => v.id === A).memo, memB = window.videos.find(v => v.id === B).memo, memC = window.videos.find(v => v.id === C).memo;
  const saves = window.__saves;
  const r2 = await window.vpOpusNoteImportAll();   // 二度目は入れない（入れた印がある）
  const memA2 = window.videos.find(v => v.id === A).memo;
  const job = window.wkAiJobs && window.wkAiJobs.get('opus');
  return { rf, failPatch, failIn, r0, same0, r1, r2, memA, memB, memC, memA2, saves, patch: window.__patch.length, before, job: job && { head: job.head, go: job.go, goOnly: job.goOnly } };
}, { results, A, B, C });
ck('⑥ クラウドの動画を読み終える前は、どの動画のメモにも入れない', imp.r0.skipped && imp.same0, imp.r0);
ck('⑤ 開いていない動画のメモに、今のメモの文字列はそのまま最後にブロックを足す',
  imp.r1.ok && imp.r1.added === 1 && imp.memA.startsWith(imp.before[A]) && /class="op-note"/.test(imp.memA) && /data-opus-vid="AAAAAAAAAAA"/.test(imp.memA) && imp.saves >= 1, { r1: imp.r1, head: imp.memA.slice(0, 120) });
ck('⑤ 開いている動画・結果の無い動画は触らない', imp.memB === imp.before[B] && imp.memC === imp.before[C]);
ck('⑤b 保存できなかったときは名前に「取込済_」を付けない（読み直してメモが無ければ、もう一度入る）', imp.rf.added === 1 && imp.failIn && imp.failPatch === 0 && imp.r1.added === 1, { rf: imp.rf, failPatch: imp.failPatch, r1: imp.r1 });
ck('⑤ 入れたファイルは名前に「取込済_」・二度目は入れない', imp.patch >= 1 && imp.r2.added === 0 && imp.memA2 === imp.memA, { patch: imp.patch, r2: imp.r2 });
ck('⑥ 帯に「元に戻す」（押したときだけ）', imp.job && /1本の動画のメモに入れました/.test(imp.job.head) && imp.job.go === '元に戻す' && imp.job.goOnly === true, imp.job);
const und = await pg.evaluate(({ A, before }) => { window.wkAiJobs.get('opus').onGo(); return window.videos.find(v => v.id === A).memo === before; }, { A, before: imp.before[A] });
ck('⑥ 「元に戻す」で入れる前のメモに戻る', und);
const und2 = await pg.evaluate(async ({ A, before }) => {
  window.getDriveTokenIfAvailable = () => 'tk';
  // もう一度入れて、その後に手で書き足してから戻す → 戻さない
  window.openVPanelId = null;
  const r = await window.vpOpusNoteImportAll();
  const v = window.videos.find(x => x.id === A); v.memo += '<div>後で書いた</div>';
  window.wkAiJobs.get('opus').onGo();
  return { r, kept: /後で書いた/.test(v.memo) && /op-note/.test(v.memo) };
}, { A, before: imp.before[A] });
ck('⑥ その後にメモが変わった動画は、元に戻すを押しても戻さない', und2.kept, und2);

ck('エラーが出ない', !errs.length, errs);
await b.close(); srv.close();
console.log(fail ? `\n✗ ${fail}件` : '\n✓ すべて通りました');
process.exit(fail ? 1 : 0);
