// ═══ テーマの解説ノートの場面の形（v53.346・2026-12-23 オーナー「テーマもおなじように」）を、本物の index.html の Notes で見る ═══
// 使い方: node tools/opus-theme-scene-check.mjs（SHOT=ディレクトリ で画面を撮る）
//   ① 描いた後の画面で数える: 同じループが2回出ない・同じ動画のループが重ならない・1つの場面に解説1つとループ1つ・並びは part → まとまり → 動画の番号 → 時刻
//   ② 目次にまとまりの見出しと場面が出る・390px で横にはみ出さない ③ ループを押すとその区間・手で直した区間（loopEd）が効く
//   ④ 作り直しの結果（replaces）は、前の結果のブロックだけを入れ替える（ほかのブロック・ノートは1文字も変えない・元に戻せる・
//      手でループを直したノートは残して別のノートで足す・消したノートは戻さない・保存できるまで「取込済_」を付けない）
import http from 'http';
import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 60秒で打ち切り'); process.exit(3); }, 60000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8321;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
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
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.waitForFunction(() => window.videos && window.vpOpusThemeImportAll && window._notesCreateNote && window._notesOpusReplace, null, { timeout: 15000 });
const A = 'AAAAAAAAAAA', B = 'BBBBBBBBBBB';
const tracks = [{ n: 1, vid: A, title: '1本目の動画', dur: 600, ranges: [] }, { n: 2, vid: B, title: '2本目の動画', dur: 600, ranges: [] }, { n: 3, vid: 'CCCCCCCCCCC', title: '読んだだけの動画', dur: 600, ranges: [] }];
const sec = (part, chapter, name, clips, x) => Object.assign({ part, chapter, name, body: name + 'の解説の一段落目。\n二段落目。', table: null, clips }, x || {});
// 順番はばらばら・同じ区間が2回・少し重なる区間・動画の長さの外・違う動画の同じ話（clips 2つ）
const NOTE = { form: 'scene', title: '新しい題', lead: '説明', who: '講師は下', sections: [
  sec('ガード別', 'ラッソーガード', 'ラッソーガード：後ろの場面', [['2', '1:00', '2:00']]),
  sec('共通', '引き寄せ', '引き寄せ：2本目', [['2', '3:00', '4:00']]),
  sec('ガード別', 'ラッソーガード', 'ラッソーガード：前の場面', [['1', '1:00', '2:00'], ['2', '5:00', '5:40']], { table: { cols: ['相手', '講師'], rows: [['立つ', '引く']] } }),
  sec('共通', '引き寄せ', '引き寄せ：1本目の2つ目', [['1', '3:20', '4:30']]),
  sec('共通', '引き寄せ', '引き寄せ：1本目', [['1', '2:30', '3:30']]),
  sec('共通', '体重', '体重：同じ区間をもう一度', [['1', '1:05', '1:55']]),
  sec('共通', '体重', '体重：動画の外', [['1', '11:00', '12:00']]) ], unclear: [['1', '1:00', 'ラスト', 'ラッソー']], pitfalls: [['出さない失敗', '1', '0:01', '0:02']], check: [['出さない問い', '答え']] };
