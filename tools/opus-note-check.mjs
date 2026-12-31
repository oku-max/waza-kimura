// ═══ 解説ノート（Opus）の今の形（今の決定 2026-12-12）═══
// 使い方: node tools/opus-note-check.mjs
// 本物の index.html（WAZA）と本物の docs/ainote-opus/index.html（ページ）で、Claude と Google ドライブを偽物にして踏む:
//   ① WAZA が依頼のファイルに prompts/ainote-opus.txt の中身をそのまま入れる・字幕は1行ずつの全文（切らない）
//   ② ページが Opus に渡した文が、prompts/ainote-opus.txt と1文字も違わない（{{roles}}・{{bookmarks}}・{{transcript}} の差し込みを除く）
//      ・呼び出しは1回・モデル claude-opus-5-5・考える量 high・講師の上下が取れなければ「不明」・映像からなら「相手」
//   ③ 返事の JSON のかっこが崩れていても対応を直して読む・読めなければ WAZA に送らない
//   ④ WAZA のメモ: 今のメモの文字列はそのまま、最後にブロック（div.op-note）1つを足す・描き方の順・時刻の札（動画の長さの外・終わりが前は出さない）
//   ⑤ 書いた直後は「元に戻す」で入れる前のメモに戻る（その後にメモが変わっていたら戻さない）
//   ⑥ 作り直し: 前に AI が足したブロック（入れたときのまま）だけを入れ替える・手で書いた行は触らない・手で直したブロックは残して最後に足す
//   ⑦ 札を押すとその区間をくり返す・もう一度押しても切れない（v53.357）
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 150秒で打ち切り'); process.exit(3); }, 150000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8311;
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
  const doc=(id)=>({ get:()=>p(String(id||'').startsWith('ytsub_') ? {exists:true,data:()=>({tracks:{ja:{srt:SRT}}})} : {exists:false,data:()=>({})}), set:()=>p(), update:()=>p(), delete:()=>p(), collection, onSnapshot:()=>noop });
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

// ── WAZA: 依頼を作る ──
const pg = await ctx.newPage();
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.dismiss().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.waitForFunction(() => window.videos && window.vpOpusNoteSend && window.openVPanel, null, { timeout: 15000 });
const ID = 'AAAAAAAAAAA';
const ORIG = '<div>自分のメモ <a class="ts-link" contenteditable="false" data-sec="5">▶ 0:05</a></div><div>2行目</div>';
await pg.evaluate(({ id, orig }) => {
  window.videos.length = 0;
  window.videos.push({ id, ytId: id, pt: 'youtube', title: '2.ラッソーXガードからのリアスイープ', duration: 232, tb: [], cat: [], pos: [], tags: [], memo: orig, bookmarks: [] });
  window.__me = { uid: 'u1', email: 'okujournal@gmail.com', getIdToken: async () => 'tok' };
  window._firebaseCurrentUser = () => window.__me;
  window.debounceSave = () => {};
  window.wkSaveNow = async () => true;
}, { id: ID, orig: ORIG });
await pg.evaluate(id => window.openVPanel(id), ID);
await pg.waitForSelector('#vp-memo-' + ID, { timeout: 8000 });
const req = await pg.evaluate(async id => {
  let clip = '';
  const ow = window.open; window.open = () => ({ close() {}, location: {} });
  const cw = navigator.clipboard.writeText; navigator.clipboard.writeText = async t => { clip = t; };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => null;
  let r; try { r = await window.vpOpusNoteSend(id); } finally { window.open = ow; navigator.clipboard.writeText = cw; window.getDriveTokenIfAvailable = tk; }
  return { ok: r && r.ok, clip };
}, ID);
const pack = JSON.parse(req.clip || '{}');
ck('① WAZA は依頼のファイルに prompts/ainote-opus.txt の中身をそのまま入れる', req.ok && pack.prompt === FILE, { ok: req.ok, len: (pack.prompt || '').length, file: FILE.length });
ck('① 字幕は1行ごとの時刻つきで全文（まとめない・切らない）', pack.transcript === '[0:01] こんにちは\n[0:05] ラストを深く入れて\n[1:10] {{roles}} は字幕の中の文字' && pack.clipped === false, pack.transcript);

// ── ページ: Opus に頼む ──
const NOTE = {
  title: '耐えられたら後ろへ返す', lead: '耐えられたときの次の一手です。\n**抜かずに**返します。{{寄せると届きます。}}',
  who: '講師が下、受けの人が上（立っている）',
  runs: [['0:01', '1:21', '1回目：全体の流れ'], ['1:24', '3:10', '2回目：細かいポイント'], ['3:50', '4:30', '動画の外'], ['2:00', '1:00', '終わりが前']],
  sections: [
    { name: '肩を寄せて右手で捕まえる', shot: '0:52', body: '肩を寄せます。右手を足の下から通します。\n持てないときは腿を巻きます。',
      table: { cols: ['受けの人の手', '講師の右手'], rows: [['膝の上', '袖口'], ['襟', '肘あたりの道着'], ['無い', '腿を巻く']] },
      clips: [['1:37', '1:41', '肩を寄せる'], ['0:26', '0:54', '足の下から袖口'], ['1:41', '1:53', '持てない場合']] },
    { name: '右足で押して後ろへ返す', shot: '2:37', body: '右足で押すだけで返せます。', clips: [['1:04', '1:14', '1回目の返し'], ['2:31', '2:40', '右足で押す']] },
  ],
  pitfalls: [['左足を全部抜く', '2:09', '2:21'], ['掴んだまま返す', '2:44', '9:99']],
  check: [['なぜ左足を抜かない？', '深く入っていて抜きにくいから'], ['袖口が持てないときは？', '肘か腿']],
  unclear: [['0:05', 'ラスト', 'ラッソー'], ['2:10', '十四歩左足', '重要なのは左足'], ['9:00', '長さの外', '時刻は出さない'], ['冒頭', '時刻でない', 'そのまま出す']],
};
const RESP_BROKEN = JSON.stringify(NOTE).replace(/\]\]\}$/, ']}');   // 最後の閉じかっこを1つ落とす（崩れた返事）
const runPage = async ({ packText, resp, seq, act, fail, failAt, btn, oldText, oldTimes }) => {
  const p2 = await ctx.newPage();
  p2.on('pageerror', e => errs.push('page: ' + String(e).split('\n')[0]));
  await p2.addInitScript(({ packText, resp, seq, fail, failAt, oldText, oldTimes }) => {
    window.__calls = []; window.__made = []; window.__tools = [];
    // download_file_content は base64 の中身を返す（resource の blob）。oldText があれば最初の oldTimes 回はそれ（古い中身）を返す
    const b64 = t => { const u = new TextEncoder().encode(t); let s = ''; u.forEach(c => s += String.fromCharCode(c)); return btoa(s); };
    let dl = 0;
    const mcp = { callTool: async (srv, tool, args) => {
      window.__tools.push(tool);
      if (tool === 'search_files') return { payload: { files: [{ id: 'Q1', modifiedTime: (() => { try { return JSON.parse(packText).at || '2026-12-13T02:34:54Z'; } catch (_) { return '2026-12-13T02:34:54Z'; } })() }] } };
      if (tool === 'download_file_content') { const t = oldText && dl++ < (oldTimes || 1) ? oldText : packText; return { content: [{ type: 'resource', resource: { uri: 'googledrive://file/Q1', mimeType: 'text/plain', blob: b64(t) } }], cache: { storedAt: '2026-12-13T02:35:00Z' } }; }
      if (tool === 'create_file') { window.__made.push(args); return { payload: { id: 'R' + window.__made.length } }; }
      throw { code: 'x' };
    } };
    const sample = async (input, opts) => { window.__calls.push({ input, opts: { model: opts.model, effort: opts.effort, modelTier: opts.modelTier, cache: opts.cache } });
      if (seq) { const x = seq[Math.min(window.__calls.length, seq.length) - 1]; opts.onText && opts.onText({ text: x.text, delta: x.text }); return { text: x.text, truncated: !!x.cut, modelApplied: 'claude-opus-5-5', modelTierApplied: 'complex' }; }
      opts.onText && opts.onText({ text: resp, delta: resp });
      if (failAt && window.__calls.length === failAt) throw { code: 'upstream_error', message: 'the connection was lost — try again', text: '' };
      if (fail) { await new Promise(r => setTimeout(r, 1100)); throw { code: fail, message: 'the connection was lost — try again', text: resp }; }
      return { text: resp, truncated: false, modelApplied: 'claude-opus-5-5', modelTierApplied: 'complex' }; };
    window.claude = { use: n => Promise.resolve(n === 'mcp' ? mcp : n === 'sample' ? sample : null) };
  }, { packText, resp, seq: seq || null, fail, failAt: failAt || 0, oldText: oldText || '', oldTimes: oldTimes || 1 });
  await p2.goto(`http://localhost:${PORT}/docs/ainote-opus/index.html`, { waitUntil: 'domcontentloaded' });
  await p2.waitForFunction(() => document.getElementById('pickSc').textContent.length > 0, null, { timeout: 8000 }).catch(() => {});
  if (act) { await act(p2); await p2.waitForTimeout(100); }
  await p2.waitForSelector('#go:not([disabled])', { timeout: 3000 }).catch(() => {});
  const B = btn || 'go';
  const goOk = await p2.evaluate(B => !document.getElementById(B).disabled, B);
  if (goOk) { await p2.click('#' + B); await p2.waitForFunction(() => !document.getElementById('busy').querySelector('.spin'), null, { timeout: 8000 }).catch(() => {}); await p2.waitForTimeout(300); }
  const out = await p2.evaluate(() => ({ tools: window.__tools, srcMsg: document.getElementById('srcMsg').textContent, srcInfo: document.getElementById('srcInfo').textContent, vid: document.getElementById('vid').textContent, calls: window.__calls, made: window.__made, out: document.getElementById('out').textContent, mlog: document.getElementById('mlog').textContent, html2: document.getElementById('out').innerHTML, pick: document.getElementById('pickSc').textContent, html: document.documentElement.outerHTML.length }));
  await p2.close(); return { goOk, ...out };
};
// 依頼ファイルの読み方（2026-12-13・ページが古い中身を読んでいた件）: callTool で search_files → download_file_content（read_file_content は使わない）・時刻を画面に出す
const rd = await runPage({ packText: req.clip, resp: RESP_BROKEN, act: async () => {} });
ck('⓪ 依頼ファイルは search_files → download_file_content で読む（read_file_content は呼ばない）・ドライブの更新・中身の送信・結果の保存の時刻を出す',
  rd.tools[0] === 'search_files' && rd.tools[1] === 'download_file_content' && !rd.tools.includes('read_file_content')
  && /ドライブでの更新/.test(rd.srcInfo) && /中身の送信/.test(rd.srcInfo) && /結果の保存/.test(rd.srcInfo) && /WAZA から読み込みました/.test(rd.srcMsg), { tools: rd.tools.slice(0, 3), srcInfo: rd.srcInfo, srcMsg: rd.srcMsg });
