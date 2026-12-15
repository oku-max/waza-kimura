// ═══ 字幕がもうある動画で字幕生成を押したとき（v53.279） ═══
// オーナー「すでに字幕が作ってあるトラックでもう一回字幕生成をしたときは、上書きして作ってもいいかを聞いて、はいって答えたら字幕を作り直せるように」
// 使い方: node tools/sub-overwrite-check.mjs
// 本物の index.html で（Drive・書き起こしのサーバーは偽物）、音声認識（既定の作り方）の経路を踏む:
//   ① 頼んだ言語の字幕がもうあれば、書き起こしを頼む前に「上書きして作り直しますか？」と聞く
//   ② 「いいえ」なら書き起こしを頼まない（料金がかからない）・Drive に何も書かない
//   ③ 「はい」なら書き起こしを頼み、保存のときはもう聞かずに、今の字幕ファイルに上書きする（新しいファイルを増やさない）
//   ④ 字幕が無い動画では聞かない
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 60秒で打ち切り'); process.exit(3); }, 60000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8331;
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, {'Content-Type': MIME[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, locale: 'ja-JP' });
await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => r.abort());
const FB_STUB = `(function(){ if (window.firebase) return;
  const noop=()=>{}; const p=(v)=>Promise.resolve(v);
  const doc=()=>({ get:()=>p({exists:false,data:()=>({})}), set:()=>p(), update:()=>p(), delete:()=>p(), collection, onSnapshot:()=>noop });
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
let answer = false; const dialogs = [];
pg.on('dialog', d => { dialogs.push(d.message()); (answer ? d.accept() : d.dismiss()).catch(() => {}); });
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.waitForFunction(() => typeof window.vpGenSubtitle === 'function', null, { timeout: 15000 });
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (d !== undefined && !ok ? '  → ' + JSON.stringify(d).slice(0, 500) : '')); if (!ok) fail++; };

// 偽の Drive と書き起こし。hasSub: 動画と同じフォルダに「V.ja.srt」があるか
const SRT = '1\n00:00:01,000 --> 00:00:04,000\nこんにちは\n';
await pg.evaluate((SRT) => {
  window.videos.length = 0;
  window.videos.push({ id:'gd-VID1', pt:'gdrive', title:'V', duration: 60, tb:[], cat:[], pos:[], tags:[], bookmarks:[] });
  window._firebaseCurrentUser = () => ({ uid:'u1', getIdToken: async () => 'tok' });
  window.getDriveTokenIfAvailable = () => 'tok';
  window.debounceSave = () => {};
  window.__log = [];
  const J = (o) => new Response(JSON.stringify(o), { status: 200 });
  window.fetch = async (u, o = {}) => { u = String(u); const m = (o.method || 'GET');
    if (/googleapis\.com\/drive\/v3\/files\/VID1\?/.test(u)) return J({ name: 'V.mp4', parents: ['P1'] });
    if (/googleapis\.com\/drive\/v3\/files\?q=/.test(u)) return J({ files: window.__hasSub ? [{ id: 'S1', name: 'V.ja.srt' }] : [] });
    if (/upload\/drive\/v3\/files/.test(u)) { window.__log.push(m + ' ' + (u.match(/files\/(\w+)\?/) || [,'(new)'])[1]); return J({ id: 'S1', name: 'V.ja.srt' }); }
    if (u.startsWith('/api/asr-start')) { window.__log.push('asr-start'); window.__body = JSON.parse(o.body);
      if (window.__elFail) return J({ error: '書き起こしを依頼できませんでした', detail: 'You have 0 credits remaining.', quota: window.__elFail === 'quota', engine: 'elevenlabs' });
      return J({ id: 'el_1', status: 'completed' }); }
    if (u.startsWith('/api/asr-status')) return J({ status: 'completed', lang: 'ja', sec: 60, model: 'scribe' });
    if (u.startsWith('/api/asr-srt')) return new Response(SRT, { status: 200 });
    return new Response('{}', { status: 404 }); };
  // 作り方は音声認識（既定）
  try { const k = 'wk_subOpts'; const o = JSON.parse(localStorage.getItem(k) || '{}'); o.genEngine = 'asr'; localStorage.setItem(k, JSON.stringify(o)); } catch (_) {}
}, SRT);

// 言語のメニュー（v53.281 から2つ）: 話されている言語 → 字幕の言語。既定は「日本語」→「翻訳しない」
const menus = [];
const run = async (hasSub, yes, src = 'ja', to = 'orig') => {
  answer = yes; dialogs.length = 0; menus.length = 0;
  await pg.evaluate(h => { window.__hasSub = h; window.__log.length = 0; window.__r = null; window.__body = null; window.vpGenSubtitle('gd-VID1').then(r => window.__r = r || {}); }, hasSub);
  await pg.waitForSelector('#vp-subgen-menu .vp-subgen-item', { timeout: 5000 });
  menus.push(await pg.evaluate(() => document.getElementById('vp-subgen-menu').textContent.replace(/\s+/g, ' ')));
  await pg.click(`.vp-subgen-item[data-lang="${src}"]`);
  await pg.waitForFunction(() => /字幕の言語/.test(document.getElementById('vp-subgen-menu')?.textContent || ''), null, { timeout: 5000 });
  menus.push(await pg.evaluate(() => document.getElementById('vp-subgen-menu').textContent.replace(/\s+/g, ' ')));
  await pg.click(`.vp-subgen-item[data-lang="${to}"]`);
  await pg.waitForFunction(() => window.__r, null, { timeout: 15000 });
  return pg.evaluate(() => ({ r: window.__r, log: window.__log.slice(), body: window.__body }));
};

const no = await run(true, false);
ck('① 字幕がもうあると、書き起こしを頼む前に「上書きして作り直しますか？」と聞く', dialogs.length === 1 && /V\.ja\.srt/.test(dialogs[0]) && /上書きして作り直しますか/.test(dialogs[0]), dialogs);
ck('② 「いいえ」なら書き起こしを頼まず（料金なし）・Drive に何も書かない', !no.log.includes('asr-start') && !no.log.some(x => /^(PATCH|POST)/.test(x)) && no.r.skipped, no);

const yes = await run(true, true);
ck('③ 「はい」なら書き起こしを頼み、保存のときはもう聞かずに今の字幕ファイル（S1）に上書きする', dialogs.length === 1 && yes.log.includes('asr-start') && yes.log.includes('PATCH S1') && !yes.log.includes('POST (new)') && yes.r.ok, { dialogs, yes });

const none = await run(false, false);
ck('④ 字幕が無い動画では聞かずに作る', dialogs.length === 0 && none.log.includes('asr-start') && none.log.includes('POST (new)') && none.r.ok, { dialogs, none });

ck('⑤ 先に「話されている言語」（日本語・英語）、次に「字幕の言語」（翻訳しない・英語）を聞く（v53.281）', /話されている言語/.test(menus[0]) && /日本語/.test(menus[0]) && /英語/.test(menus[0]) && /翻訳しない（日本語のまま）/.test(menus[1]) && /英語/.test(menus[1]), menus);
ck('⑤ 日本語なら langCode:ja と技の名前を送る（サーバーが ElevenLabs で書き起こす）', none.body && none.body.langCode === 'ja' && Array.isArray(none.body.elTerms) && none.body.elTerms.length > 0 && Array.isArray(none.body.terms) && none.body.terms.length === 0, none.body);
const en = await run(false, false, 'en', 'ja');
ck('⑥ 英語なら langCode:en・日本語の技の名前は送らず、英語の呼び名を terms で送る（サーバーが AssemblyAI で書き起こす・v53.299）', en.body && en.body.langCode === 'en' && en.body.elTerms.length === 0 && Array.isArray(en.body.terms) && en.body.terms.some(t => /^de la riva$/i.test(t)) && en.body.terms.every(t => /^[\x20-\x7e]+$/.test(t)) && /翻訳しない（英語のまま）/.test(menus[1]) && /日本語/.test(menus[1]), { body: en.body, menus });

await pg.evaluate(() => { window.__elFail = 'quota'; window.__ownerSave = window.wkIsOwner; window.wkIsOwner = () => true; });
const q = await run(false, false);
ck('⑦ ElevenLabs のクレジット切れ: オーナーには「クレジットが切れています」・何も保存しない', /クレジットが切れています/.test(String(q.r.error || '')) && !q.log.some(x => /^(PATCH|POST)/.test(x)), q);
await pg.evaluate(() => { window.wkIsOwner = () => false; });
const q2 = await run(false, false);
ck('⑦ オーナーでなければ理由を出さない（「字幕を作れませんでした」だけ）', /字幕を作れませんでした/.test(String(q2.r.error || '')) && !/クレジット|ElevenLabs/.test(String(q2.r.error || '')), q2.r);
await pg.evaluate(() => { window.__elFail = 'other'; window.wkIsOwner = () => true; });
const q3 = await run(false, false);
ck('⑦ ほかの失敗はオーナーに ElevenLabs の理由を出す', /ElevenLabs で書き起こせませんでした/.test(String(q3.r.error || '')), q3.r);
await pg.evaluate(() => { window.__elFail = null; window.wkIsOwner = window.__ownerSave; });

ck('JSエラーなし', !errs.length, errs);
await b.close(); srv.close();
console.log(fail ? `\n✗ 字幕の上書きの確認: ${fail}件` : '\n✓ 字幕の上書きの確認: 問題なし');
process.exit(fail ? 1 : 0);
