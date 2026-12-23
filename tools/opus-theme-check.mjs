// ═══ テーマで解説ノート（v53.312・オーナー「トラック横断で1つの解説ノートを作る」「ユーザーが解説のテーマを作るから、それに沿った内容を」）═══
// 使い方: node tools/opus-theme-check.mjs
// 本物の index.html と本物の docs/ainote-theme/index.html で、Claude と Google ドライブを偽物にして踏む:
//   ① WAZA: 依頼のファイルは別の名前・{ kind:'waza-ainote-theme-request', pick・outline・write（prompts/ainote-theme-….txt のまま）, items }・動画のデータを書かない
//   ② ページ: テーマが空なら作れない・Opus に1回だけ・差し込むのは {{theme}} と {{videos}} だけ（ほかは文のまま）・範囲を選んだトラックだけ番号つきで入る
//   ③ ページ: 結果のファイルは { kind:'waza-ainote-theme-result', theme, tracks（番号・vid）, item }
//   ④ WAZA: Notes に新しいノートを1つ足す（今あるノートは1文字も変えない）・二度入れない・保存できたときだけ「取込済_」・保存できなければ名前を変えない
//   ⑤ Notes で描ける・札を押すとその動画をその区間で開く
// ═══ （以下の土台は opus-bulk-check と同じ）解説ノート（Opus）を一括で（v53.299・オーナー「複数トラックを一括で解説できるように」「今と同じようにトラックごとに選べるように」・決定 2B・3B）═══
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
const PORT = 8319;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const PR = f => fs.readFileSync(path.join(ROOT, 'prompts/' + f), 'utf8');
const PICKF = PR('ainote-theme-pick.txt'), OUTLINEF = PR('ainote-theme-outline.txt'), WRITEF = PR('ainote-theme-write.txt');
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
pg.on('console', m => { if (/opustheme/.test(m.text())) console.log('    [console]', m.text()); });
pg.on('dialog', d => d.dismiss().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.waitForFunction(() => window.videos && window.vpOpusNoteSendBulk && window.vpOpusThemeImportAll && window._notesCreateNote, null, { timeout: 15000 });
const A = 'AAAAAAAAAAA', B = 'BBBBBBBBBBB';
await pg.evaluate(({ A, B }) => {
  window.videos.length = 0;
  const mk = (id, title, extra) => Object.assign({ id, ytId: id, pt: 'youtube', title, duration: 232, tb: [], cat: [], pos: [], tags: [], memo: '<div>自分のメモ</div>', bookmarks: [] }, extra || {});
  window.videos.push(mk(A, '1本目', { bookmarks: [{ time: 0, label: '最初' }, { time: 60, label: '次' }], bmDividers: [{ time: 60, label: '後半' }] }), mk(B, '2本目'));
  window.__me = { uid: 'u1', email: 'okujournal@gmail.com', getIdToken: async () => 'tok' };
  window._firebaseCurrentUser = () => window.__me;
  window.debounceSave = () => {}; window.wkSaveNow = async () => true;
  // Notes: クラウドの代わり（保存の成否を選べる）
  window.__nsaves = 0; window.__notesOk = true;
  window._firebaseSaveNotes = async () => { window.__nsaves++; return window.__notesOk; };
  window._wkNotesReady = () => true;
  window._notesCreateNote({ name: '前からあるノート', blocks: [{ type: 'text', content: 'そのまま' }] });
}, { A, B });
const snapV = await pg.evaluate(() => JSON.stringify(window.videos));
const snapN0 = await pg.evaluate(() => JSON.stringify(window._notesGetRoot()));
const sent = await pg.evaluate(async ({ ids }) => {
  let clip = ''; const cw = navigator.clipboard.writeText; navigator.clipboard.writeText = async t => { clip = t; };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => null;
  let r; try { r = await window.vpOpusNoteSendBulk(ids, { theme: true, makeSub: false }); } finally { navigator.clipboard.writeText = cw; window.getDriveTokenIfAvailable = tk; }
  return { r, clip };
}, { ids: [A, B] });
const pk = JSON.parse(sent.clip || '{}');
ck('① WAZA: テーマの依頼は kind:waza-ainote-theme-request・頼み方の文3つはファイルのまま・2本・ページはテーマのページ',
  sent.r.ok && pk.kind === 'waza-ainote-theme-request' && pk.pick === PICKF && pk.outline === OUTLINEF && pk.write === WRITEF && !('prompt' in pk) && (pk.items || []).length === 2 && pk.items.every(x => !('prompt' in x)) && /KT6GyvFpnBUVo63Q1hamQ5/.test(sent.r.url), { r: sent.r, kind: pk.kind });
ck('① 送るだけでは動画のデータを1文字も変えない', await pg.evaluate(s => JSON.stringify(window.videos) === s, snapV));

// 前の形（v53.345 まで）のノート。Notes にもう入っているので、今までどおり描けること（④〜⑥・⑧ はこれで見る）
const NOTE = { title: 'テーマの題', lead: '説明', who: '講師は下', sections: [{ name: 'パート1', body: '本文', clips: [['1', '0:01', '0:05', '1本目の札'], ['2', '1:10', '1:12', '2本目の札'], ['3', '0:01', '0:02', '無い動画']] }], pitfalls: [['失敗', '2', '0:05', '0:09']], check: [['問い', '答え']], unclear: [] };
const OLDRES = JSON.stringify({ kind: 'waza-ainote-theme-result', v: 1, at: new Date().toISOString(), theme: 'ラッソーの崩し', tracks: [{ n: 1, vid: A, title: '1本目', dur: 232, ranges: [{ a: 60, b: 232, label: '次' }] }, { n: 2, vid: B, title: '2本目', dur: 232, ranges: [] }],
  item: { note: NOTE, model: 'claude-opus-5-5', effort: 'high', sec: 10, at: new Date().toISOString(), inChars: 1, outChars: 1, truncated: false, tplSha: '' } });
// ページの偽の返事（場面の形）: 2本目の場面は順番を逆に返す・題に技の名前を入れ忘れる・無い動画を混ぜる
const RESP = { pick: JSON.stringify({ scenes: [
    { v: '2', a: '1:10', b: '1:40', tech: 'ラッソーガード', name: '相手を引き寄せる', body: '2本目の後ろの話だから。', table: {} },
    { v: '2', a: '0:01', b: '0:40', tech: 'ラッソーガード', name: 'ラッソーガード：足を入れる', body: '2本目の前の話だから。', table: { cols: ['相手', '講師'], rows: [['立つ', '引く']] } },
    { v: '1', a: '1:10', b: '1:50', tech: 'ラッソーガード', name: 'ラッソーガード：足を深く入れる', body: '1本目の話だから。', table: {} },
    { v: '9', a: '0:01', b: '0:09', tech: '', name: '無い動画', body: '無い動画', table: {} }], unclear: [['1', '1:10', 'ラスト', 'ラッソー']] }),
  outline: JSON.stringify({ title: 'テーマの題', lead: '説明', who: '講師は下', sections: [{ part: '', chapter: '引き寄せ', items: ['S3'] }, { part: '', chapter: 'ラッソーガード', items: ['S1', 'S2'] }] }),
  write: JSON.stringify({ merge: [{ ids: ['S1', 'S2'], name: '足を深く入れて引く', body: 'まとめた解説だから。', table: {} }] }) };
const p2 = await ctx.newPage();
p2.on('pageerror', e => errs.push('page: ' + String(e).split('\n')[0]));
const HEADS = { pick: PICKF.split('{{theme}}')[0], outline: OUTLINEF.split('{{theme}}')[0], write: WRITEF.split('{{theme}}')[0] };
await p2.addInitScript(({ packText, resp, heads }) => {
  window.__calls = []; window.__made = [];
  const b64 = t => { const u = new TextEncoder().encode(t); let s = ''; u.forEach(c => s += String.fromCharCode(c)); return btoa(s); };
  const mcp = { callTool: async (srv, tool, args) => {
    if (tool === 'search_files' && /mimeType = 'application\/vnd\.google-apps\.folder'/.test(args.query)) return { payload: { files: /title = 'WAZA_解説ノート'/.test(args.query) && /parentId = 'root'/.test(args.query) ? [{ id: 'D1' }] : [] } };
    if (tool === 'search_files') { if (/依頼/.test(args.query)) window.__q = args.query; else return { payload: { files: [] } }; return { payload: { files: [{ id: 'Q1', modifiedTime: JSON.parse(packText).at }] } }; }
    if (tool === 'download_file_content') return { content: [{ type: 'resource', resource: { uri: 'x', mimeType: 'text/plain', blob: b64(packText) } }] };
    if (tool === 'create_file') { window.__made.push(args); return { payload: { id: 'R' + window.__made.length } }; }
    throw { code: 'x' };
  } };
  const sample = async (input, opts) => { const kind = Object.keys(heads).find(k => input.startsWith(heads[k])) || 'one'; window.__calls.push({ kind, input, model: opts.model, effort: opts.effort }); return { text: resp[kind] || '{}', truncated: false, modelApplied: 'claude-opus-5-5' }; };
  window.claude = { use: n => Promise.resolve(n === 'mcp' ? mcp : n === 'sample' ? sample : null) };
}, { packText: sent.clip, resp: RESP, heads: HEADS });
await p2.goto(`http://localhost:${PORT}/docs/ainote-theme/index.html`, { waitUntil: 'domcontentloaded' });
await p2.waitForFunction(() => document.getElementById('pickSc').textContent.length > 0, null, { timeout: 8000 }).catch(() => {});
const q = await p2.evaluate(() => window.__q || '');
const rows = await p2.$$eval('#pickSc tr[data-row]', xs => xs.length);
const dis0 = await p2.evaluate(() => document.getElementById('go').disabled);
await p2.click('#pickSc [data-i="0"][data-m="bm"]'); await p2.waitForTimeout(80);
await p2.click('#pickSc [data-i="0"][data-c="0"]'); await p2.waitForTimeout(80);   // 1本目は「次」（1:00〜）だけ
await p2.fill('#theme', 'ラッソーの崩し'); await p2.waitForTimeout(80);
const dis1 = await p2.evaluate(() => document.getElementById('go').disabled);
if (process.env.SHOT) await p2.screenshot({ path: process.env.SHOT + '/theme-page.png', fullPage: true });
await p2.click('#go');
await p2.waitForFunction(() => !document.getElementById('busy').querySelector('.spin') && window.__made.length, null, { timeout: 8000 }).catch(() => {});
await p2.waitForTimeout(200);
const calls = await p2.evaluate(() => window.__calls), made = await p2.evaluate(() => window.__made);
const out = await p2.textContent('#out');
if (process.env.SHOT) await p2.screenshot({ path: process.env.SHOT + '/theme-out.png', fullPage: true });
ck('② ページは別の依頼のファイルを読む・表に2本', /WAZA_解説ノートテーマ依頼\.json/.test(q) && rows === 2, { q, rows });
ck('② テーマが空なら作れない・書くと作れる', dis0 === true && dis1 === false, { dis0, dis1 });
const inp = calls[0] && calls[0].input || '';
const [pre, rest] = PICKF.split('{{theme}}'); const [mid, post] = (rest || '').split('{{videos}}');
ck('② 少ない字幕なら 場面 → まとまり → 同じ話のまとめ の3回（Opus・high）・差し込むのはテーマと字幕だけ（ほかは頼み方の文のまま）',
  calls.map(c => c.kind).join() === 'pick,outline,write' && calls.every(c => c.model === 'claude-opus-5-5' && c.effort === 'high') && inp.startsWith(pre + 'ラッソーの崩し' + mid) && inp.endsWith(post), { k: calls.map(c => c.kind) });
ck('② 動画は番号つき・選んだ範囲の行だけ（1本目は 1:00〜 の行だけ・2本目は全文）',
  /【動画1】1本目/.test(inp) && /【動画2】2本目/.test(inp) && !/\[0:01\] こんにちは[\s\S]*【動画2】/.test(inp) && /【動画1】[\s\S]*\[1:10\][\s\S]*【動画2】[\s\S]*\[0:01\] こんにちは/.test(inp), inp.slice(inp.lastIndexOf('動画：')));
ck('② 動画ごとに範囲の中のブックマークと仕切り（章の名前）を渡す・無ければ「なし」（v53.337・技の名前を Opus に渡す）',
  /【動画1】1本目[\s\S]*ブックマークと仕切り：\n1:00 ［仕切り］後半\n1:00 次\n字幕：/.test(inp) && !/0:00 最初/.test(inp) && /【動画2】2本目[\s\S]*ブックマークと仕切り：\nなし\n字幕：/.test(inp), inp.slice(inp.lastIndexOf('動画：')).slice(0, 300));
const mRes = made.find(m => /場面_/.test(m.title)); const res = mRes ? JSON.parse(mRes.textContent) : {};
const nS = res.item ? res.item.note : { sections: [] };
ck('③ 結果のファイル: 前の版の WAZA から見えない名前「テーマ場面_」・kind・テーマ・番号と vid・場面の形のノート',
  made.filter(m => /場面_/.test(m.title)).length === 1 && /^WAZA_解説ノートテーマ場面_\d+\.json$/.test((made.find(m => /場面_/.test(m.title)) || {}).title) && res.kind === 'waza-ainote-theme-result' && res.theme === 'ラッソーの崩し'
  && res.tracks.length === 2 && res.tracks[0].n === 1 && res.tracks[0].vid === A && res.tracks[0].ranges[0].a === 60 && res.tracks[1].vid === B && nS.form === 'scene' && nS.title === 'テーマの題', { t: made.map(m => m.title), kind: res.kind });
ck('③ 1つの場面＝解説1つ＋ループ1つ・違う動画の同じ話は1つの解説にまとめて元のループを並べる・題に技の名前（AI が忘れたら頭に付ける）・動画の順（AI の順は使わない）・無い動画は捨てる',
  JSON.stringify(nS.sections.map(x => [x.chapter, x.name, x.clips.map(c => c.join(' '))])) === JSON.stringify([['ラッソーガード', 'ラッソーガード：足を深く入れて引く', ['1 1:10 1:50', '2 0:01 0:40']], ['引き寄せ', 'ラッソーガード：相手を引き寄せる', ['2 1:10 1:40']]])
  && !nS.pitfalls && !nS.check && JSON.stringify(nS.unclear) === JSON.stringify([['1', '1:10', 'ラスト', 'ラッソー']]), nS.sections.map(x => [x.chapter, x.name, x.clips]));
ck('③ 結果のファイルはフォルダ「WAZA_解説ノート」（マイドライブ直下）に書く（2026-12-18 オーナー「保存場所、ここじゃこまる」）', made.length && made.every(m => m.parentId === 'D1'), made.map(m => m.parentId));
ck('③ ページの表示: 題・まとまりの見出し・ループ（動画の名前つき）・WAZA へ送った', /テーマの題/.test(out) && /引き寄せ/.test(out) && /ほかの所の同じ話/.test(out) && /2本目/.test(out) && /WAZA へ送りました/.test(out) && !/無い動画/.test(out), out.slice(0, 300));
await p2.close();

// ── WAZA に取り込む ──
const imp = async (ok, exp) => pg.evaluate(async ({ body, ok, exp }) => {
  window.__patch = []; window.__notesOk = ok; window.__ref = 0;
  const of = window.fetch;
  window.fetch = async (u, o) => { u = String(u);
    if (exp && /googleapis/.test(u) && !(o && o.headers && String(o.headers.Authorization) === 'Bearer tk2')) return new Response('{}', { status: 401 });
    if (u.includes('/drive/v3/files?q=')) return new Response(JSON.stringify({ files: [{ id: 'TF1', name: 'WAZA_解説ノートテーマ結果_1.json' }] }), { status: 200 });
    if (/\/drive\/v3\/files\/TF1\?alt=media/.test(u)) return new Response(body, { status: 200 });
    if (/\/drive\/v3\/files\/[^?]+\?fields=id/.test(u) && o && o.method === 'PATCH') { window.__patch.push(u); return new Response('{}', { status: 200 }); }
    return of(u, o); };
  window.getDriveTokenIfAvailable = () => 'tk'; window.refreshDriveTokenSilently = async () => { window.__ref++; return exp === 'dead' ? null : 'tk2'; };
  const r = await window.vpOpusThemeImportAll();
  await new Promise(r => setTimeout(r, 50)); window.fetch = of;
  const root = window._notesGetRoot();
  return { r, ref: window.__ref, patch: window.__patch.length, n: root.length, notes: JSON.stringify(root), job: window.wkAiJobs && window.wkAiJobs.get('opus'), err: window.wkAiJobs && window.wkAiJobs.get('opuserr') };
}, { body: OLDRES, ok, exp });
const i0 = await imp(false);
ck('④ ノートを保存できなければ「取込済_」を付けない（ノートは足してある）', i0.r.added === 1 && i0.patch === 0 && i0.n === 2, i0);
await pg.evaluate(() => { const root = window._notesGetRoot(); root.splice(1); });   // 読み直しで消えた形
const i1 = await imp(true);
const nn = JSON.parse(i1.notes);
ck('④ 保存できたら「取込済_」・Notes に新しいノートを1つ（名前は題・ブロック type:opus に fid・テーマ・番号つきの動画）',
  i1.r.added === 1 && i1.patch === 1 && i1.n === 2 && nn[1].name === 'テーマの題' && nn[1].blocks.length === 1 && nn[1].blocks[0].type === 'opus' && nn[1].blocks[0].fid === 'TF1' && nn[1].blocks[0].theme === 'ラッソーの崩し' && nn[1].blocks[0].tracks[1].vid === B, i1);
ck('④ 今あるノートは1文字も変えない', JSON.stringify(nn[0]) === JSON.stringify(JSON.parse(snapN0)[0]));
ck('④ 帯に「開く」', i1.job && /テーマの解説ノート「テーマの題」を Notes に入れました/.test(i1.job.head) && i1.job.go === '開く', i1.job);
const i2 = await imp(true);
ck('④ 二度入れない（同じファイルのブロックがあれば入れない）', i2.r.added === 0 && i2.n === 2, i2.r);
// ④b ドライブの鍵が切れていたら（401）黙って取り直して読み直す（v53.321・2026-12-18 オーナーの画面「Google ドライブの返事 401」）
await pg.evaluate(() => { const root = window._notesGetRoot(); root.splice(1); });
const i3 = await imp(true, 'exp');
ck('④b 鍵が切れていても、取り直して読み直し、ノートを入れる（取り直しは1回）', i3.r.added === 1 && i3.n === 2 && i3.ref === 1 && i3.patch === 1, { r: i3.r, ref: i3.ref });
await pg.evaluate(() => { const root = window._notesGetRoot(); root.splice(1); });
const i4 = await imp(true, 'dead');
ck('④b 取り直せなければ入れず、「返事 401」ではなく認証が切れていると言う', i4.r.ok === false && i4.n === 1 && i4.err && /認証が切れています/.test(JSON.stringify(i4.err)) && !/返事 401/.test(JSON.stringify(i4.err)), { r: i4.r, err: i4.err });
await pg.evaluate(() => { window.wkAiJobs && window.wkAiJobs.clear && window.wkAiJobs.clear('opuserr'); });
const i5 = await imp(true);
ck('④b 元に戻す（入れ直せる）', i5.r.added === 1 && i5.n === 2, i5.r);
ck('④ 取り込みでも動画のデータを変えない', await pg.evaluate(s => JSON.stringify(window.videos) === s, snapV));

// ── Notes で描く・札を押す ──
const rn = await pg.evaluate(async () => {
  const id = window._notesGetRoot()[1].id;
  window.__open = []; window.vpOpenAt = (v, t) => window.__open.push([v, t]);
  window._notesOpenNote(id); await new Promise(r => setTimeout(r, 400));
  const el = document.querySelector('.op-note.op-theme');
  const chips = el ? [...el.querySelectorAll('a.op-chip')].map(a => a.textContent) : [];
  const c2 = el && [...el.querySelectorAll('a.op-chip')].find(a => /2本目の札/.test(a.textContent)); c2 && c2.click();
  return { has: !!el, chips, txt: el ? el.textContent : '', open: window.__open };
});
if (process.env.SHOT) { const el = await pg.$('.op-note.op-theme'); if (el) await el.screenshot({ path: process.env.SHOT + '/theme-note.png' }).catch(e => console.log('shot', String(e).slice(0, 120))); console.log('    tab:', await pg.evaluate(() => [...document.querySelectorAll('.tab-pane,[id^=tab-]')].filter(x => x.offsetParent).map(x => x.id).join(','))); }
ck('⑤ Notes でブロックが描ける（題・テーマ・動画の一覧・札・失敗・理解チェック）',
  rn.has && /テーマの題/.test(rn.txt) && /ラッソーの崩し/.test(rn.txt) && /1本目/.test(rn.txt) && rn.chips.length === 3 && /講師が挙げた失敗/.test(rn.txt) && /理解チェック/.test(rn.txt), rn);
ck('⑤ 札を押すと（Notes の中では）その動画のその区間を、ノートを隠さずに開く（動画パネルは開かない）', rn.open.length === 0, rn.open);
// ⑤b 同じループはノート全体で1回だけ・つなぐのは同じパートの中だけ（v53.343・オーナー「同じループを何度も何度も出すな」。前は v53.321 でノート全部の区間をつないでいた）
const jc = await pg.evaluate(() => {
  const blk = { type: 'opus', fid: 'X', theme: 't', tracks: [{ n: 1, vid: 'v1', title: 'A' }, { n: 2, vid: 'v2', title: 'B' }], note: { title: 'T', sections: [
    { name: 'P1', body: 'x', clips: [['1', '1:00', '1:12', 'あ'], ['1', '1:40', '1:50', 'う'], ['2', '0:10', '0:20', 'え'], ['1', '5:00', '5:08', 'お']] },
    { name: 'P2', body: 'y', clips: [['1', '1:15', '1:35', 'い'], ['1', '9:00', '8:00', 'か']] }],
    pitfalls: [['失敗', '1', '1:45', '1:48']] } };
  const d = document.createElement('div'); d.innerHTML = window._opusThemeHtml(blk);
  return [...d.querySelectorAll('.op-sec')].map(s => [...s.querySelectorAll('a.op-chip')].map(a => a.textContent.trim()));
});
ck('⑤b 同じパートの中で10秒以内に続く区間だけ1つにつなぐ・ほかのパートの区間には広げない・離れた区間と別の動画は別の札・終わりが前の区間は始まりだけ・前に出たループの中の失敗は札を出さない',
  JSON.stringify(jc) === JSON.stringify([['1 1:00–1:12 あ', '1 1:40–1:50 う', '2 0:10–0:20 え', '1 5:00–5:08 お'], ['1 1:15–1:35 い', '1 9:00 か'], []]), jc);
const jd = await pg.evaluate(() => {
  const d = document.createElement('div'); d.innerHTML = window._opusThemeHtml({ type: 'opus', fid: 'X', theme: 't', tracks: [{ n: 1, vid: 'v1', title: 'A' }, { n: 2, vid: 'v2', title: 'B' }], note: { title: 'T', sections: [
    { name: 'P1', body: 'x', clips: [['1', '1:00', '1:12', 'あ'], ['1', '1:15', '1:40', 'い']] }, { name: 'P2', body: 'y', clips: [['1', '1:00', '1:40', 'う'], ['2', '1:00', '1:40', 'え']] }] } });
  return [...d.querySelectorAll('.op-sec')].map(s => [...s.querySelectorAll('a.op-chip')].map(a => a.textContent.trim()));
});
ck('⑤b 同じ動画の同じループは、2つ目のパートには出さない（別の動画の同じ時刻は別）', JSON.stringify(jd) === JSON.stringify([['1 1:00–1:40 あ ／ い'], ['2 1:00–1:40 え']]), jd);

// ⑤c 札は、その場面を説明している段落のすぐ後ろ（v53.322・オーナー「説明のあとに対応する動画のリンク、にするべきだろ」「今後はそうやって出力されるようにしろ」）
const pc5 = await pg.evaluate(() => {
  const blk = { type: 'opus', fid: 'X', theme: 't', tracks: [{ n: 1, vid: 'v1', title: 'A' }, { n: 2, vid: 'v2', title: 'B' }, { n: 3, vid: 'v3', title: 'C' }], note: { title: 'T', sections: [
    { name: '新しい形', body: '一つ目の段落。\n二つ目の段落。', table: { cols: ['a', 'b'], rows: [['1', '2']] }, clips: [['1', '0:10', '0:30', '後ろの札', '2'], ['2', '0:10', '0:30', '前の札', '1']] },
    { name: '前の形', body: '動画1では、襟を掴んでスクートする。\n動画2では、足を外側に出してシットアップガードへ移る。\nまとめの段落。', clips: [['2', '1:00', '1:30', 'シットアップガードへ'], ['1', '2:00', '2:20', '襟でスクート'], ['3', '0:05', '0:15', 'まったく関係ない']] }] } };
  const d = document.createElement('div'); d.innerHTML = window._opusThemeHtml(blk);
  return [...d.querySelectorAll('.op-sec')].map(s => [...s.children].map(c => c.classList.contains('op-p') ? 'P' : c.classList.contains('op-chips') ? '[' + [...c.querySelectorAll('a.op-chip span')].map(x => x.textContent).join('|') + ']' : c.classList.contains('op-tblw') ? 'T' : '').filter(Boolean).join(' '));
});
ck('⑤c 札は段落のすぐ後ろ: 5つ目の欄の段落の番号どおり／前の形は「動画N」と書いた段落・言葉の重なり／どこにも当たらない札はパートの最後（表の後ろ）',
  JSON.stringify(pc5) === JSON.stringify(['P [前の札] P [後ろの札] T', 'P [襟でスクート] P [シットアップガードへ] P [まったく関係ない]']), pc5);

// ⑥ 見せ方は設定で A〜C（v53.313・オーナー決定「A〜C を設定で選べるようにする」「C は見切れないように」）
const place = async (mode, vw, vh, zoom) => {
  await pg.setViewportSize({ width: vw, height: vh });
  return pg.evaluate(async ([mode, zoom]) => {
    document.body.style.zoom = zoom || '';
    window.wkDrillDockClose?.(); window.wkNoteViewSet(mode); window.switchTab?.('notes'); if (!document.querySelector('#notesContent .op-theme')) window._notesOpenNote(window._notesGetRoot()[1].id);
    await new Promise(r => setTimeout(r, 200));
    window.__open = [];
    const note = document.querySelector('.op-note.op-theme');
    const c2 = note && [...note.querySelectorAll('a.op-chip')].find(a => /2本目の札/.test(a.textContent)); c2 && c2.click();
    await new Promise(r => setTimeout(r, 600));
    const el = document.getElementById('drl-dock'), st = window.wkDrillDockState?.();
    const dbg = { tab: document.getElementById('notesTab')?.className, th: !!document.querySelector('#notesContent .op-theme'), conn: !!(el && el.isConnected), vp: window.openVPanelId };
    const k = window.wkZoomK?.() || 1, r = el && el.getBoundingClientRect();
    const res = { st, open: window.__open, cls: el ? el.className : '', inNote: !!(el && el.closest('.op-note')), afterChips: !!(el && el.previousElementSibling && el.previousElementSibling.contains(c2)),
      r: r && { l: r.left, t: r.top, rr: r.right, b: r.bottom }, vw: innerWidth, vh: innerHeight, pad: document.getElementById('notesContent').className, dbg };
    c2 && c2.click(); await new Promise(r => setTimeout(r, 100));   // もう一度押すと閉じる
    res.closed = !window.wkDrillDockState?.(); res.home = el && el.parentNode === document.body;
    document.body.style.zoom = '';
    return res;
  }, [mode, zoom]);
};
const pA = await place('side', 1300, 900);
ck('⑥ A 右に再生の段: 右に出てノートの右を空ける・区間 1:10 から・くり返し・もう一度押すと閉じる',
  pA.st && pA.st.vid === B && pA.st.a === 70 && pA.st.loop && /side/.test(pA.cls) && !/inl|flt/.test(pA.cls) && /drl-docked-side/.test(pA.pad) && pA.open.length === 0 && pA.closed, pA);
const pB = await place('inline', 1300, 900);
ck('⑥ B 札の下に開く: 押した札の並びのすぐ後ろ（ノートの中）・閉じるとノートから出る',
  pB.st && pB.st.vid === B && pB.st.loop && /inl/.test(pB.cls) && pB.inNote && pB.afterChips && pB.closed && pB.home, pB);
const shots = [];
for (const [w, h, z] of [[1300, 900], [390, 700], [360, 560], [800, 340], [390, 700, '1.3']]) {
  const pc = await place('float', w, h, z);
  const k = Number(z) || 1, R = pc.r && { l: pc.r.l * (z ? 1 : 1), t: pc.r.t, rr: pc.r.rr, b: pc.r.b };
  // 画面の中（zoom のときは getBoundingClientRect も拡大後の値なので innerWidth/innerHeight と比べる）
  shots.push({ w, h, z, ok: pc.st && /flt/.test(pc.cls) && !pc.inNote && R && R.l >= 0 && R.t >= 0 && R.rr <= pc.vw + 0.5 && R.b <= pc.vh + 0.5, r: R, vw: pc.vw, vh: pc.vh, pad: pc.pad });
}
ck('⑥ C 右下に小さく: どの画面の大きさ・表示の大きさでも画面の中に収まる（見切れない）・ノートの幅を空けない',
  shots.every(x => x.ok && !/drl-docked/.test(x.pad)), shots);
await pg.setViewportSize({ width: 1300, height: 900 });
const pX = await pg.evaluate(async () => {
  window.wkNoteViewSet('side'); window.__open = [];
  const v = window.videos.find(x => x.id === 'BBBBBBBBBBB'), keep = { pt: v.pt, ytId: v.ytId }; v.pt = 'vimeo'; v.ytId = ''; window._wkVYtId && (v.id);
  const note = document.querySelector('.op-note.op-theme');
  const c2 = note && [...note.querySelectorAll('a.op-chip')].find(a => /2本目の札/.test(a.textContent));
  const orig = window._wkVYtId; window._wkVYtId = () => ''; c2 && c2.click(); window._wkVYtId = orig; Object.assign(v, keep);
  await new Promise(r => setTimeout(r, 100));
  const box = document.getElementById('note-view-settings');
  return { open: window.__open, dock: window.wkDrillDockState?.(), set: box ? [...box.querySelectorAll('button')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')) : null, ls: localStorage.getItem('wk_noteVideoView') };
});
ck('⑥ ここで再生できない動画は今までどおり動画パネル（その区間の頭）', pX.open.length === 1 && pX.open[0][1] === 70 && !pX.dock, pX);
ck('⑥ 設定の画面に3つの選び方・今のものに印・この端末だけ（localStorage）', pX.set && pX.set.length === 3 && pX.set.filter(t => t.endsWith('*')).length === 1 && pX.set.some(t => /^右に再生の段.*\*$/.test(t)) && pX.ls === 'side', pX);
const pH = await pg.evaluate(async () => {
  window.wkNoteViewSet('side'); await new Promise(r => setTimeout(r, 50));
  const note = document.querySelector('.op-note.op-theme');
  const inNote = !!(note && note.querySelector('.op-nv,[data-nv-k]'));
  const btn = document.getElementById('nVideoViewBtn'), bar = btn && btn.closest('.notes-topbar');
  const shown = !!(btn && btn.offsetParent), lbl0 = document.getElementById('nVideoViewLbl')?.textContent;
  btn && btn.click(); await new Promise(r => setTimeout(r, 50));
  const pop = document.getElementById('note-view-pop');
  const items = pop ? [...pop.querySelectorAll('[data-nv-k]')].map(b => b.dataset.nvK + (b.classList.contains('on') ? '*' : '')) : null;
  const pr = pop && pop.getBoundingClientRect(), inView = !!pr && pr.left >= 0 && pr.right <= innerWidth && pr.top >= 0 && pr.bottom <= innerHeight;
  pop && pop.querySelector('[data-nv-k="float"]').click(); await new Promise(r => setTimeout(r, 50));
  const closed = !document.getElementById('note-view-pop'), lbl1 = document.getElementById('nVideoViewLbl')?.textContent;
  const setOn = [...document.querySelectorAll('#note-view-settings button.on')].map(b => b.textContent);
  const c2 = note && [...note.querySelectorAll('a.op-chip')].find(a => /2本目の札/.test(a.textContent)); c2 && c2.click();
  await new Promise(r => setTimeout(r, 300));
  const cls = document.getElementById('drl-dock')?.className || '';
  window.wkDrillDockClose?.(); window.wkNoteViewSet('side');
  // テーマの解説ノートでないノートでは出さない
  const other = window._notesCreateNote?.({ name: 'ふつうのノート', blocks: [] }); other && window._notesOpenNote?.(other); await new Promise(r => setTimeout(r, 100));
  const hidOther = btn && btn.style.display === 'none';
  return { inNote, topbar: !!bar, shown, lbl0, items, inView, closed, lbl1, setOn, ls: localStorage.getItem('wk_noteVideoView'), cls, hidOther };
});
ck('⑥ 見せ方の切り替えは Notes の上の帯（ヘッダー）にある・ノートの中には無い（v53.317）', pH.topbar && pH.shown && !pH.inNote && pH.lbl0 === '動画', pH);
ck('⑥ 上の帯のボタンで3つの選び方・今のものに印・画面の中・押すと設定の画面と同じ値が変わり、次の札はその見せ方で開く',
  pH.items && pH.items.join() === 'side*,inline,float' && pH.inView && pH.closed && pH.lbl1 === '動画' && pH.setOn.length === 1 && /^右下に小さく/.test(pH.setOn[0]) && /flt/.test(pH.cls), pH);
ck('⑥ テーマの解説ノートでないノートでは上の帯に出さない', pH.hidOther, pH);
await pg.setViewportSize({ width: 390, height: 760 });
const pM = await pg.evaluate(async () => {
  window.switchTab?.('notes'); window._notesOpenNote(window._notesGetRoot()[1].id); await new Promise(r => setTimeout(r, 300));
  const btn = document.getElementById('nVideoViewBtn'), q = btn && btn.getBoundingClientRect();
  btn && btn.click(); await new Promise(r => setTimeout(r, 50));
  const pr = document.getElementById('note-view-pop')?.getBoundingClientRect(); document.getElementById('note-view-pop')?.remove();
  const fs = [...document.querySelectorAll('.notes-topbar button')].filter(x => x.offsetParent).map(x => Math.round(x.getBoundingClientRect().right));
  window.__hdr = [...document.querySelectorAll('.notes-topbar button, .notes-topbar .n-topbar-fmt-sep')].filter(x => x.offsetParent).map(x => (x.id||x.className.split(' ')[0]||x.textContent.trim().slice(0,6)) + ':' + Math.round(x.getBoundingClientRect().left) + '-' + Math.round(x.getBoundingClientRect().right));
  return { hdr: window.__hdr, maxR: Math.max(...fs), vis: !!(btn && btn.offsetParent), btn: q && [Math.round(q.left), Math.round(q.right)], w: innerWidth, pop: pr && [Math.round(pr.left), Math.round(pr.right), Math.round(pr.bottom)], h: innerHeight };
});
if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/nv390.png', clip: { x: 0, y: 0, width: 390, height: 420 } });
await pg.setViewportSize({ width: 1300, height: 900 });
ck('⑥ スマホ 390px でも上の帯のボタンとメニューが画面の中', pM.vis && pM.btn && pM.btn[0] >= 0 && pM.btn[1] <= pM.w && pM.pop && pM.pop[0] >= 0 && pM.pop[1] <= pM.w && pM.pop[2] <= pM.h && pM.maxR <= pM.w, pM);
ck('⑥ 動画のデータを変えない', await pg.evaluate(s => JSON.stringify(window.videos) === s, snapV));

// ⑦ 字幕が多いとき（v53.320・場面の形は v53.346）。41本・約81,000文字を1回で頼むと、1文字も書かずに終わる。どの1回も 15,000文字まで。
//    ① 組ごとに場面を書く（途中で切れたら続きから・1文字も書かなければ半分に分ける）② 題だけでまとまり（多ければ組ごと → もう一度）③ 同じ話のまとめ
{
  const line = (i, k) => `[${Math.floor(i / 60)}:${String(i % 60).padStart(2, '0')}] 動画${k}の${i}秒目の話。ラッソーの足を相手の脇に深く入れて、引き手で袖を持つ。`;
  const big = k => Array.from({ length: 140 }, (_, i) => line(i * 3, k)).join('\n');   // 1本 約7,000文字・0:00〜6:57
  const items = [1, 2, 3, 4, 5].map(k => ({ vid: 'V' + k, title: 'トラック' + k, dur: 600, transcript: big(k), bookmarks: [], dividers: [], roles: { src: 'none' } }));
  const reqAt = new Date().toISOString();
  const mkPack = tpl => JSON.stringify(Object.assign({ kind: 'waza-ainote-theme-request', v: 2, at: reqAt, items }, tpl));
  const pack2 = mkPack({ pick: PICKF, outline: OUTLINEF, write: WRITEF });
  const init = ({ packText, heads, saved, prompts }) => {
    window.__calls = []; window.__made = []; window.__empty = new Set(['3']); window.__cut = new Set(['1']); window.__failJob = '';
    const b64 = t => { const u = new TextEncoder().encode(t); let s = ''; u.forEach(c => s += String.fromCharCode(c)); return btoa(s); };
    const res = t => ({ content: [{ type: 'resource', resource: { uri: 'x', mimeType: 'text/plain', blob: b64(t) } }] });
    const mcp = { callTool: async (srv, tool, args) => {
      if (tool === 'search_files' && /folder/.test(args.query)) return { payload: { files: [{ id: 'D1' }] } };
      if (tool === 'search_files' && /途中/.test(args.query)) return { payload: { files: saved.map((t, i) => ({ id: 'S' + i })).reverse() } };
      if (tool === 'search_files' && /頼み方/.test(args.query)) return { payload: { files: prompts ? [{ id: 'P1' }] : [] } };
      if (tool === 'search_files') return { payload: { files: [{ id: 'Q1', modifiedTime: JSON.parse(packText).at }] } };
      if (tool === 'download_file_content') return res(args.fileId === 'Q1' ? packText : args.fileId === 'P1' ? prompts : saved[+args.fileId.slice(1)]);
      if (tool === 'create_file') { window.__made.push(args); return { payload: { id: 'R' } }; }
      throw { code: 'x' };
    } };
    const err = () => { const e = new Error('Claude returned no text for this prompt'); e.code = 'empty_completion'; return e; };
    const tc = n => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`, sec = t => t.split(':').reduce((a, x) => a * 60 + +x, 0);
    const sample = async (input, opts) => {
      const kind = Object.keys(heads).find(k => input.startsWith(heads[k])) || 'one', ns = [...new Set([...input.matchAll(/^【動画(\d+)】/gm)].map(m => m[1]))];
      window.__calls.push({ kind, input, ns, model: opts.model, effort: opts.effort });
      if (kind === 'pick') {
        const blocks = input.slice(input.lastIndexOf('\n動画：\n')).split(/\n(?=【動画\d+】)/).slice(1).map(b => ({ n: b.match(/^【動画(\d+)】/)[1], ts: [...b.matchAll(/^\[(\d+:\d+)\]/gm)].map(m => sec(m[1])) })).filter(b => b.ts.length);
        const k5 = blocks.find(b => window.__empty.has(b.n)); if (k5 && blocks.length > 1) throw err();   // 3本目が入った組は、ほかの動画と一緒だと1文字も書けない
        const scenes = blocks.flatMap(b => { const out = []; for (let t = b.ts[0]; t <= b.ts[b.ts.length - 1]; t += 30) out.push({ v: b.n, a: tc(t), b: tc(Math.min(t + 30, b.ts[b.ts.length - 1] + 3)), tech: 'ラッソーガード', name: `ラッソーガード：動画${b.n}の${t}秒からの手順をくわしく見る${'あ'.repeat(170)}`, body: `動画${b.n}の${t}秒からの解説 {"かっこ"}。`, table: { cols: [], rows: [] } }); return out; });
        const text = JSON.stringify({ scenes, unclear: [[blocks[0].n, '0:06', 'ラスト', 'ラッソー']] });
        if (blocks.some(b => window.__cut.has(b.n) && b.ts[0] === 0)) { const at = text.indexOf('"v":"1","a":"3:00"'); return { text: text.slice(0, at + 60), truncated: true, modelApplied: 'claude-opus-5-5' }; }   // 1本目の 3:00 の場面を書いている途中で切れる
        return { text, truncated: false, modelApplied: 'claude-opus-5-5' };
      }
      if (kind === 'outline') {
        const ids = [...input.matchAll(/^([SG]\d+) /gm)].map(m => m[1]), G = ids[0][0] === 'G';
        const odd = ids.filter((_, i) => i % 2), even = ids.filter((_, i) => !(i % 2)).slice(0, -1);   // 最後の1件はどのまとまりにも入れない
        return { text: JSON.stringify({ title: 'テーマの題', lead: '説明', who: '', sections: G ? [{ part: '共通', chapter: '全部', items: ids }] : [{ part: '', chapter: '奇数', items: odd }, { part: '', chapter: '偶数', items: even }] }), modelApplied: 'claude-opus-5-5' };
      }
      const name = (input.split('まとまりの名前：\n')[1] || '').split('\n')[0], ids = [...input.matchAll(/^(S\d+)【動画/gm)].map(m => m[1]);
      if (window.__failJob && input.includes(window.__failJob)) throw err();
      return { text: JSON.stringify({ merge: [{ ids: [ids[0], ids[1], 'S9999'], name: 'まとめた題', body: 'まとめた解説', table: {} }, { ids: [ids[1], ids[2]], name: 'x', body: '重なる組', table: {} }] }), modelApplied: 'claude-opus-5-5' };
    };
    window.claude = { use: n => Promise.resolve(n === 'mcp' ? mcp : n === 'sample' ? sample : null) };
  };
  const open = async (saved, packText, prompts) => {
    const pg3 = await ctx.newPage();
    pg3.on('pageerror', e => errs.push('page3: ' + String(e).split('\n')[0]));
    await pg3.addInitScript(init, { packText: packText || pack2, heads: HEADS, saved, prompts: prompts || '' });
    await pg3.goto(`http://localhost:${PORT}/docs/ainote-theme/index.html`, { waitUntil: 'domcontentloaded' });
    await pg3.waitForFunction(() => document.querySelectorAll('#pickSc tr[data-row]').length === 5, null, { timeout: 8000 }).catch(() => {});
    await pg3.fill('#theme', 'ラッソー'); await pg3.waitForTimeout(150);
    return pg3;
  };
  const runTo = async (pg3, sel) => { await pg3.click(sel); await pg3.waitForFunction(() => !document.querySelector('#busy .spin') && (window.__made.some(m => /場面_/.test(m.title)) || document.querySelector('#out .an-ng')), null, { timeout: 40000 }).catch(() => {}); await pg3.waitForTimeout(200); };
  const p3 = await open([]);
  const sumT = await p3.textContent('#sum');
  await p3.evaluate(() => { window.__failJob = 'S1【動画1】'; });   // ③ で1つだけ何度やってもまとめられない
  await runTo(p3, '#go');
  const c1 = await p3.evaluate(() => window.__calls), o1 = await p3.textContent('#out'), m1 = await p3.evaluate(() => window.__made);
  const picks = c1.filter(c => c.kind === 'pick'), outs = c1.filter(c => c.kind === 'outline'), wr = c1.filter(c => c.kind === 'write');
  ck('⑦ 画面に3つの段（場面 → まとまり → 同じ話をまとめる）が出る', /組に分け/.test(sumT) && /場面を選んで/.test(sumT) && /まとまり/.test(sumT) && /同じ話/.test(sumT), sumT);
  ck('⑦ どの1回も 15,000文字＋頼み方の文に収まる（Opus・high）・全部の動画がどこかの組に入る・知らない頼み方をしない',
    !c1.some(c => c.kind === 'one') && c1.every(c => c.model === 'claude-opus-5-5' && c.effort === 'high') && picks.every(c => c.input.length <= 15000 + PICKF.length + 20) && outs.every(c => c.input.length <= 15000 + OUTLINEF.length + 400) && wr.every(c => c.input.length <= 15000 + WRITEF.length + 100)
    && [1, 2, 3, 4, 5].every(k => picks.some(c => c.ns.includes(String(k)))), { n: c1.map(c => c.kind + ':' + c.input.length) });
  const cont = picks.find(c => /^【動画1】トラック1（続き）/m.test(c.input));
  ck('⑦ 返事が途中で切れたら、書き終えた場面の続きの行（3:00）から頼み直す・書き終えた動画の前半は渡さない', cont && /^\[3:00\] 動画1/m.test(cont.input) && !/^\[2:57\] 動画1/m.test(cont.input), picks.map(c => c.ns.join()));
  ck('⑦ 1文字も書かないで終わった組は、同じ量で頼み直さず、分けて頼む', picks.filter(c => c.ns.includes('3') && c.ns.length > 1).length === 1 && picks.some(c => c.ns.join() === '3'), picks.map(c => c.ns.join()));
  const S = [...new Set(outs.flatMap(c => [...c.input.matchAll(/^S\d+ 動画(\d+) \[(\d+:\d+)〜(\d+:\d+)\]/gm)].map(m => m.slice(1).join(' '))))];
  ck('⑦ 場面は動画の全部にわたって1回ずつ（切れた続き・分けた組でも、抜けも重なりも無い）', S.length === 70 && [1, 2, 3, 4, 5].every(k => Array.from({ length: 14 }, (_, i) => i * 30).every(t => S.some(x => x.startsWith(`${k} ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} `)))), { n: S.length });
  ck('⑦ まとまりを決めるときは題だけ（字幕・解説は渡さない）・15,000文字を超えたら組ごと → まとまりの名前をもう一度', outs.length >= 3 && outs.every(c => !/秒からの解説/.test(c.input)) && outs.some(c => /^G1 （\d+場面のまとまり）/m.test(c.input)), outs.length);
  ck('⑦ まとめられない所が残ったら止まる・送らない・エラーの種類・「続きから作る」', !m1.some(m => /場面_/.test(m.title)) && /同じ話をまとめられませんでした/.test(o1) && /empty_completion/.test(o1) && !!(await p3.$('#retry')), o1.slice(0, 300));
  const prog = m1.filter(m => /途中_/.test(m.title));
  ck('⑦ 途中の結果をドライブのフォルダに書く（v:2＝場面の形）', prog.length >= 2 && prog.every(m => m.parentId === 'D1' && JSON.parse(m.textContent).v === 2) && JSON.parse(prog[prog.length - 1].textContent).outline, prog.length);
  await p3.evaluate(() => { window.__calls = []; window.__failJob = ''; });
  await runTo(p3, '#retry');
  const c2 = await p3.evaluate(() => window.__calls), m2 = await p3.evaluate(() => window.__made.filter(m => /場面_/.test(m.title)));
  ck('⑦ 「続きから作る」はまとめられなかった所だけ頼み直す', c2.length >= 1 && c2.every(c => c.kind === 'write' && /S1【動画1】/.test(c.input)) && m2.length === 1, c2.map(c => c.kind));
  const n2 = m2[0] ? JSON.parse(m2[0].textContent).item.note : { sections: [] };
  const all2 = n2.sections.flatMap(x => x.clips.map(c => c.join(' ')));
  const ord = n2.sections.filter(x => x.chapter === n2.sections[0].chapter).map(x => { const [k, a] = x.clips[0]; const [m, q] = a.split(':'); return +k * 1e6 + m * 60 + +q; });
  ck('⑦ できたノート: 同じループは2回出ない・全部の場面が残る・まとまりの中は動画の順・題に技の名前・同じ場面を2つのまとめに入れない',
    n2.form === 'scene' && all2.length === 70 && new Set(all2).size === 70 && ord.every((t, i) => !i || t > ord[i - 1]) && n2.sections.every(x => /^ラッソーガード：/.test(x.name)) && n2.sections.some(x => x.clips.length === 2 && x.body === 'まとめた解説') && !n2.sections.some(x => x.body === '重なる組'),
    { n: all2.length, u: new Set(all2).size, s: n2.sections.slice(0, 3).map(x => [x.chapter, x.name.slice(0, 30), x.clips]) });
  await p3.close();
  const p4 = await open(prog.map(m => m.textContent));
  const s4 = await p4.textContent('#srcMsg');
  await runTo(p4, '#go');
  const c4 = await p4.evaluate(() => window.__calls), m4 = await p4.evaluate(() => window.__made.filter(m => /場面_/.test(m.title)).length);
  ck('⑦ ページを開き直しても、途中の結果から続ける（場面・まとまりを頼み直さない）', /途中まで作った結果/.test(s4) && !c4.some(c => c.kind !== 'write') && m4 === 1, { s4, k: c4.map(c => c.kind) });
  await p4.close();
  // 前の形の頼み方の文しか無い依頼: そのままでは作らない・ドライブの新しい頼み方の文があればそれで作れる
  const oldPack = mkPack({ v: 1, prompt: '前の文 {{theme}} {{videos}}', pick: '前の抜き出し "points" {{theme}} {{videos}}', outline: '前の骨組み {{videos}}', write: '前の本文 {{videos}}' });
  const p5 = await open([], oldPack); const g5 = await p5.evaluate(() => [document.getElementById('go').disabled, document.getElementById('sum').textContent]); await p5.close();
  const p6 = await open([], oldPack, JSON.stringify({ kind: 'waza-ainote-theme-prompts', pick: PICKF, outline: OUTLINEF, write: WRITEF })); await p6.waitForTimeout(300); const g6 = await p6.evaluate(() => document.getElementById('go').disabled); await p6.close();
  ck('⑦ 前の形の頼み方の文では作らない（理由を出す）・ドライブに新しい文があればそれで作れる', g5[0] === true && /頼み方の文が古い形/.test(g5[1]) && g6 === false, { g5, g6 });
}

// ⑧ 目次（v53.322〜・v53.327 から Notes の上の帯（ヘッダー）の「📑 目次」・オーナー「スクロールしたら目次なくなってんじゃん。ヘッダーにおけよ」）
for (const [w, h] of [[1300, 900], [390, 700]]) {
  await pg.setViewportSize({ width: w, height: h });
  const tc = await pg.evaluate(async () => {
    window.wkDrillDockClose?.();
    const root = window._notesGetRoot(), nt = root.find(x => (x.blocks || []).some(b => b.type === 'opus'));
    const blk = nt.blocks.find(b => b.type === 'opus'), keep = JSON.stringify(blk);
    const long = 'この段落は長い本文です。'.repeat(40);
    blk.note = Object.assign({}, blk.note, { sections: Array.from({ length: 8 }, (_, i) => ({ name: 'パート' + (i + 1), body: long + '\n' + long, clips: [] })) });
    window.switchTab?.('notes'); window._notesOpenNote(nt.id); await new Promise(r => setTimeout(r, 300));
    const sc = document.getElementById('notesContent'), btn = document.getElementById('nTocBtn');
    const inNote = !!sc.querySelector('.op-toc'), shown = btn && btn.offsetParent !== null;
    const br = btn.getBoundingClientRect(), fitBtn = br.right <= innerWidth + 0.5 && br.left >= -0.5;
    const s1 = sc.querySelector('.op-theme > .op-sec').getBoundingClientRect().top;
    btn.click(); await new Promise(r => setTimeout(r, 50));
    const pop = document.getElementById('note-toc-pop'), items = pop ? [...pop.querySelectorAll('[data-toc]')].map(x => x.textContent) : [];
    const s1b = sc.querySelector('.op-theme > .op-sec').getBoundingClientRect().top, pr = pop.getBoundingClientRect(), fitPop = pr.right <= innerWidth + 0.5 && pr.left >= -0.5 && pr.bottom <= innerHeight + 0.5;
    pop.querySelector('[data-toc="5"]').click(); await new Promise(r => setTimeout(r, 1500));
    const closed = !document.getElementById('note-toc-pop');
    const top0 = sc.getBoundingClientRect().top, sr = sc.querySelectorAll('.op-theme > .op-sec')[5].getBoundingClientRect();
    const landed = sr.top >= top0 - 2 && sr.top <= top0 + 40;
    const br2 = btn.getBoundingClientRect(), stillVis = br2.top >= 0 && br2.bottom <= innerHeight && br2.width > 0 && document.elementFromPoint((br2.left + br2.right) / 2, (br2.top + br2.bottom) / 2)?.closest('#nTocBtn') === btn; window.__br2 = [br2.top, br2.bottom, top0];
    btn.click(); await new Promise(r => setTimeout(r, 50));
    const cur = document.querySelector('#note-toc-pop [data-toc].on')?.textContent;
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await new Promise(r => setTimeout(r, 50));
    const closed2 = !document.getElementById('note-toc-pop');
    const after = JSON.stringify(blk) !== keep ? 'note-changed-by-test-only' : '';
    Object.assign(blk, JSON.parse(keep)); window._notesOpenNote(nt.id);
    return { br2: window.__br2, inNote, shown, fitBtn, n: items.length, moved: Math.round(s1b - s1), fitPop, closed, landed, stillVis, cur, closed2, after };
  });
  ck(`⑧ 目次 ${w}px: ノートの中には無く、上の帯の「目次」から開く・パートが全部並ぶ・本文は動かない・画面の中に出る・選ぶとそのパートへ飛んで閉じる・スクロールしてもボタンは見える・今のパートに印・外を押すと閉じる`,
    !tc.inNote && tc.shown && tc.fitBtn && tc.n === 10 && tc.moved === 0 && tc.fitPop && tc.closed && tc.landed && tc.stillVis && tc.cur === 'パート6' && tc.closed2, tc);
}
await pg.setViewportSize({ width: 1300, height: 900 });
ck('エラーが出ない', !errs.length, errs);
await b.close(); srv.close();
console.log(fail ? `\n✗ ${fail}件` : '\n✓ すべて通りました');
process.exit(fail ? 1 : 0);