// 中身の送信時刻がドライブの更新より10秒以上古いと「古い中身」と出して、もう一度読み直す
const oldPack = JSON.stringify(Object.assign({}, pack, { title: '前の動画', at: '2026-12-12T13:34:37Z' }));
const st = await runPage({ packText: req.clip, resp: RESP_BROKEN, oldText: oldPack, oldTimes: 1 });
ck('⓪ 古い中身を読んだら、もう一度 callTool で読み直して新しい中身を使う（読んだ回数 2）',
  st.tools.filter(t => t === 'download_file_content').length >= 2 && st.tools.filter(t => t === 'search_files').length >= 2 && !/前の動画/.test(st.vid) && /読んだ回数 2/.test(st.srcInfo), { tools: st.tools.slice(0, 5), vid: st.vid.slice(0, 40), srcInfo: st.srcInfo });
const st2 = await runPage({ packText: req.clip, resp: RESP_BROKEN, oldText: oldPack, oldTimes: 9 });
ck('⓪ 読み直しても古い中身なら、画面にそう出す（黙って古いまま使わない）',
  /読み直しても古い中身/.test(st2.srcMsg) && /読んだ回数 2/.test(st2.srcInfo), { srcMsg: st2.srcMsg, srcInfo: st2.srcInfo });
// 差し込みを外すと、ファイルと1文字も違わないか（差し込んだ中身そのものは比べない）
// v53.337 から {{bookmarks}}（範囲のブックマーク「m:ss 名前」・無ければ「なし」）も差し込む
const [P0, rest] = FILE.split('{{roles}}'); const [P1, rest2] = rest.split('{{bookmarks}}'); const [P1b, P2] = rest2.split('{{transcript}}');
const sameAsFile = (sent, roles, tr, bms = 'なし') => sent === P0 + roles + P1 + bms + P1b + tr + P2;
const a = await runPage({ packText: req.clip, resp: RESP_BROKEN });
const sent = a.calls[0] && a.calls[0].input;
ck('② ページが Opus に渡した文は prompts/ainote-opus.txt と1文字も違わない（差し込み以外）・講師の上下が取れなければ「不明」・字幕は WAZA が送った全文',
  a.goOk && !!sent && sameAsFile(sent, '不明', pack.transcript), { goOk: a.goOk, head: sent && sent.slice(0, 80), roles: sent && sent.slice(P0.length, P0.length + 10) });
ck('② 呼び出しは1回・モデル claude-opus-5-5・考える量 high・答えを使い回さない', a.calls.length === 1 && a.calls[0].opts.model === 'claude-opus-5-5' && a.calls[0].opts.effort === 'high' && a.calls[0].opts.cache === false, a.calls.map(c => c.opts));
// 映像から講師の上下が取れたとき（Drive の動画）
const packV = Object.assign({}, pack, { roles: { src: 'video', instructor: '白い道着', partner: '青い道着', segments: [{ t: '0:00', e: '1:30', position: 'bottom', see: '仰向け' }, { t: '1:30', e: '1:50', position: 'top', see: '' }] } });
const av = await runPage({ packText: JSON.stringify(packV), resp: JSON.stringify(NOTE) });
const ROLESV = '講師: 白い道着\n相手: 青い道着\n0:00〜1:30 講師＝下（ボトム）（仰向け）\n1:30〜1:50 講師＝上（トップ）';
ck('② 映像から取った講師の上下を渡す（相手は「相手」）・文はファイルと1文字も違わない', av.calls.length === 1 && sameAsFile(av.calls[0].input, ROLESV, pack.transcript), av.calls[0] && av.calls[0].input.slice(P0.length, P0.length + ROLESV.length + 5));
// ③ かっこの崩れ
const made = a.made[0]; let res = null; try { res = JSON.parse(made.textContent); } catch (_) {}
ck('③ 返事の JSON の閉じかっこが欠けていても、かっこの対応を直して読み、結果を1つだけドライブに書く', a.made.length === 1 && res && res.kind === 'waza-ainote-result' && res.v === 2 && res.items[0].note.sections.length === 2 && res.items[0].fmt === 2 && res.items[0].model === 'claude-opus-5-5', a.made.map(m => m.title));
const bad = await runPage({ packText: req.clip, resp: 'すみません、作れませんでした。' });
ck('③ 読めない返事は保存しない（ドライブに書かない）・画面に「読めませんでした」', bad.calls.length === 1 && bad.made.length === 0 && /読めませんでした/.test(bad.out), { made: bad.made.length, out: bad.out.slice(0, 120) });
// ⑪ 範囲の窓（前と同じ: 仕切り／ブックマーク／時刻を指定／動画全体）。範囲ごとに1回・文はファイルと1文字も違わない（範囲の字幕・範囲に重なる講師の上下だけ差し込む）
const packR = Object.assign({}, packV, { bookmarks: [{ t: 0, label: '始まり', note: '', star: 0 }, { t: 5, label: '深く入れる', note: '', star: 0 }, { t: 70, label: '最後', note: '', star: 0 }], dividers: [{ t: 70, label: '後半の技' }, { t: 40, label: '範囲の外' }], dur: 232 });
const ar = await runPage({ packText: JSON.stringify(packR), resp: JSON.stringify(NOTE), act: async p => {
  await p.click('#pickSc [data-mode="bm"]'); await p.check('#pickSc input[data-k="0"]'); await p.check('#pickSc input[data-k="2"]'); } });
const trR = (a, b) => pack.transcript.split('\n').filter(l => { const m = l.match(/^\[(\d+):(\d+)\]/); const t = +m[1] * 60 + +m[2]; return t >= a && (b == null || t < b); }).join('\n');
const R1 = '講師: 白い道着\n相手: 青い道着\n0:00〜1:30 講師＝下（ボトム）（仰向け）';
const R2 = '講師: 白い道着\n相手: 青い道着\n0:00〜1:30 講師＝下（ボトム）（仰向け）\n1:30〜1:50 講師＝上（トップ）';
const mr = ar.made.map(m => { try { return JSON.parse(m.textContent).items[0]; } catch (_) { return null; } });
ck('⑪ 範囲の窓がある・選んだ範囲ごとに1回（ブックマーク1番目と3番目＝2つ）・文はファイルと1文字も違わない・範囲の字幕と範囲に重なる講師の上下・範囲のブックマークと仕切り（［仕切り］の印・時刻の順）だけ',
  ar.calls.length === 2 && sameAsFile(ar.calls[0].input, R1, trR(0, 5), '0:00 始まり') && sameAsFile(ar.calls[1].input, R2, trR(70, 232), '1:10 ［仕切り］後半の技\n1:10 最後'), { n: ar.calls.length, c0: ar.calls[0] && ar.calls[0].input.slice(P0.length, P0.length + 120) });
ck('⑪ 結果は範囲ごとに1つ（a・b・ラベルつき）でドライブに書く', mr.length === 2 && mr[0].a === 0 && mr[0].b === 5 && mr[0].label === '始まり' && mr[1].a === 70 && mr[1].b === 232, mr.map(x => x && [x.a, x.b, x.label]));
// ⑭ 失敗したら、経過秒数・届いていた文字数・書き始め・エラーの種類を画面に出す（表示だけ・ドライブには書かない・自動で頼み直さない）
const fl = await runPage({ packText: req.clip, resp: '{"title":"途中', fail: 'upstream_error' });
ck('⑭ 失敗したら「経過 N秒・届いていた文字 N文字・書き始め・渡した文・エラーの種類」を画面に出す・ドライブに書かない・頼み直さない',
  fl.calls.length === 1 && fl.made.length === 0 && /経過 \d+秒・届いていた文字 12文字・書き始め 0秒後・渡した文 \d+文字・エラーの種類 upstream_error（the connection was lost — try again）/.test(fl.out), fl.out.slice(60, 400));