const OLD = t => ({ title: t, lead: '前の説明', sections: [{ name: 'パート1', body: '前の本文', clips: [['1', '0:01', '0:30', '札']] }] });
const oldBlk = (fid, t, x) => Object.assign({ type: 'opus', fid, theme: 'テーマ', tracks, note: OLD(t) }, x || {});
await pg.evaluate(({ A, B, blocks }) => {
  window.videos.length = 0;
  [A, B].forEach((id, i) => window.videos.push({ id, ytId: id, pt: 'youtube', title: (i + 1) + '本目の動画', duration: 600, tb: [], cat: [], pos: [], tags: [], memo: '', bookmarks: [] }));
  window._firebaseCurrentUser = () => ({ uid: 'u1', email: 'okujournal@gmail.com', getIdToken: async () => 'tok' });
  window.debounceSave = () => {}; window.wkSaveNow = async () => true; window.__ok = true;
  window._firebaseSaveNotes = async () => window.__ok; window._wkNotesReady = () => true;
  window._notesGetRoot().splice(0); window._notesGetData().splice(0);
  const T = c => ({ type: 'text', content: c });
  window._notesCreateNote({ name: '前の題1', blocks: [T('自分の文の前'), blocks[0], T('自分の文の後')] });
  window._notesCreateNote({ name: '自分で付けた名前', blocks: [blocks[1]] });
  window._notesCreateNote({ name: '前の題3', blocks: [blocks[2]] });
  window._notesCreateNote({ name: '関係ないノート', blocks: [T('そのまま')] });
  const nt = window._notesGetRoot().pop(); window._notesGetData().push({ id: 'f1', name: 'フォルダ', notes: [nt] });
}, { A, B, blocks: [oldBlk('OLD1', '前の題1'), oldBlk('OLD2', '前の題2'), oldBlk('OLD3', '前の題3', { loopEd: { [`${A}|1|30`]: { a: 5, b: 20, at: 1 } } })] });
const snap = () => pg.evaluate(() => JSON.stringify([window._notesGetRoot(), window._notesGetData()]));
const imp = async (files, ok) => pg.evaluate(async ({ files, ok }) => {
  window.__patch = []; window.__ok = ok; const of = window.fetch; window.__fq = '';
  window.fetch = async (u, o) => { u = String(u); const m = u.match(/\/drive\/v3\/files\/([^?]+)\?alt=media/);
    if (u.includes('/drive/v3/files?q=')) { window.__fq = decodeURIComponent(u); return new Response(JSON.stringify({ files: files.map(f => ({ id: f.id, name: f.name })) }), { status: 200 }); }
    if (m) return new Response(files.find(f => f.id === m[1]).body, { status: 200 });
    if (o && o.method === 'PATCH') { window.__patch.push(JSON.parse(o.body).name); return new Response('{}', { status: 200 }); }
    return of(u, o); };
  window.getDriveTokenIfAvailable = () => 'tk'; window.wkAiJobs?.clear('opus'); window.wkAiJobs?.clear('opusph');
  const r = await window.vpOpusThemeImportAll(); await new Promise(r => setTimeout(r, 60)); window.fetch = of;
  const j = window.wkAiJobs && window.wkAiJobs.get('opusph');
  return { r, patch: window.__patch, q: window.__fq, job: j && { head: j.head, go: j.go } };
}, { files, ok });
const pack = (id, replaces, title) => ({ id, name: `WAZA_解説ノートテーマ場面_${id}.json`, body: JSON.stringify({ kind: 'waza-ainote-theme-result', v: 1, at: '2026-12-23T00:00:00Z', theme: 'テーマ', tracks, replaces, item: { note: Object.assign({}, NOTE, { title }), model: 'm', effort: 'high', sec: 1, at: '2026-12-23T00:00:00Z' } }) });
const s0 = JSON.parse(await snap());
const FILES = [pack('N1', ['OLD1'], '新しい題1'), pack('N2', ['OLD2'], '新しい題2'), pack('N3', ['OLD3'], '新しい題3'), pack('N4', ['GONE'], '新しい題4')];
const i0 = await imp(FILES.slice(0, 1), false);
ck('④ ノートを保存できなければ「取込済_」を付けない', i0.patch.length === 0 && i0.r.swapped === 1, i0);
await pg.evaluate(s => { const [r, d] = JSON.parse(s); const R = window._notesGetRoot(); R.splice(0, R.length, ...r); const D = window._notesGetData(); D.splice(0, D.length, ...d); }, JSON.stringify(s0));   // 読み直しで消えた形
const i1 = await imp(FILES, true), s1 = JSON.parse(await snap());
ck('④ 新しい名前（テーマ場面_）も前の名前（テーマ結果_）も探す', /テーマ結果_/.test(i1.q) && /テーマ場面_/.test(i1.q), i1.q);
ck('④ 前の結果のブロックだけを入れ替える（前後の自分の文・ノートの id はそのまま）', s1[0][0].id === s0[0][0].id && s1[0][0].blocks.length === 3 && s1[0][0].blocks[1].fid === 'N1' && JSON.stringify([s1[0][0].blocks[0], s1[0][0].blocks[2]]) === JSON.stringify([s0[0][0].blocks[0], s0[0][0].blocks[2]]), s1[0][0].blocks.map(x => x.fid || x.content));
ck('④ 名前は、自動で付いた題のままのときだけ新しい題に・自分で付けた名前は変えない', s1[0][0].name === '新しい題1' && s1[0][1].name === '自分で付けた名前' && s1[0][1].blocks[0].fid === 'N2', s1[0].map(n => n.name));
ck('④ 手でループを直したノートは1文字も変えず、新しいものを別のノートで足す', JSON.stringify(s1[0][2]) === JSON.stringify(s0[0][2]) && s1[0].length === 4 && s1[0][3].blocks[0].fid === 'N3' && i1.r.added === 1, s1[0].map(n => n.name));
ck('④ 消したノートは戻さない・ほかのノートとフォルダは1文字も変えない・4件とも「取込済_」', !JSON.stringify(s1).includes('"N4"') && JSON.stringify(s1[1]) === JSON.stringify(s0[1]) && i1.patch.length === 4 && i1.patch.every(n => n.startsWith('取込済_')), i1.patch);
ck('④ 帯に「2つ、新しい形に入れ替えました」と「元に戻す」', i1.job && /2つ、新しい形に入れ替えました/.test(i1.job.head) && i1.job.go === '元に戻す', i1.job);
await pg.evaluate(() => { const n = window._notesGetRoot()[1]; n.blocks[0].loopEd = { x: { a: 1, b: 2 } }; });   // 入れ替えた後に、2つ目だけ手で直した
await pg.evaluate(() => { const j = window.wkAiJobs.get('opusph'); j.onGo(); }); const s2 = JSON.parse(await snap());
ck('④ 元に戻すと前の中身と名前に戻る・入れ替えた後に手で直したものは戻さない', JSON.stringify(Object.assign({}, s2[0][0], { updatedAt: 0 })) === JSON.stringify(Object.assign({}, s0[0][0], { updatedAt: 0 })) && s2[0][1].blocks[0].fid === 'N2', s2[0].map(n => n.name));
const i2 = await imp(FILES.slice(2, 3), true);
ck('④ 同じファイルは二度入れない', i2.r.added === 0 && i2.r.swapped === 0, i2.r);

// ── 描いた後の画面で数える ──
const nid = s1[0][3].id;
let seen = false; for (let i = 0; i < 8 && !seen; i++) { await pg.evaluate(id => { window.switchTab?.('notes'); window._notesOpenNote(id); }, nid); await pg.waitForTimeout(300); seen = await pg.evaluate(() => { const n = document.querySelector('.op-note.op-theme'); return !!n && n.getBoundingClientRect().height > 200; }); }
ck('ノートが画面に出ている（下は全部この画面で測る）', seen);
const read = () => pg.evaluate(() => { const n = document.querySelector('.op-note.op-theme'); const secs = [...n.querySelectorAll(':scope > .op-sec')].filter(s => !s.classList.contains('op-ng') && !/聞き取れて/.test((s.querySelector('.op-h2') || {}).textContent || ''));
  return { flow: [...n.children].filter(x => x.matches('.op-part,.op-ch,.op-sec')).map(x => x.matches('.op-part') ? 'P:' + x.textContent : x.matches('.op-ch') ? 'C:' + x.textContent : 'S:' + (x.querySelector('.op-h2') || {}).textContent),
    loops: [...n.querySelectorAll('a.op-chip[data-end]')].map(a => [a.dataset.key || '', a.textContent.replace(/\s+/g, ' ').trim()]), per: secs.map(s => s.querySelectorAll('a.op-chip').length), more: secs.map(s => s.querySelectorAll('.op-more-l').length), txt: n.textContent, wide: n.scrollWidth - n.clientWidth }; });