ck('⑭ 計測の記録（表示だけ）: 動画の名前・範囲・長さ・書き始めるまで・全体・結果・料金の表に1行（失敗も）',
  /計測の記録/.test(fl.mlog) && /動画範囲/.test(fl.mlog) && /2\.ラッソーXガードからのリアスイープ動画全体0:00–最後/.test(fl.mlog) && /3\.9分/.test(fl.mlog) && /0秒/.test(fl.mlog) && /届いた文字 12文字・upstream_error/.test(fl.mlog) && /ページから分からない/.test(fl.mlog) && /開き方/.test(fl.mlog) && /ブラウザ（Chrome）/.test(fl.mlog) && /UA/.test(fl.mlog), fl.mlog);
ck('⑭ できたときも計測の記録に1行・解説の下に「書き始め N秒後・全体 N秒」', /できた・返事 \d+文字/.test(a.mlog) && /書き始め \d+秒後・全体 \d+秒/.test(a.out), a.mlog);
// 試し: 選んだものをつないだ範囲で1回 → 1つずつ。途中で切れても次へ・WAZA へは送らない・計測の表にまとめる
const tr = await runPage({ packText: JSON.stringify(packR), resp: RESP_BROKEN, btn: 'trial', failAt: 2, act: async p => {
  await p.click('#pickSc [data-mode="bm"]'); await p.check('#pickSc input[data-k="0"]'); await p.check('#pickSc input[data-k="1"]'); } });
const trRows = (tr.mlog.match(/(できた|切れた／失敗)/g) || []);
ck('試し: 1回押すと つないだ範囲1回 → 1つずつ2回（計3回）・文は「解説を作る」と同じ・2回目が切れても3回目へ進む・計測の表に3行・できた2つは WAZA へ送る',
  tr.goOk && tr.calls.length === 3 && tr.made.length === 2 && trRows.length === 3 && trRows[1] === '切れた／失敗' && /つないだ範囲：/.test(tr.mlog) && /1つずつ：/.test(tr.mlog)
  && tr.calls.every(c => c.opts.model === 'claude-opus-5-5' && c.opts.effort === 'high') && tr.calls[0].input.length > tr.calls[1].input.length && /WAZA へ送りました/.test(tr.html2),
  { n: tr.calls.length, made: tr.made.length, mlog: tr.mlog.slice(0, 400) });
ck("試し: 仕切り・ブックマークが1つだけなら押せない", (await runPage({ packText: JSON.stringify(packR), resp: '{}', btn: 'trial', act: async p => { await p.click('#pickSc [data-mode="bm"]'); await p.check('#pickSc input[data-k="0"]'); } })).goOk === false, null);
const noTpl = await runPage({ packText: JSON.stringify(Object.assign({}, pack, { prompt: undefined })), resp: '{}' });
ck('② 頼み方の文が入っていない依頼では作れない（自分の文で代わりに頼まない）', !noTpl.goOk && noTpl.calls.length === 0 && /頼み方の文がありません/.test(noTpl.pick), noTpl.pick);
const pageSrc = fs.readFileSync(path.join(ROOT, 'docs/ainote-opus/index.html'), 'utf8');
ck('② ページに頼み方の文を持たない（文は prompts/ainote-opus.txt だけ）', !pageSrc.includes('あなたは柔術の指導経験') && !pageSrc.includes('書く前に、字幕を最後まで読んで'), null);

// ── WAZA: 結果をメモに入れる ──
const imp = await pg.evaluate(async ({ id, orig, resText }) => {
  const v = window.videos.find(x => x.id === id);
  const files = []; const names = {};
  const of = window.fetch; window.fetch = async (u, o = {}) => { u = String(u);
    if (/drive\/v3\/files\?q=/.test(u)) return new Response(JSON.stringify({ files: files.map(f => ({ id: f.id, name: names[f.id] })) }), { status: 200 });
    let m = u.match(/files\/([^?/]+)\?alt=media/); if (m) { const f = files.find(x => x.id === m[1]); return new Response(f ? f.body : '', { status: f ? 200 : 404 }); }
    m = u.match(/files\/([^?/]+)\?fields/); if (m && o.method === 'PATCH') { names[m[1]] = JSON.parse(o.body).name; return new Response('{}', { status: 200 }); }
    return of(u, o); };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => 'tok';
  const add = (fid, body) => { files.push({ id: fid, body }); names[fid] = 'WAZA_解説ノート結果_' + id + '_' + fid + '.json'; };
  const el = () => document.getElementById('vp-memo-' + id);
  const out = {};
  try {
    v.memo = orig; el().innerHTML = orig;
    add('R1', resText);
    const r1 = await window.vpOpusNoteImport(id);
    const d = document.createElement('div'); d.innerHTML = v.memo; const blk = d.querySelectorAll(':scope > .op-note');
    const B = blk[0]; const T = s => [...B.querySelectorAll(s)].map(x => x.textContent);
    const kids = B ? [...B.children].map(c => c.className) : [];
    out.a = { r1, keepStr: v.memo.startsWith(orig), nBlk: blk.length, last: d.lastElementChild === B, kids,
      h1: T('.op-h1')[0], lead: B && B.querySelector('.op-lead').innerHTML, who: T('.op-who')[0],
      runs: [...B.children].find(c => c.classList.contains('op-chips'))?.querySelectorAll('a.op-chip').length,
      h2: T('.op-h2'), body: [...B.querySelectorAll('.op-sec')][0]?.querySelectorAll(':scope > .op-p').length,
      th: T('.op-sec table.op-tbl:not(.op-unk) th').join('|'), td: [...B.querySelectorAll('.op-sec')][0]?.querySelectorAll('table td').length,
      clips: [...B.querySelectorAll('.op-sec')].map(s => s.querySelectorAll(':scope > .op-chips a.op-chip').length),
      loop1: !!B.querySelector('a.ts-loop.op-chip[data-sec="97"][data-end="113"]'),
      ng: T('.op-ng .op-ngl'), ngChip: B.querySelectorAll('.op-ng a.op-chip').length,
      q: B.querySelectorAll('details.op-q').length, qA: T('details.op-q .op-p'),
      unk: B.querySelectorAll('.op-unk tbody tr').length, unkT: [...B.querySelectorAll('.op-unk tbody tr')].map(r => r.cells[0].textContent), ft: T('.op-ft')[0], vid: B && B.dataset.opusVid, fp: !!(B && B.dataset.opusFp),
      add: !!B.querySelector('.op-lead span.memo-add') && !/\{\{/.test(B.innerHTML), b: !!B.querySelector('.op-lead b'),
      shown: !!el().querySelector('.op-note'), renamed: names.R1, toast: document.getElementById('toast')?.textContent || '' };
    // ⑦ 札を押すとくり返す・もう一度押しても切れない（v53.357）
    { const K = window._vpDrillKit; K.loopStop?.(); const c = el().querySelector('a.ts-loop.op-chip[data-sec="97"]');
      c?.click(); const s1 = K.loopState(); c?.click(); const s2 = K.loopState(); out.click = { has: !!c, html: c && c.outerHTML, s1, s2, ok: !!c && s1.on && s1.a === 97 && s1.b === 113 && s2.on && s2.a === 97 && s2.b === 113 }; K.loopStop?.(); }
    // ⑤ 元に戻す
    const undoBtn = document.querySelector('#vp-ai-dock [data-go="opus"]'); out.undoLabel = undoBtn && undoBtn.textContent; undoBtn?.click();
    out.undo = { back: v.memo === orig, el: el().innerHTML === orig };
    // 戻した後に、同じファイルをもう一度入れない（名前が「取込済_」になっている）
    const r1b = await window.vpOpusNoteImport(id); out.again = { r1b, memo: v.memo === orig };
    // ⑥ 作り直し: 前のブロック（入れたときのまま）だけ入れ替える・あとで手で書いた行は触らない
    add('R2', resText); await window.vpOpusNoteImport(id);
    const after2 = '<div>ブロックの後に手で書いた行</div>';
    v.memo = v.memo + after2; el().innerHTML = v.memo;
    const pre = v.memo.slice(0, v.memo.indexOf('<div class="op-note"'));
    const n2 = JSON.parse(resText); n2.items[0].note.title = '作り直した題'; add('R3', JSON.stringify(n2));
    const r3 = await window.vpOpusNoteImport(id);
    const d3 = document.createElement('div'); d3.innerHTML = v.memo;
    out.redo = { r3, n: d3.querySelectorAll(':scope > .op-note').length, title: d3.querySelector('.op-note .op-h1')?.textContent, fid: d3.querySelector('.op-note')?.dataset.opus,
      pre: v.memo.startsWith(pre) && pre.startsWith(orig), tail: v.memo.endsWith(after2) };
    // 元に戻す（入れ替えの前に戻る）
    document.querySelector('#vp-ai-dock [data-go="opus"]')?.click();
    const d4 = document.createElement('div'); d4.innerHTML = v.memo;
    out.redoUndo = { title: d4.querySelector('.op-note .op-h1')?.textContent, tail: v.memo.endsWith(after2) };
    // 手で直したブロックは入れ替えず、新しいものを最後に足す
    const B4 = d4.querySelector('.op-note .op-p'); B4.textContent = B4.textContent + '（自分で足した）'; v.memo = d4.innerHTML; el().innerHTML = v.memo;
    const hand = v.memo;
    const n5 = JSON.parse(resText); n5.items[0].note.title = '三回目の題'; add('R5', JSON.stringify(n5));
    const r5 = await window.vpOpusNoteImport(id);
    const d5 = document.createElement('div'); d5.innerHTML = v.memo;
    out.hand = { r5, keep: v.memo.startsWith(hand), n: d5.querySelectorAll(':scope > .op-note').length, last: d5.lastElementChild?.querySelector('.op-h1')?.textContent, toast: (document.getElementById('vp-ai-dock')?.textContent || '') + (document.getElementById('toast')?.textContent || '') };
    // その後にメモが変わっていたら、元に戻すを押しても戻さない
    const btn = document.querySelector('#vp-ai-dock [data-go="opus"]'); v.memo = v.memo + '<div>さらに書いた</div>'; const now = v.memo; btn?.click();
    out.noUndo = v.memo === now;
  } finally { window.fetch = of; window.getDriveTokenIfAvailable = tk; }
  return out;
}, { id: ID, orig: ORIG, resText: made ? made.textContent : '{}' });
const A = imp.a || {};
ck('④ 今のメモの文字列はそのまま、最後にブロック1つを足す', A.keepStr && A.nBlk === 1 && A.last && A.shown, A);
ck('④ 描き方の順: 題 → lead（段落）→ 立ち位置 → 実演の回の札 → AI の補足の印の説明 → パート → 講師が挙げた失敗 → 理解チェック → 字幕で聞き取れていなかった所 → 最後に小さく',
  JSON.stringify(A.kids) === JSON.stringify(['op-h1', 'op-lead', 'op-who', 'op-chips', 'op-legend', 'op-sec', 'op-sec', 'op-sec op-ng', 'op-sec', 'op-sec', 'op-ft']), A.kids);
ck('④ 立ち位置は「この動画の立ち位置：」の1行・{{ }} は点線の印（かっこは出さない）・**…** は太字',
  A.who === 'この動画の立ち位置：講師が下、受けの人が上（立っている）' && A.add && A.b, { who: A.who, lead: A.lead });
ck('④ パート: 見出し・本文は段落のまま（箇条書きに割らない）・表は本物の表・場面の札は全部',
  A.h2 && A.h2[0] === '肩を寄せて右手で捕まえる' && A.body === 2 && A.th === '受けの人の手|講師の右手' && A.td === 6 && JSON.stringify(A.clips) === '[2,2,0,0,0]'  /* 1:37–1:41 と 1:41–1:53 は続いているので1つ（v53.321） */ && A.loop1, A);
ck('④ 動画の長さの外・終わりが始まりより前の区間は札を出さない（文は残す）・出さなかった数を最後に書く',
  A.runs === 2 && A.ng && A.ng.length === 2 && A.ngChip === 1 && /出さなかった時刻 4/.test(A.ft || ''), { runs: A.runs, ngChip: A.ngChip, ft: A.ft });
ck('④ 理解チェックは開くと答えが見える形・字幕で聞き取れていなかった所は表', A.q === 2 && A.qA && A.qA[0] === '深く入っていて抜きにくいから' && A.unk === 4 && JSON.stringify(A.unkT) === JSON.stringify(['0:05', '2:10', '', '冒頭']), A);
ck('④ 最後に小さく: モデル・作った日時・料金（と時間・文字数）・頼み方の文がファイルと一致', /モデル claude-opus-5-5/.test(A.ft || '') && /作成 .*日本時間/.test(A.ft || '') && /料金/.test(A.ft || '') && /かかった時間/.test(A.ft || '') && /頼み方の文 prompts\/ainote-opus\.txt と一致/.test(A.ft || ''), A.ft);
ck('④ 入れたファイルは名前の頭に「取込済_」', /^取込済_/.test(A.renamed || ''), A.renamed);
ck('⑦ 札を押すとその区間をくり返し、もう一度押しても切れない', imp.click && imp.click.ok, imp.click);
ck('⑤ 書いた直後は「元に戻す」で入れる前のメモに戻る（文字列も画面も）', imp.undoLabel === '元に戻す' && imp.undo.back && imp.undo.el, imp.undo);
ck('⑤ 戻した後に同じ結果をもう一度入れない', imp.again && imp.again.memo, imp.again);
ck('⑥ 作り直しは前に AI が足したブロックだけ入れ替える（前の行・後に手で書いた行はそのまま・ブロックは1つ）',
  imp.redo && imp.redo.n === 1 && imp.redo.title === '📘 作り直した題' && imp.redo.fid === 'R3' && imp.redo.pre && imp.redo.tail && imp.redo.r3.redone === 1, imp.redo);
ck('⑤ 入れ替えの直後の「元に戻す」で前のブロックに戻る', imp.redoUndo && imp.redoUndo.title === '📘 耐えられたら後ろへ返す' && imp.redoUndo.tail, imp.redoUndo);
ck('⑥ 手で直したブロックは入れ替えず残し、新しいものを最後に足す（そう知らせる）', imp.hand && imp.hand.keep && imp.hand.n === 2 && imp.hand.last === '📘 三回目の題' && /手で直してあった/.test(imp.hand.toast), imp.hand);
ck('⑤ その後にメモが変わっていたら、元に戻すを押しても戻さない', imp.noUndo === true, imp.noUndo);
// ⑧ 場面写真（Drive の動画・前の形と同じ選び方 pickShot）: パートの見出しのすぐ下・元に戻すは写真だけの違いでは止まらない
// ⑨ 開閉: 題とパートの見出しの左の ▾。入れた直後は開いて出る・開き直すと題は開いてパートは閉じる・開閉はメモの中身に入らない
const ph = await pg.evaluate(async ({ id, orig, resText }) => {
  const v = window.videos.find(x => x.id === id); const el = () => document.getElementById('vp-memo-' + id);
  const pt0 = v.pt, nk = window._vpNoteKit.gdVideo, pk = window._wkAiNoteKit.pickShot, sa = window.snapAddBlob, shots = [], snaps = [];
  v.pt = 'gdrive'; v.memo = orig; el().innerHTML = orig;
  window._vpNoteKit.gdVideo = async () => ({ duration: 300, pause() {}, removeAttribute() {}, load() {}, remove() {} });
  window._wkAiNoteKit.pickShot = async (vel, t0, dur, s) => { shots.push([t0, s.name]); const c = document.createElement('canvas'); c.width = 96; c.height = 54; c.getContext('2d').fillRect(0, 0, 96, 54); return { t: t0 + 1, by: 'ai', canvas: c }; };
  window.snapAddBlob = async (vid, blob, t) => { snaps.push([vid, t]); return 'S' + snaps.length; };
  const of = window.fetch; window.fetch = async (u, o = {}) => { u = String(u);
    if (/drive\/v3\/files\?q=/.test(u)) return new Response(JSON.stringify({ files: [{ id: 'P1', name: 'WAZA_解説ノート結果_' + id + '_P1.json' }] }), { status: 200 });
    if (/files\/P1\?alt=media/.test(u)) return new Response(resText, { status: 200 });
    if (/files\/P1\?fields/.test(u)) return new Response('{}', { status: 200 });
    return of(u, o); };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => 'tok';
  const out = {};
  try {
    const r = await window.vpOpusNoteImport(id); for (let i = 0; i < 50 && snaps.length < 2; i++) await new Promise(r => setTimeout(r, 100)); await new Promise(r => setTimeout(r, 200));
    const memoPh = v.memo;
    const d = document.createElement('div'); d.innerHTML = memoPh;
    const secs = [...d.querySelectorAll('.op-note > .op-sec')].slice(0, 2);
    out.photo = { shots, snaps, keep: v.memo.startsWith(orig),
      under: secs.map(s => { const h = s.querySelector(':scope > .op-h2'); const nx = h && h.nextElementSibling; return !!(nx && nx.matches('.op-shot') && nx.querySelector('img.snap-ref')) && s.dataset.opusPh === '1'; }) };
    // 写真が入った後でも「元に戻す」で入れる前に戻る（写真だけの違いはメモの変更に数えない）
    // 写真が入った後でも、元に戻すのトーストは残っている（写真の知らせで上書きしない）・押すと入れる前に戻る
    out.photo.btn = !!document.querySelector('#vp-ai-dock [data-go="opus"]');
    document.querySelector('#vp-ai-dock [data-go="opus"]')?.click();
    out.photo.undo = v.memo === orig;
    out.photo.sh = await r.shots;
    // 開閉: もう一度入れて（入れた直後＝開いて出る）、パートの ▾ を押すと閉じる・題の ▾ で全部閉じる
    v.memo = orig; el().innerHTML = orig;
    window.fetch = async (u, o = {}) => { u = String(u);
      if (/drive\/v3\/files\?q=/.test(u)) return new Response(JSON.stringify({ files: [{ id: 'P2', name: 'WAZA_解説ノート結果_' + id + '_P2.json' }] }), { status: 200 });
      if (/files\/P2\?alt=media/.test(u)) return new Response(resText, { status: 200 });
      if (/files\/P2\?fields/.test(u)) return new Response('{}', { status: 200 });
      return of(u, o); };
    window._wkAiNoteKit.pickShot = async () => null;
    await window.vpOpusNoteImport(id); await new Promise(r => setTimeout(r, 120));
    const B = el().querySelector('.op-note'), sec0 = B.querySelector(':scope > .op-sec'), h2 = sec0.querySelector(':scope > .op-h2'), h1 = B.querySelector(':scope > .op-h1');
    const vis = x => !!x && getComputedStyle(x).display !== 'none';
    const click = h => { const r = h.getBoundingClientRect(); h.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 })); };
    const body0 = () => sec0.querySelector(':scope > .op-p');
    out.fold = { newOpen: vis(body0()) };
    const memoBefore = v.memo;
    click(h2); await new Promise(r => setTimeout(r, 30)); out.fold.secClosed = !vis(body0()) && vis(h2);
    click(h2); await new Promise(r => setTimeout(r, 30)); out.fold.secOpen = vis(body0());
    click(h1); await new Promise(r => setTimeout(r, 30)); out.fold.allClosed = !vis(sec0) && !vis(B.querySelector('.op-ft')) && vis(h1);
    click(h1); await new Promise(r => setTimeout(r, 30)); out.fold.allOpen = vis(sec0);
    out.fold.same = v.memo === memoBefore && !/display|vp-memo|▸/.test(B.outerHTML.replace(/style="[^"]*"/g, ''));
    // 開き直すと題は開いて・パートは閉じて始まる
    window.closeVPanel?.(); window.openVPanel(id); await new Promise(r => setTimeout(r, 400));
    const B2 = el().querySelector('.op-note'); const s2 = B2 && B2.querySelector(':scope > .op-sec');
    out.fold.reopen = !!B2 && vis(B2.querySelector(':scope > .op-h1')) && vis(s2) && vis(s2.querySelector(':scope > .op-h2')) && !vis(s2.querySelector(':scope > .op-p'));
  } finally { window.fetch = of; window.getDriveTokenIfAvailable = tk; v.pt = pt0; window._vpNoteKit.gdVideo = nk; window._wkAiNoteKit.pickShot = pk; window.snapAddBlob = sa; }
  return out;
}, { id: ID, orig: ORIG, resText: made ? made.textContent : '{}' });
ck('⑧ Drive の動画は、パートの shot から写真を選んで（前と同じ選び方）、パートの見出しのすぐ下に入れる・今のメモは変えない',
  ph.photo && ph.photo.sh && ph.photo.sh.n === 2 && ph.photo.shots[0][0] === 52 && ph.photo.under.every(Boolean) && ph.photo.keep, ph.photo);