const v = await read();
ck('① 並び: part は書いてある順・まとまりは先に出てくる順・中は動画の番号 → 時刻の順', JSON.stringify(v.flow.filter(x => !/聞き取れて/.test(x))) === JSON.stringify(['P:ガード別', 'C:ラッソーガード', 'S:ラッソーガード：前の場面', 'S:ラッソーガード：後ろの場面', 'P:共通', 'C:体重', 'S:体重：同じ区間をもう一度', 'S:体重：動画の外', 'C:引き寄せ', 'S:引き寄せ：1本目', 'S:引き寄せ：1本目の2つ目', 'S:引き寄せ：2本目']), v.flow);
const rg = v.loops.map(([, t]) => { const m = t.match(/(\d+) ?(\d+:\d+)–(\d+:\d+)/); const q = x => x.split(':').reduce((a, y) => a * 60 + +y, 0); return m ? [m[1], q(m[2]), q(m[3])] : null; });
const over = rg.some((p, i) => rg.some((q, j) => j > i && p && q && p[0] === q[0] && Math.min(p[2], q[2]) > Math.max(p[1], q[1])));
ck('① 同じループは2回出ない・同じ動画のループは重ならない・長さと動画の名前が付く', rg.every(Boolean) && rg.length === 6 && new Set(rg.map(String)).size === 6 && !over && rg.some(r => String(r) === '1,210,270') && /1本目の動画/.test(v.loops[0][1]) && /1分/.test(v.loops[0][1]), v.loops);
ck('① 1つの場面にループ1つ・違う動画の同じ話だけ「ほかの所の同じ話」の下に2つ目', JSON.stringify(v.per) === JSON.stringify([2, 1, 0, 0, 1, 1, 1]) && v.more.join('') === '1000000', { per: v.per, more: v.more });
ck('① 失敗の一覧・理解チェックは出さない（場面の形では解説の中に書く）', !/出さない失敗|出さない問い/.test(v.txt));
ck('① 使った動画の本数はループが出ている動画だけ（読んだだけの動画は数えない）', /使った動画 2本（読んだ 3本のうち/.test(v.txt), v.txt.slice(0, 200));
await pg.evaluate(({ id, k }) => { const f = window._notesGetRoot().find(n => n.id === id); f.blocks[0].loopEd = { [k]: { a: 70, b: 95, at: 1 } }; window._notesRerenderNote(id); }, { id: nid, k: `${A}|60|120` }); await pg.waitForTimeout(150);
const v3 = await read(); ck('③ 手で直した区間がそのまま出る', /1:10–1:35/.test(v3.loops[0][1]), v3.loops[0]);
const hit = await pg.evaluate(() => { let got = null; const o = window.vpOpusThemeClip; window.vpOpusThemeClip = (...a) => { got = a.slice(0, 3); return false; }; const a = document.querySelectorAll('.op-note.op-theme a.op-chip')[2]; const r = a.getBoundingClientRect(); a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 })); window.vpOpusThemeClip = o; return got; });
ck('③ ループを押すとその動画のその区間', JSON.stringify(hit) === JSON.stringify([B, 60, 120]), hit);
if (process.env.SHOT) await (await pg.$('.op-note.op-theme')).screenshot({ path: process.env.SHOT + '/theme-scene.png' });
for (const w of [1300, 390]) {
  await pg.setViewportSize({ width: w, height: 800 }); await pg.waitForTimeout(250);
  const t = await pg.evaluate(async () => { const b = document.getElementById('nTocBtn'); b.click(); await new Promise(r => setTimeout(r, 150)); const p = document.getElementById('note-toc-pop'); const bs = [...p.querySelectorAll('.mfp-list button')], r = p.getBoundingClientRect(); const o = { n: bs.map(x => (x.className.match(/toc-\w/) || [''])[0] + ':' + x.textContent), in: r.width > 100 && r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, wide: document.querySelector('.op-note.op-theme').scrollWidth - document.querySelector('.op-note.op-theme').clientWidth }; b.click(); return o; });
  ck(`② 目次 ${w}px: 大きな区切り・まとまり・場面が並ぶ・画面の中・ノートが横にはみ出さない`, t.n[0] === 'toc-p:ガード別' && t.n[1] === 'toc-c:ラッソーガード' && t.n[2] === 'toc-s:ラッソーガード：前の場面' && t.n.filter(x => x.startsWith('toc-c')).length === 3 && t.in && t.wide <= 1, t);
}
if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/theme-scene-390.png' });
ck('エラーが出ない', !errs.length, errs);
await b.close(); srv.close();
console.log(fail ? `\n✗ ${fail}件` : '\n✓ すべて通りました');
process.exit(fail ? 1 : 0);