ck('⑧ 写真が入った後でも「元に戻す」で入れる前のメモに戻る', ph.photo && ph.photo.btn && ph.photo.undo, ph.photo);
ck('⑨ 入れた直後は開いて出る・パートの ▾ で閉じる／開く・題の ▾ で全部閉じる／開く・開閉はメモの中身に入らない',
  ph.fold && ph.fold.newOpen && ph.fold.secClosed && ph.fold.secOpen && ph.fold.allClosed && ph.fold.allOpen && ph.fold.same, ph.fold);
ck('⑨ 開き直すと題は開いて、パートは閉じて始まる（要約の見出しと同じ）', ph.fold && ph.fold.reopen, ph.fold);
// ⑫ 範囲ごとに別のブロック・作り直しは同じ範囲のブロックだけ入れ替える
// ⑬ この場面をサムネにする（パートの見出しの ⋯・再生中のコマ）と元に戻す
const rg = await pg.evaluate(async ({ id, orig, r1, r2 }) => {
  const v = window.videos.find(x => x.id === id); const el = () => document.getElementById('vp-memo-' + id);
  const files = []; const names = {};
  const of = window.fetch; window.fetch = async (u, o = {}) => { u = String(u);
    if (/drive\/v3\/files\?q=/.test(u)) return new Response(JSON.stringify({ files: files.map(f => ({ id: f.id, name: names[f.id] })) }), { status: 200 });
    let m = u.match(/files\/([^?/]+)\?alt=media/); if (m) { const f = files.find(x => x.id === m[1]); return new Response(f ? f.body : '', { status: f ? 200 : 404 }); }
    m = u.match(/files\/([^?/]+)\?fields/); if (m && o.method === 'PATCH') { names[m[1]] = JSON.parse(o.body).name; return new Response('{}', { status: 200 }); }
    return of(u, o); };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => 'tok';
  const add = (fid, body) => { files.push({ id: fid, body }); names[fid] = 'WAZA_解説ノート結果_' + id + '_' + fid + '.json'; };
  const out = {};
  const pt0 = v.pt, pk = window._wkAiNoteKit.pickShot, lg = window._vpNoteKit.liveGrab, sa = window.snapAddBlob;
  try {
    v.memo = orig; el().innerHTML = orig;
    window._wkAiNoteKit.pickShot = async () => null;
    add('G1', r1); add('G2', r2); await window.vpOpusNoteImport(id);
    const blocks = () => { const d = document.createElement('div'); d.innerHTML = v.memo; return [...d.querySelectorAll(':scope > .op-note')].map(b => [b.dataset.opus, b.dataset.opusR, b.querySelector('.op-h1').textContent]); };
    out.two = blocks();
    const n3 = JSON.parse(r1); n3.items[0].note.title = '範囲1の作り直し'; add('G3', JSON.stringify(n3)); await window.vpOpusNoteImport(id);
    out.redo = blocks(); out.keep = v.memo.startsWith(orig);
    // ⑫b 後から作った、前の範囲（10〜60秒）は範囲の開始の順の位置（70〜の前）に入る・間の自分のメモは動かない（v53.298・オーナー決定 A）
    { const d0 = document.createElement('div'); d0.innerHTML = v.memo; const b70 = [...d0.children].find(c => c.dataset.opusR === '70_232'); b70.insertAdjacentHTML('beforebegin', '<div>あいだの自分のメモ</div>'); v.memo = d0.innerHTML; el().innerHTML = v.memo; }
    const n4 = JSON.parse(r2); n4.items[0].a = 10; n4.items[0].b = 60; n4.items[0].note.title = 'あいだの範囲'; add('G4', JSON.stringify(n4)); await window.vpOpusNoteImport(id);
    { const d = document.createElement('div'); d.innerHTML = v.memo; out.mid = [...d.children].map(c => c.matches('.op-note') ? c.dataset.opusR : c.textContent.trim()).filter(Boolean); }
    out.midMsg = JSON.stringify(window.wkAiJobs?.get?.('opus') || {});
    out.keepMid = v.memo.startsWith(orig);
    // ⑫c 全体の作り直しに replaces があれば、書いた範囲の「入れたときのまま」のブロックだけが、その場所で全体の1つに入れ替わる（v53.344）。書いていない範囲・手で直したブロック・自分のメモは残る
    { const keepMemo = v.memo, keepFiles = files.length;
      const n5 = JSON.parse(r1); n5.items[0].a = 0; n5.items[0].b = null; n5.items[0].note.title = '全体の作り直し';
      const M = v2 => { const d = document.createElement('div'); d.innerHTML = v2.memo; return [...d.children].map(c => c.matches('.op-note') ? c.dataset.opusR + ':' + c.dataset.opus : c.textContent.trim()).filter(Boolean); };
      add('G5', JSON.stringify(n5)); await window.vpOpusNoteImport(id); out.repNone = M(v);   // replaces なし＝今までどおり足すだけ
      v.memo = keepMemo; el().innerHTML = keepMemo;
      { const d0 = document.createElement('div'); d0.innerHTML = v.memo; [...d0.children].find(c => c.dataset.opusR === '70_232').querySelector('.op-h2').textContent = '自分で直した題'; v.memo = d0.innerHTML; el().innerHTML = v.memo; }
      files.length = keepFiles; n5.items[0].replaces = ['0_5', '70_232', 'x"y']; add('G6', JSON.stringify(n5)); await window.vpOpusNoteImport(id); out.rep = M(v);
      out.repMsg = JSON.stringify(window.wkAiJobs?.get?.('opus') || {}); out.repKeep = v.memo.startsWith(orig) && v.memo.includes('自分で直した題');
      // ⑫d 古い版から見えない名前（WAZA_解説ノート場面_）で置いた作り直しも同じに取り込み、済んだら 取込済_ の印を付ける（v53.345）
      v.memo = keepMemo; el().innerHTML = keepMemo; files.length = keepFiles; add('G7', JSON.stringify(n5)); names.G7 = names.G7.replace('解説ノート結果_', '解説ノート場面_');
      await window.vpOpusNoteImport(id); out.scene = M(v); for (let i = 0; i < 60 && !/^取込済_/.test(names.G7); i++) await new Promise(r => setTimeout(r, 100)); out.sceneName = names.G7;
      files.length = keepFiles; v.memo = keepMemo; el().innerHTML = keepMemo; }
    // ⑬ Drive の動画で、パートの見出しの ⋯ → この場面をサムネにする
    v.pt = 'gdrive'; window.closeVPanel?.(); window.openVPanel(id); await new Promise(r => setTimeout(r, 400));
    out.gd = el().classList.contains('vp-memo-gd');
    window._vpNoteKit.liveGrab = async () => { const c = document.createElement('canvas'); c.width = 160; c.height = 90; c.getContext('2d').fillRect(0, 0, 160, 90); return { canvas: c, t: 42.3 }; };
    const snaps = []; window.snapAddBlob = async (vid, blob, t) => { snaps.push([vid, t]); return 'H' + snaps.length; };
    const memo0 = v.memo;
    const h2 = el().querySelector('.op-note .op-sec > .op-h2'); h2.closest('.op-note').querySelector(':scope > .op-h1');
    // 見出しの ▾ を開いてから ⋯ を押す（閉じていても押せる）
    const r = h2.getBoundingClientRect();
    h2.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.right - 6, clientY: r.top + 8 }));
    await new Promise(r => setTimeout(r, 50));
    const btn = document.querySelector('#memo-act-pop button[data-a="shot"]'); out.menu = !!btn; btn?.click();
    await new Promise(r => setTimeout(r, 300));
    const d = document.createElement('div'); d.innerHTML = v.memo; const s0 = d.querySelector('.op-note .op-sec'), h = s0.querySelector(':scope > .op-h2'), nx = h.nextElementSibling;
    out.set = { n: snaps.length, under: !!(nx && nx.matches('.op-shot') && nx.querySelector('img.snap-ref[data-snap-id="H1"][data-sec="42.3"]')), ph: s0.dataset.opusPh === '1', onScreen: !!el().querySelector('.op-shot img[data-snap-id="H1"]') };
    // 元に戻す（写真が無かったパート → 写真なしに戻る）
    const ub = document.querySelector('#toast .toast-undo-btn'); out.undoLabel = ub && ub.textContent; ub?.click();
    out.undo = v.memo === memo0 || (() => { const e2 = document.createElement('div'); e2.innerHTML = v.memo; return !e2.querySelector('.op-shot img[data-snap-id="H1"]'); })();
    // 2回目: 1枚目を入れてから2枚目 → 元に戻すと1枚目に戻る
    await window.vpOpusSetShot(id, el().querySelector('.op-note .op-sec > .op-h2'));
    await window.vpOpusSetShot(id, el().querySelector('.op-note .op-sec > .op-h2'));
    document.querySelector('#toast .toast-undo-btn')?.click();
    const d2 = document.createElement('div'); d2.innerHTML = v.memo;
    out.back = [...d2.querySelectorAll('.op-note .op-sec')][0].querySelectorAll(':scope > .op-shot img').length === 1 && !!d2.querySelector('.op-shot img[data-snap-id="H2"]') && !d2.querySelector('img[data-snap-id="H3"]');
    out.keep2 = v.memo.startsWith(orig);
    // YouTube の動画には ⋯ を出さない・押しても何もしない
    v.pt = pt0; window.closeVPanel?.(); window.openVPanel(id); await new Promise(r => setTimeout(r, 400));
    out.yt = !el().classList.contains('vp-memo-gd') && (await window.vpOpusSetShot(id, el().querySelector('.op-note .op-sec > .op-h2'))).ok === false;
  } finally { window.fetch = of; window.getDriveTokenIfAvailable = tk; v.pt = pt0; window._wkAiNoteKit.pickShot = pk; window._vpNoteKit.liveGrab = lg; window.snapAddBlob = sa; }
  return out;
}, { id: ID, orig: ORIG, r1: mr[0] ? JSON.stringify({ kind: 'waza-ainote-result', v: 2, vid: ID, title: 't', dur: 232, items: [Object.assign({}, mr[0])] }) : '{}', r2: mr[1] ? JSON.stringify({ kind: 'waza-ainote-result', v: 2, vid: ID, title: 't', dur: 232, items: [Object.assign({}, mr[1])] }) : '{}' });
ck('⑫ 範囲ごとに別のブロック・作り直すと同じ範囲のブロックだけ入れ替わる（ほかの範囲・今のメモはそのまま）',
  rg.two && rg.two.length === 2 && rg.two[0][1] === '0_5' && rg.two[1][1] === '70_232' && rg.redo.length === 2 && rg.redo[0][0] === 'G3' && rg.redo[0][1] === '0_5' && /範囲1の作り直し/.test(rg.redo[0][2]) && rg.redo[1][0] === 'G2' && rg.keep, rg);
ck('⑫b 後から作った前の範囲は、範囲の開始の順の位置＝開始が後のブロックのすぐ前に入る（0〜5 → 自分のメモ → 10〜60 → 70〜）・今のメモはそのまま（v53.298）',
  rg.mid && JSON.stringify(rg.mid.slice(-4)) === JSON.stringify(['0_5', 'あいだの自分のメモ', '10_60', '70_232']) && rg.keepMid && /範囲の順の位置に入れました/.test(rg.midMsg), rg.mid && { mid: rg.mid, msg: rg.midMsg });
ck('⑫c 全体の作り直しに replaces があれば、その範囲の前のブロックが同じ場所で1つに入れ替わる（手で直したもの・書いていない範囲・自分のメモは残る・replaces が無ければ今までどおり足すだけ）',
  rg.rep && JSON.stringify(rg.rep.slice(-4)) === JSON.stringify(['0_end:G6', 'あいだの自分のメモ', '10_60:G4', '70_232:G2']) && rg.repKeep && /手で直してあった前の解説ノート1件/.test(rg.repMsg)
  && rg.repNone && rg.repNone.some(x => x === '0_5:G3') && rg.repNone.some(x => x === '0_end:G5'), rg.rep && { rep: rg.rep, none: rg.repNone, msg: rg.repMsg });
ck('⑫d 古い版から見えない名前（WAZA_解説ノート場面_）で置いた作り直しも取り込み、「取込済_」の印を付ける', rg.scene && rg.scene.includes('0_end:G7') && !rg.scene.some(x => /^(0_5|70_232):/.test(x)) && /^取込済_WAZA_解説ノート結果_/.test(rg.sceneName), { m: rg.scene, n: rg.sceneName });
ck('⑬ Drive の動画: パートの見出しの ⋯ →「この場面をサムネにする」で再生中のコマが見出しのすぐ下に入る（スナップショットに保存・押すと大きく見る絵）',
  rg.gd && rg.menu && rg.set && rg.set.under && rg.set.ph && rg.set.onScreen && rg.set.n === 1, rg);
ck('⑬ 直後の「元に戻す」で前の写真（無ければ写真なし）に戻る・今のメモはそのまま', rg.undoLabel === '元に戻す' && rg.undo && rg.back && rg.keep2, rg);
ck('⑬ YouTube の動画には ⋯ を出さず、差し替えもしない', rg.yt, rg);
// ⑮ 結果のファイルがたまっても読む（v53.309・2026-12-17 ドライブに約129本・未取込の分が古い順で約120番目にあり、1ページ（100本）の外で取り込まれなかった）
//   偽のドライブは本物と同じく 1ページ100本まで・続きは nextPageToken・古い順・「not name contains '取込済_'」があれば取込済_を外す
const many = await pg.evaluate(async ({ id, orig, resText }) => {
  const v = window.videos.find(x => x.id === id);
  const all = [];
  for (let i = 0; i < 128; i++) all.push({ id: 'Z' + i, name: '取込済_WAZA_解説ノート結果_gd-other' + i + '_' + i + '.json', body: '{}' });
  all.splice(120, 0, { id: 'NEW', name: 'WAZA_解説ノート結果_' + id + '_999.json', body: resText });   // 古い順で121番目
  const qs = [];
  const of = window.fetch; window.fetch = async (u, o = {}) => { u = String(u);
    if (/drive\/v3\/files\?q=/.test(u)) {
      const url = new URL(u); const q = url.searchParams.get('q') || ''; qs.push(q);
      const size = Math.min(100, Number(url.searchParams.get('pageSize')) || 100);
      const list = /not name contains '取込済_'/.test(q) ? all.filter(f => !f.name.includes('取込済_')) : all;
      const st = Number(url.searchParams.get('pageToken') || 0);
      const page = list.slice(st, st + size);
      return new Response(JSON.stringify(Object.assign({ files: page.map(f => ({ id: f.id, name: f.name })) }, st + size < list.length ? { nextPageToken: String(st + size) } : {})), { status: 200 });
    }
    const m = u.match(/files\/([^?/]+)\?alt=media/); if (m) { const f = all.find(x => x.id === m[1]); return new Response(f ? f.body : '', { status: f ? 200 : 404 }); }
    if (/files\/[^?/]+\?fields/.test(u) && o.method === 'PATCH') return new Response('{}', { status: 200 });
    return of(u, o); };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => 'tok';
  try {
    v.memo = orig; document.getElementById('vp-memo-' + id).innerHTML = orig;
    const r = await window.vpOpusNoteImport(id);
    return { r, got: String(v.memo).includes('data-opus="NEW"'), keep: String(v.memo).startsWith(orig), qs };
  } finally { window.fetch = of; window.getDriveTokenIfAvailable = tk; v.memo = orig; }
}, { id: ID, orig: ORIG, resText: made ? made.textContent : '{}' });
ck('⑮ 結果のファイルが100本を超えても、開いた動画の未取込の結果をメモに入れる（取込済_ を検索で外す・続きのページも読む）', many.got && many.keep, { got: many.got, q: many.qs[0] });
// ⑯ 取り込めなかったとき・取り込み待ちを左下の帯に出す（v53.310・前はコンソールにしか出さなかった）
const vis = await pg.evaluate(async ({ id, orig, resText }) => {
  const v = window.videos.find(x => x.id === id); const J = window.wkAiJobs;
  const el = () => document.getElementById('vp-memo-' + id);
  const files = [{ id: 'W1', name: 'WAZA_解説ノート結果_' + id + '_1.json', body: resText }];
  let listStatus = 200;
  const of = window.fetch; window.fetch = async (u, o = {}) => { u = String(u);
    if (/drive\/v3\/files\?q=/.test(u)) return listStatus === 200 ? new Response(JSON.stringify({ files: files.map(f => ({ id: f.id, name: f.name })) }), { status: 200 }) : new Response('{}', { status: listStatus });
    const m = u.match(/files\/([^?/]+)\?alt=media/); if (m) { const f = files.find(x => x.id === m[1]); return new Response(f ? f.body : '', { status: f ? 200 : 404 }); }
    if (/files\/[^?/]+\?fields/.test(u) && o.method === 'PATCH') return new Response('{}', { status: 200 });
    return of(u, o); };
  const tk = window.getDriveTokenIfAvailable; window.getDriveTokenIfAvailable = () => 'tok';
  const out = {};
  const wait = ms => new Promise(r => setTimeout(r, ms));
  try {
    ['opus', 'opusph', 'opuserr', 'opuswait'].forEach(k => J.clear(k));
    v.memo = orig; el().innerHTML = orig;
    // a) ドライブを読めない → 理由が帯に出る
    listStatus = 403; await window.vpOpusNoteImport(id); await wait(50);
    const e1 = J.get('opuserr'); const tg = document.querySelector('#vp-ai-dock [data-toggle]'); if (tg) tg.click();
    out.a = { head: e1 && e1.head, label: e1 && e1.label, dock: (document.getElementById('vp-ai-dock')?.textContent || '') };
    J.clear('opuserr'); listStatus = 200;
    // b) メモに入力中で取り込めない → 取り込み待ち 1件・「取り込む」で入る・入ったら消える
    window.vpMemoEdit?.(id, true); el().focus();
    await window.vpOpusNoteImport(id); out.typingSkip = !String(v.memo).includes('data-opus="W1"');
    await window._opusPendingCheck(); await wait(50);
    const w = J.get('opuswait'); out.b = { head: w && w.head, go: w && w.go, label: w && w.label };
    el().blur(); window.vpMemoEdit?.(id, false);
    const btn = document.querySelector('#vp-ai-dock [data-go="opuswait"]') || [...document.querySelectorAll('#vp-ai-dock [data-go]')].find(x => x.dataset.go === 'opuswait');
    if (btn) btn.click(); else { document.querySelector('#vp-ai-dock [data-toggle]')?.click(); document.querySelector('#vp-ai-dock [data-go="opuswait"]')?.click(); }
    await wait(300);
    out.imported = String(v.memo).includes('data-opus="W1"');
    J.clear('opus'); await window._opusPendingCheck(); out.cleared = !J.get('opuswait');
    // c) 認証が無い: この端末で最近送っていれば理由を出す・送っていなければ出さない
    window.getDriveTokenIfAvailable = () => null; J.clear('opuserr');
    localStorage.removeItem('wk_opusSentAt');
    document.dispatchEvent(new Event('visibilitychange')); await wait(50); out.noSent = !J.get('opuserr');
    localStorage.setItem('wk_opusSentAt', String(Date.now()));
    document.dispatchEvent(new Event('visibilitychange')); await wait(50);
    const e3 = J.get('opuserr'); out.c = e3 && e3.head;
  } finally { window.fetch = of; window.getDriveTokenIfAvailable = tk; localStorage.removeItem('wk_opusSentAt'); ['opus', 'opuserr', 'opuswait'].forEach(k => J.clear(k)); v.memo = orig; el().innerHTML = orig; }
  return out;
}, { id: ID, orig: ORIG, resText: made ? made.textContent : '{}' });
ck('⑯ ドライブを読めないときは、理由（ドライブの返事）を左下の帯に出す', vis.a && /結果を読めませんでした/.test(vis.a.head || '') && /403/.test(vis.a.label || '') && /結果を読めませんでした/.test(vis.a.dock), vis.a);
ck('⑯ メモに入力中で取り込めなかった結果は「取り込み待ち 1件・取り込む」と出し、押すと入って帯が消える', vis.typingSkip && vis.b && /取り込み待ち 1件/.test(vis.b.head || '') && vis.b.go === '取り込む' && vis.imported && vis.cleared, vis);
ck('⑯ 認証が無いとき、この端末で最近送っていれば理由を出す（送っていなければ出さない）', vis.noSent && /認証が切れている/.test(vis.c || ''), { noSent: vis.noSent, c: vis.c });
// ⑰ 同じループは1つのノートに1回だけ（v53.343・2026-12-23 オーナー「同じループを何度も何度も出すな。1回の解説で終わらせろ」）。
// つなぐのは同じパートの中だけ（v53.321「ループが短過ぎ」はここで守る）。ほかのパートの区間には広げない
const ml = await pg.evaluate(() => {
  const K = window._vpOpusKit, c = (a, b, l, ed) => `<a class="ts-link ts-loop op-chip" contenteditable="false" data-sec="${a}" data-end="${b}"${ed ? ' data-op-ed="1"' : ''}><b>x</b> <span>${l}</span></a>`;
  const mk = html => { const d = document.createElement('div'); d.innerHTML = `<div class="op-note" data-opus="F" data-opus-vid="V">${html}</div>`; const bk = d.firstElementChild; bk.setAttribute('data-opus-fp', K.fp(bk)); return d; };
  const sec = x => `<div class="op-sec"><div class="op-h2">P</div><div class="op-p">本文</div>${x ? `<div class="op-chips">${x}</div>` : ''}</div>`;
  const shape = d => [...d.querySelectorAll('.op-chips')].map(x => [...x.querySelectorAll('a')].map(a => a.dataset.sec + '-' + a.dataset.end + ' ' + a.textContent));
  const run = html => { const d = mk(html), bk = d.firstElementChild, ch = K.merge(d); return { ch, s: shape(d), fpOk: bk.dataset.opusFp === K.fp(bk), again: K.merge(d), body: [...bk.querySelectorAll('.op-p')].map(p => p.textContent).join('/') }; };
  const out = {
    join: run(`<div class="op-chips">${c(34, 192, '1回目')}</div>` + sec(c(60, 72, 'あ') + c(75, 95, 'い') + c(100, 110, 'う') + c(300, 308, 'え')) + sec(c(120, 150, 'お'))),
    // 前の版が全部のパートに同じ区間を書いてしまったノート（実物の 01_01 と同じ形）
    dup: run(sec(c(9, 119, 'あ')) + sec(c(9, 119, 'い') + c(217, 337, 'か')) + sec(c(9, 119, 'う')) + sec(c(217, 337, 'き') + c(500, 520, 'く'))),
    // 手で直したリンクは、同じ区間でも消さない・書き換えない
    ed: run(sec(c(9, 119, 'あ')) + sec(c(9, 119, '手で直した', 1))),
  };
  const d2 = mk(sec(c(60, 72, 'あ') + c(75, 95, 'い'))); d2.querySelector('.op-p').textContent = '手で直した'; K.merge(d2); out.handFp = d2.firstElementChild.dataset.opusFp === K.fp(d2.firstElementChild);
  out.uniq = [...K.uniq([{ a: 0, b: 60 }, { a: 10, b: 50 }, { a: 50, b: 100 }, { a: 0, b: 60, k: 'ほかの動画' }])];
  return out;
});
ck('⑰ 同じパートの中で10秒以内に続く区間は1つにつなぐ（60–110・名前は2つ＋ほか）・ほかのパートの区間（120–150）には広げない・本文は変えない・二度目は何も変えない',
  ml.join.ch && JSON.stringify(ml.join.s) === JSON.stringify([['34-192 x 1回目'], ['60-110 1:00–1:50 あ ／ い ほか1件', '300-308 x え'], ['120-150 x お']]) && ml.join.again === false && ml.join.body === '本文/本文', ml.join);
ck('⑰ 同じループが何度も並んでいる前のノートは、開くと1回ずつになる（最初のパートに残す・解説の文は消さない・指紋も今の形）',
  ml.dup.ch && JSON.stringify(ml.dup.s.map(x => x.map(y => y.split(' ')[0]))) === JSON.stringify([['9-119'], ['217-337'], ['500-520']]) && ml.dup.body === '本文/本文/本文/本文' && ml.dup.fpOk && ml.dup.again === false, ml.dup);
ck('⑰ 手で直したリンクは残す（同じ区間の AI のリンクの方を消す）・手で直したブロックは指紋を変えない・半分以上重なるものを同じと見る・別の動画は別',
  JSON.stringify(ml.ed.s) === JSON.stringify([['9-119 x 手で直した']]) && ml.handFp === false && JSON.stringify(ml.uniq.sort()) === '[0,2,3]', { ed: ml.ed, hand: ml.handFp, uniq: ml.uniq });
// ⑰b 場面の形（v53.343・オーナー「この形で」「動画が主役なんだよ」「基本は時系列だよ」）: AI が順番を崩しても・同じ区間を何度返しても、時系列・1回ずつで出る
const sc = await pg.evaluate(() => {
  const K = window._vpOpusKit, d = document.createElement('div');
  const S = (name, clips, x) => Object.assign({ chapter: '', name, core: false, shot: '', body: name + 'の解説。', clips }, x || {});
  d.innerHTML = K.v2({ vid: 'V', dur: 600 }, { note: { form: 'scene', title: 't', lead: 'l', runs: [['0:10', '1:00', '1回目']], sections: [
    S('三角絞め：足を組む', [['5:00', '5:40']], { chapter: '後半' }),
    S('シザースイープ：崩す', [['0:10', '1:00'], ['7:00', '7:30']], { chapter: '前半', core: true }),
    S('同じ区間をもう一度', [['0:12', '1:00']], { chapter: '前半' }),
    S('オモプラータ：入る', [['0:55', '2:00']], { chapter: '前半', shot: '1:30' }),
    S('ループなし', [['9:00', '99:00']], { chapter: '後半', shot: '5:50' })], pitfalls: [['失敗', '0:10', '1:00']], unclear: [['0:20', 'あ', 'い']] } }, 'F');
  const bk = d.firstElementChild, before = d.innerHTML, m = K.merge(d), p = K.place(d);
  const legacy = document.createElement('div'); legacy.innerHTML = K.v2({ vid: 'V', dur: 600 }, { note: { title: 't', sections: [{ name: 'A', body: 'x', clips: [['0:10', '0:30', 'n', '1']] }] } }, 'F');
  return { heads: [...bk.querySelectorAll('.op-ch, .op-h2')].map(x => x.textContent), loops: [...bk.querySelectorAll('a.ts-loop')].map(a => a.dataset.sec + '-' + a.dataset.end + ' ' + a.textContent), ed: [...bk.querySelectorAll('a.ts-loop')].every(a => a.dataset.opEd === '1'),
    core: [...bk.querySelectorAll('.op-core .op-h2')].map(x => x.textContent), shot: [...bk.querySelectorAll('.op-sec[data-shot]')].map(x => x.dataset.shot), form: bk.dataset.opForm, m, p, same: d.innerHTML === before, legacy: legacy.firstElementChild.dataset.opForm || '' };
});
ck('⑰b 場面の形: 時系列に並べ直す・章の名前は続きの場面に1回・同じ区間の2つ目を出さない・重なりは後ろの始まりをそろえる・別の回は足せる・開き直しても変わらない・前の形はそのまま',
  JSON.stringify(sc.heads) === JSON.stringify(['前半', 'シザースイープ：崩す', '同じ区間をもう一度', 'オモプラータ：入る', '後半', '三角絞め：足を組む', 'ループなし', '講師が挙げた失敗', '字幕で聞き取れていなかった所'])
  && JSON.stringify(sc.loops) === JSON.stringify(['10-60 0:10–1:00 50秒', '420-450 7:00–7:30 30秒', '60-120 1:00–2:00 1分', '300-340 5:00–5:40 40秒']) && sc.ed && JSON.stringify(sc.core) === '["シザースイープ：崩す"]' && sc.form === 'scene' && !sc.m && !sc.p && sc.same && sc.legacy === '', sc);
// ⑱ ループのリンクは、その場面を説明している段落のすぐ後ろ（v53.323・オーナー「オーダーノートも同じ仕様にしろ。横断ノート」）
const pl = await pg.evaluate(() => {
  const K = window._vpOpusKit;
  const shape = bk => [...bk.querySelectorAll(':scope > .op-sec')].map(s => [...s.children].map(c => c.matches('.op-p') ? 'P' : c.matches('.op-chips') ? '[' + [...c.querySelectorAll('a span')].map(x => x.textContent).join('|') + ']' : c.matches('.op-tblw') ? 'T' : '').filter(Boolean).join(' '));
  // 新しい返事（4つ目の欄に段落の番号）
  const d = document.createElement('div');
  d.innerHTML = K.v2({ vid: 'V', dur: 600 }, { note: { title: 't', sections: [{ name: 'A', body: '一つ目。\n二つ目。', table: { cols: ['a', 'b'], rows: [['1', '2']] }, clips: [['0:10', '0:30', '後ろ', '2'], ['1:00', '1:20', '前', '1']] }] } }, 'F');
  const a = shape(d.firstElementChild);
  // 前の版の返事・前に入ったブロック（リンクはパートの最後）: 言葉の重なりで段落の後ろへ。重ならないものはそのまま
  const d2 = document.createElement('div');
  d2.innerHTML = `<div class="op-note" data-opus="F" data-opus-vid="V"><div class="op-sec"><div class="op-h2">P</div><div class="op-p">襟を掴んでスクートする。</div><div class="op-p">足を外側に出してシットアップガードへ移る。</div><div class="op-tblw"><table></table></div><div class="op-chips"><a class="ts-link ts-loop op-chip" data-sec="60" data-end="90"><b>x</b> <span>シットアップガードへ</span></a><a class="ts-link ts-loop op-chip" data-sec="120" data-end="140"><b>x</b> <span>襟でスクート</span></a><a class="ts-link ts-loop op-chip" data-sec="200" data-end="210"><b>x</b> <span>関係ない</span></a></div></div></div>`;
  const bk = d2.firstElementChild; bk.setAttribute('data-opus-fp', K.fp(bk));
  const ch = K.place(d2), b = shape(bk), fpOk = bk.dataset.opusFp === K.fp(bk), again = K.place(d2), txt = [...bk.querySelectorAll('.op-p')].map(p => p.textContent).join('/');
  return { a, ch, b, fpOk, again, txt };
});
ck('⑱ ループのリンクは段落のすぐ後ろ: 新しい返事は段落の番号どおり／前に入ったものは言葉の重なりで移す・重ならないものはそのまま・本文は変えない・手で直していなければ指紋も今の形・二度目は何も変えない',
  JSON.stringify(pl.a) === JSON.stringify(['P [前] P [後ろ] T']) && pl.ch && JSON.stringify(pl.b) === JSON.stringify(['P [襟でスクート] P [シットアップガードへ] T [関係ない]']) && pl.fpOk && pl.again === false && pl.txt === '襟を掴んでスクートする。/足を外側に出してシットアップガードへ移る。', pl);
// ⑲ 長い動画で返事が途中で切れたら、書けた所の続きから頼んで1つの解説につなぐ（v53.343・2026-12-23 の18本のうち5本が切れたまま入っていた＝時系列だと動画の後ろが丸ごと抜ける）
{
  const NEXT = fs.readFileSync(path.join(ROOT, 'prompts/ainote-opus-next.txt'), 'utf8');
  ck('⑲ WAZA は続きの頼み方の文（prompts/ainote-opus-next.txt）も依頼に入れる', pack.next === NEXT, (pack.next || '').length);
  const tr = [...Array(20)].map((_, i) => `[${i}:00] ${i}行目`).join('\n');
  const S = (name, a, b, x) => Object.assign({ chapter: '章', name, core: false, shot: '', body: name + 'の解説', clips: [[a, b]] }, x || {});
  const head = '{"form":"scene","title":"長い動画","lead":"l","who":"","sections":[';
  const r1 = head + [S('一', '0:00', '2:00', { core: true }), S('二', '2:00', '4:00')].map(x => JSON.stringify(x)).join(',') + ',{"chapter":"章","name":"書きかけの三","core":false,"body":"ここで切れ';
  const r2 = '{"form":"scene","title":"","lead":"","who":"","sections":[' + [S('三', '4:00', '7:00'), S('四', '7:00', '9:00')].map(x => JSON.stringify(x)).join(',') + ',{"chapter":"章","name":"書きかけの五"';
  const r3 = JSON.stringify({ form: 'scene', title: '', lead: '', who: '', sections: [S('五', '9:00', '12:00')], unclear: [['9:00', 'あ', 'い']] });
  const lp = Object.assign({}, pack, { transcript: tr, dur: 1200 });
  const z = await runPage({ packText: JSON.stringify(lp), resp: '', seq: [{ text: r1, cut: true }, { text: r2, cut: true }, { text: r3 }] });
  const it = z.made.length === 1 ? JSON.parse(z.made[0].textContent).items[0] : null, c2 = (z.calls[1] || {}).input || '', c3 = (z.calls[2] || {}).input || '';
  ck('⑲ 切れたら続きから頼み、結果は1つ（場面 一〜五・書きかけの場面は書き直す・切れた印なし・3回に分けた印）', z.calls.length === 3 && it && it.note.sections.map(x => x.name).join('') === '一二三四五' && it.note.title === '長い動画' && it.truncated === false && it.parts === 3 && it.note.unclear.length === 1 && it.a === 0 && it.b === null, { calls: z.calls.length, made: z.made.length, names: it && it.note.sections.map(x => x.name), it: it && { t: it.truncated, p: it.parts } });
  ck('⑲ 続きに渡すのは続きの字幕だけ・前に書いた場面の題と区間・同じ頼み方の文', c2.startsWith(P0) && c2.includes('[4:00] 4行目') && !c2.includes('[3:00] 3行目') && c2.includes('4:00 より前の解説はもう書いて') && c2.includes('0:00–2:00　章　一（この動画の中心）\n2:00–4:00　章　二') && !c2.includes('書きかけの三') && c3.includes('[9:00] 9行目') && !c3.includes('[8:00] 8行目') && c3.includes('7:00–9:00　章　四') && !/\{\{(from|done)\}\}/.test(c2), c2.slice(-500));
  const y = await runPage({ packText: JSON.stringify(lp), resp: '', seq: [{ text: r1, cut: true }, { text: 'だめ', cut: true }] });
  const iy = y.made.length ? JSON.parse(y.made[0].textContent).items[0] : null;
  ck('⑲ 続きを作れなかったら、書き終えた場面までを切れた印つきで残す（くり返し頼み続けない）', y.calls.length === 2 && iy && iy.note.sections.map(x => x.name).join('') === '一二' && iy.truncated === true, { n: y.calls.length, iy: iy && iy.note.sections.length });
  const w = await runPage({ packText: JSON.stringify(Object.assign({}, lp, { next: undefined })), resp: '', seq: [{ text: r1, cut: true }] });
  ck('⑲ 続きの文が無い前の依頼は、今までどおり1回だけ', w.calls.length === 1 && w.made.length === 1, w.calls.length);
}
ck('ページの読み込み・操作でエラーが出ない', errs.length === 0, errs);
await b.close(); srv.close();
console.log(fail ? `\n✗ ${fail}件` : '\n✓ すべて通りました');
process.exit(fail ? 1 : 0);
