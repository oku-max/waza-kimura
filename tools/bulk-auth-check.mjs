// ═══ 一括の途中で Google ドライブの認証が切れたら、止まって「続ける」を待つ（v53.358・オーナー「はい、それで直して」）═══
// 使い方: node tools/bulk-auth-check.mjs
// 本物の index.html で、まとめて編集のパネルから押す（Drive・AI・書き起こし・Firestore は偽物。鍵が切れた Drive は本物と同じく 401 を返す）:
//   ① 始める前から切れている: 1本も失敗にせず止まる・「続ける」「中止する」・続けると全部できる
//   ② 途中で切れる: その動画で止まる・できた分は残る・続けると止まった動画から（できた動画をもう一度作らない）
//   ③ 作業の最中に切れて失敗した: 失敗に数えず、同じ動画からやり直す
//   ④ 認証できなかった: 理由を出して止まったまま・もう一度押せる ／ 中止: そこで終わる・その動画は失敗に数えない
//   ⑤ 認証は生きている失敗: 今までどおり次へ進む（止まらない）
//   ⑥ もうすぐ切れる鍵（取ってから52分以上）: 次の動画を始める前に止まる（書き起こしの料金を払った後で保存できない、を防ぐ）
//   ⑦ 自動ブックマークの一括: 認証切れを「字幕が無いので飛ばした」と数えない ／ 説明の一括・解説ノート（Opus）の一括も同じ
//   ⑧ YouTube だけなら Drive の認証を見ない
//   ⑨ 「閉じて続ける」の間に切れたら、窓は出さず上の1行に出る（✕ は出さない）・押すと窓に戻る
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
setTimeout(() => { console.log('⏱ 90秒で打ち切り'); process.exit(3); }, 90000).unref?.();
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright', 'index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8359;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ja-JP' });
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
await ctx.route(/gstatic\.com\/firebasejs/i, r => r.fulfill({ status: 200, contentType: 'text/javascript', body: FB_STUB }));
// Google の認証の窓の偽物（GIS）。window.__gis = 'ok' | 'blocked'（窓を開けない）| 'deny'
await ctx.addInitScript(() => { localStorage.setItem('wk_ob_done', '1'); localStorage.setItem('wk_hint_ts', String(Date.now()));
  window.__gis = 'ok'; window.__gisN = 0;
  window.google = { accounts: { oauth2: { initTokenClient: c => ({ requestAccessToken: () => { window.__gisN++; const m = window.__gis;
    setTimeout(() => { if (m === 'ok') { const t = 'new' + window.__gisN; window.__live = t; c.callback({ access_token: t }); }
      else if (m === 'blocked') c.error_callback?.({ type: 'popup_failed_to_open' }); else c.callback({ error: 'access_denied' }); }, 30); } }) } } }; });
const pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
const errs = [];
pg.on('pageerror', e => { const s = String(e); if (!/firebase|gstatic|YT is not|google is not/i.test(s)) errs.push(s.split('\n')[0]); });
pg.on('dialog', d => d.dismiss().catch(() => {}));
await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await pg.waitForFunction(() => Array.isArray(window.videos) && window.isDriveTokenEnding && window.bulkAiRun && window.vpGenSubtitle);

const SRT = Array.from({ length: 40 }, (_, i) => { const f = s => `00:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')},000`; return `${i + 1}\n${f(i * 30)} --> ${f(i * 30 + 29)}\n話${i + 1}\n`; }).join('\n');
await pg.evaluate((SRT) => {
  window._firebaseCurrentUser = () => ({ uid: 'u1', email: 'owner@example.com', getIdToken: async () => 'tok' });
  window.wkIsOwner = () => true; if (window._vpAiKit) window._vpAiKit.isOwner = () => true;
  window.__saves = 0; window.debounceSave = () => { window.__saves++; };
  // 偽の Drive: __live の鍵だけ通す。ほかは本物と同じ 401。subs[動画] があれば字幕ファイルも一覧に出す
  window.__subs = {}; window.__asr = []; window.__ai = []; window.__up = []; window.__killAt = null; window.__asrFail = null;
  const of = window.fetch.bind(window);
  const J = (o, st) => Promise.resolve(new Response(JSON.stringify(o), { status: st || 200 }));
  window.fetch = (u, o) => {
    u = String(u); const au = (o && o.headers && (o.headers.Authorization || o.headers.authorization)) || '';
    if (u.includes('googleapis.com')) {
      window.__drv = (window.__drv || 0) + 1;
      if (au !== 'Bearer ' + window.__live) return J({ error: { code: 401 } }, 401);
      if (u.includes('/about')) return J({ kind: 'drive#about' });
      if (window.__down) return J({ error: { code: 500 } }, 500);
      if (/upload/.test(u)) { window.__up.push(u); return J({ id: 'S' }); }
      const m = /files\/([A-Z]\d)\b/.exec(u); if (m) return J({ id: m[1], name: m[1] + 'の動画.mp4', parents: ['P'] });
      if (/files\?q=/.test(u)) return J({ files: Object.keys(window.__subs).map(k => ({ id: 'SUB' + k, name: k + 'の動画.ja.srt' })) });
      return J({ files: [] });
    }
    if (u.startsWith('/api/asr-start')) { const b = JSON.parse(o.body); window.__asr.push(b.fileId + '|' + b.token);
      if (window.__asrFail === b.fileId) return J({ error: '音声がありません' }, 500);
      return J({ id: 'a_' + b.fileId, status: 'completed' }); }
    if (u.startsWith('/api/asr-status')) { const id = u.split('a_')[1]; if (window.__killAt === id) { window.__killAt = null; window.__live = 'dead'; } return J({ status: 'completed', lang: 'ja', sec: 60 }); }
    if (u.startsWith('/api/asr-srt')) return Promise.resolve(new Response(SRT, { status: 200 }));
    if (u.startsWith('/api/drive')) return Promise.resolve(new URL(u, location.href).searchParams.get('token') === window.__live ? new Response(new TextEncoder().encode(SRT), { status: 200 }) : new Response('', { status: 401 }));
    if (u.startsWith('/api/ai-summary')) { const b = JSON.parse(o.body); window.__ai.push(b.source + '|' + b.title);
      if (b.source === 'bmdesc') return J({ summary: JSON.stringify({ points: b.items.map((x, i) => ({ i: i + 1, text: '説明' + (i + 1) })) }), costUsd: 0.01 });
      if (b.source === 'bmlist') return J({ error: 'x' }, 500);
      if (b.source === 'ainote2') { if (window.__killRole && ('gd-' + b.gdFileId) === window.__killRole) { window.__killRole = null; window.__live = 'dead'; }   // 講師の上下を調べている所で切れる
        return b.accessToken === window.__live ? J({ json: { instructor: '講師', partner: '相手', segments: [{ t: '0:00', e: '1:00', position: 'top' }] } }) : J({ error: '動画を読めません' }, 500); }
      return J({ summary: JSON.stringify({ items: Array.from({ length: 5 }, (_, i) => ({ title: 'ブックマーク' + (i + 1), summary: '', start: `${i * 3}:00` })) }), costUsd: 0.01 }); }
    return of(u, o);
  };
}, SRT);
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (!ok && d !== undefined ? '  → ' + JSON.stringify(d).slice(0, 500) : '')); if (!ok) fail++; };
// token: 手元の鍵 ／ live: Drive が通す鍵 ／ age: 取ってから何分か
const reset = (o) => pg.evaluate((o) => {
  document.getElementById('bulk-ai-ov')?.remove();
  window.clearDriveToken(); localStorage.setItem('gd_token_v4', JSON.stringify({ token: 'old', ts: Date.now() - (o.age || 0) * 60000 })); window.getDriveTokenIfAvailable();
  window.__live = o.live || 'old'; window.__gis = o.gis || 'ok'; window.__gisN = 0; window.__drv = 0;
  window.__subs = Object.fromEntries((o.subs || []).map(k => [k, 1])); window.__asr.length = window.__ai.length = window.__up.length = 0; window.__killAt = o.killAt || null; window.__asrFail = o.asrFail || null;
  window.videos.length = 0;
  (o.vids || ['A1', 'A2', 'A3']).forEach(k => window.videos.push(k.length === 11
    ? { id: k, ytId: k, pt: 'youtube', title: k, duration: 1200, tb: [], cat: [], pos: [], tags: [], bookmarks: [] }
    : { id: 'gd-' + o.pre + k, pt: 'gdrive', title: o.pre + k, duration: 1200, tb: [], cat: [], pos: [], tags: [], bookmarks: o.bm ? [{ time: 5, label: '手' }] : [] }));
  window.selIds = new Set(window.videos.map(v => v.id));
}, { pre: '', ...o });
const txt = () => pg.evaluate(() => (document.getElementById('bulk-ai-ov')?.textContent || '').replace(/\s+/g, ' '));
const waitTxt = (re) => pg.waitForFunction(r => new RegExp(r).test(document.getElementById('bulk-ai-ov')?.textContent || ''), re, { timeout: 12000 }).then(() => true, () => false);
const PAUSE = 'Google ドライブの認証が必要です', END = '完了しました|中止しました|送りました|コピーしました|送れませんでした';
const startSub = async () => { await pg.evaluate(() => window.bulkAiRun()); await pg.waitForSelector('button[onclick="_bulkAiStart()"]'); await pg.click('button[onclick="_bulkAiStart()"]'); };
const st = () => pg.evaluate(() => ({ asr: window.__asr.map(x => x.split('|')[0]).join(), up: window.__up.length, gis: window.__gisN, n: document.querySelector('#bulk-ai-ov b')?.textContent, msg: document.getElementById('bulk-auth-msg')?.textContent || '' }));

console.log('── ① 始める前から切れている ──');
await reset({ live: 'x' }); await startSub();
ck('① 止まる（前は全部が失敗していた）', await waitTxt(PAUSE), await txt());
const s1 = await st();
ck('① 1本も書き起こしを頼んでいない・0 / 3 本・勝手に認証の窓を開かない', s1.asr === '' && s1.n === '0' && s1.gis === 0, s1);
const t1 = await txt();
ck('① どの動画からか・できた分は残ることを書く・ボタンは「中止する」「続ける」', /A1/.test(t1) && /できた分はそのまま残っています/.test(t1) && /中止する\s*続ける/.test(t1), t1);
if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT + '/bulk-auth.png' });
await pg.click('#bulk-auth-go');
ck('① 「続ける」で認証し直して、3本とも字幕ができる・失敗 0本', await waitTxt(END) && /完了: 3本/.test(await txt()) && /失敗: 0本/.test(await txt()), await txt());
const s1b = await st(); ck('① 認証の窓は1回だけ', s1b.gis === 1 && s1b.asr === 'A1,A2,A3', s1b);

console.log('── ② ③ 途中で切れる ──');
await reset({ killAt: 'A2' }); await startSub();   // A2 の書き起こしが終わった所で切れる（保存で 401）
ck('③ 作業の最中に切れたら、失敗に数えず止まる（1 / 3 本）', await waitTxt(PAUSE) && (await st()).n === '1', await txt());
const t2 = await txt(); ck('② 止まった動画の名前（A2）が出る', /A2/.test(t2), t2);
await pg.click('#bulk-auth-go');
ck('② 続けると A2 からやり直して最後まで・失敗 0本', await waitTxt(END) && /完了: 3本/.test(await txt()) && /失敗: 0本/.test(await txt()), await txt());
const s2 = await st(); ck('② できた A1 はもう一度作らない', s2.asr === 'A1,A2,A2,A3', s2);

console.log('── ④ 認証できなかった・中止 ──');
await reset({ live: 'x', gis: 'blocked' }); await startSub(); await waitTxt(PAUSE);
await pg.click('#bulk-auth-go');
await pg.waitForFunction(() => (document.getElementById('bulk-auth-msg')?.textContent || '').length > 3, null, { timeout: 6000 }).catch(() => {});
const s4 = await st();
ck('④ 窓を開けなかったら、待ち続けずに知らせて止まったまま', s4.msg.length > 3 && /認証が必要です/.test(await txt()) && s4.asr === '', s4);
await pg.evaluate(() => { window.__gis = 'ok'; });
await pg.click('#bulk-auth-go');
ck('④ もう一度「続ける」を押すと続く', await waitTxt(END) && /完了: 3本/.test(await txt()), await txt());
await reset({ killAt: 'A2' }); await startSub(); await waitTxt(PAUSE);
await pg.click('#bulk-auth-stop');
ck('④ 中止: そこで終わる・完了 1本・失敗 0本（止まった動画を失敗に数えない）', await waitTxt('中止しました') && /完了: 1本/.test(await txt()) && /失敗: 0本/.test(await txt()), await txt());
ck('④ 中止した後は動かない・A3 は頼まない', (await st()).asr === 'A1,A2' && await pg.evaluate(() => { window.bulkAiRun(); return !!document.querySelector('button[onclick="_bulkAiStart()"]'); }), await st());

console.log('── ⑤ 認証は生きている失敗 ──');
await reset({ asrFail: 'A2' }); await startSub();
ck('⑤ 止まらずに次へ進み、A2 だけ理由つきで失敗に出る', await waitTxt(END) && /完了: 2本/.test(await txt()) && /A2: 音声がありません/.test(await txt()) && (await st()).gis === 0, await txt());

console.log('── ⑥ もうすぐ切れる ──');
await reset({ age: 53 }); await startSub();
ck('⑥ 取ってから53分の鍵: 書き起こしを頼む前に止まる', await waitTxt(PAUSE) && (await st()).asr === '', await st());
await pg.click('#bulk-auth-go'); await waitTxt(END);
ck('⑥ 続けると最後まで', /完了: 3本/.test(await txt()), await txt());
await reset({ age: 30 }); await startSub(); await waitTxt(END);
ck('⑥ 30分の鍵なら止まらない', /完了: 3本/.test(await txt()) && (await st()).gis === 0, await txt());

console.log('── ⑦ ほかの一括 ──');
await reset({ live: 'x', subs: ['A1', 'A2', 'A3'] });
await pg.evaluate(() => window.bulkChapRun()); await pg.waitForSelector('#bulk-chap-go'); await pg.click('#bulk-chap-go');
ck('⑦ 自動ブックマーク: 止まる（「字幕が無いので飛ばした」に数えない）', await waitTxt(PAUSE) && (await st()).n === '0', await txt());
await pg.click('#bulk-auth-go');
ck('⑦ 自動ブックマーク: 続けると3本とも入る・飛ばした 0本', await waitTxt(END) && /追加した動画: 3本/.test(await txt()) && /字幕が無いので飛ばした: 0本/.test(await txt()), await txt());
await reset({ live: 'x', subs: ['A1', 'A2', 'A3'], bm: 1 });
const memo0 = await pg.evaluate(() => JSON.stringify(window.videos));
await pg.evaluate(() => window.bulkDescRun()); await pg.waitForSelector('#bulk-desc-go'); await pg.click('#bulk-desc-go');
ck('⑦ 説明: 止まる・止まっている間は動画のデータを変えない', await waitTxt(PAUSE) && await pg.evaluate(s => JSON.stringify(window.videos) === s, memo0), await txt());
await pg.click('#bulk-auth-go');
ck('⑦ 説明: 続けると3本に入る', await waitTxt(END) && /説明を入れた動画: 3本/.test(await txt()), await txt());
await reset({ live: 'x', subs: ['A1', 'A2', 'A3'] });
await pg.evaluate(() => window.bulkOpusRun()); await pg.waitForSelector('#bulk-opus-go'); await pg.click('#bulk-opus-go');
ck('⑦ 解説ノート（Opus）へ送る: 止まる', await waitTxt(PAUSE), await txt());
await pg.click('#bulk-auth-go');
ck('⑦ 解説ノート（Opus）: 続けると3本とも送る', await waitTxt(END) && /送った動画: 3本/.test(await txt()), await txt());

// 字幕は読めたが、講師の上下を調べている所で切れた: そのまま進むと、講師の上下が欠けたまま「送れた」になる
await reset({ subs: ['C1', 'C2', 'C3'], vids: ['C1', 'C2', 'C3'] });
await pg.evaluate(() => { window.__killRole = 'gd-C2'; window.__sent = null; const of = window.fetch; window.fetch = async (u, o) => { const r = await of(u, o); if (/upload/.test(String(u)) && r.ok) { let t = o.body; if (t && t.text) t = await t.text(); const m = /\{"kind":"waza-ainote-request","v":3[\s\S]*\}/.exec(String(t)); if (m) window.__sent = m[0]; } return r; }; });
await pg.evaluate(() => window.bulkOpusRun()); await pg.waitForSelector('#bulk-opus-go'); await pg.click('#bulk-opus-go');
ck('⑦ 解説ノート: 字幕を読んだ後で切れても止まる（1 / 3 本）', await waitTxt(PAUSE) && (await st()).n === '1', await txt());
await pg.click('#bulk-auth-go'); await waitTxt(END);
const sent = await pg.evaluate(() => { try { return JSON.parse(window.__sent.slice(0, window.__sent.lastIndexOf('}') + 1)).items.map(x => x.title + ':' + x.roles.src); } catch (e) { return String(e) + ' ' + String(window.__sent).slice(-120); } });
ck('⑦ 解説ノート: 3本とも講師の上下がそろって送られる（2本目も・重ならない）', JSON.stringify(sent) === '["C1:video","C2:video","C3:video"]', sent);
// 認証の窓で中止: もう一度同じ窓を出さない・依頼のファイルを書かない・コピーもしない（別のセッションの検証で見つかった）
await reset({ subs: ['E1', 'E2', 'E3'], vids: ['E1', 'E2', 'E3'] });
await pg.evaluate(() => { window.__killRole = 'gd-E2'; window.__sent = null; window.__clip = 0; navigator.clipboard.writeText = async () => { window.__clip++; }; });
await pg.evaluate(() => window.bulkOpusRun()); await pg.waitForSelector('#bulk-opus-go'); await pg.click('#bulk-opus-go'); await waitTxt(PAUSE);
await pg.click('#bulk-auth-stop'); await pg.waitForTimeout(500);
ck('⑦ 解説ノート: 中止は1回で終わる・読み終えた1本は送っていないと書く', /⏹ 中止しました/.test(await txt()) && /読み終えた1本も、まだ送っていません/.test(await txt()) && !/認証が必要です/.test(await txt()), await txt());
ck('⑦ 解説ノート: 中止したら依頼のファイルを書かない・コピーもしない', await pg.evaluate(() => window.__sent === null && window.__clip === 0));
// 認証は生きているが Drive が答えない: 「字幕が無い」と言わない・字幕を作り直さない（料金をかけない）
await reset({ vids: ['D1'] }); await pg.evaluate(() => { window.__down = true; });
await pg.evaluate(() => window.bulkOpusRun()); await pg.waitForSelector('#bulk-opus-go'); await pg.click('#bulk-opus-go'); await waitTxt(END);
ck('⑦ Drive が答えないだけなら「字幕がありません」と言わない・書き起こしを頼まない', /字幕があるか確かめられませんでした/.test(await txt()) && !/字幕がありません/.test(await txt()) && (await st()).asr === '', await txt());
await pg.evaluate(() => window.bulkChapRun()); await pg.waitForSelector('#bulk-chap-go'); await pg.click('#bulk-chap-go'); await waitTxt(END);
ck('⑦ 自動ブックマークも同じ（失敗として理由を出す・「無いので飛ばした」は 0本）', /字幕があるか確かめられませんでした/.test(await txt()) && /字幕が無いので飛ばした: 0本/.test(await txt()), await txt());
await pg.evaluate(() => { window.__down = false; });

console.log('── ⑧ YouTube だけ ──');
await reset({ live: 'x', vids: ['AAAAAAAAAAA'] });
await pg.evaluate(() => { window.__drv = 0; window.__gs = window.vpGenSubtitle; window.vpGenSubtitle = async () => ({ ok: true, cost: 0 }); });
await startSub();
ck('⑧ 止まらない・Drive に問い合わせない', await waitTxt(END) && /完了: 1本/.test(await txt()) && await pg.evaluate(() => window.__drv === 0), await txt());
await pg.evaluate(() => { window.vpGenSubtitle = window.__gs; });

console.log('── ⑨ 閉じて続けている間に切れた ──');
await reset({ killAt: 'B1', vids: ['B1', 'B2', 'B3'] });   // ⑦ で見つけた字幕は画面が覚えているので、別の動画で
// 書き起こしの返事を、窓を閉じ終わるまで止めておく（時間に頼らない）
await pg.evaluate(() => { const of = window.fetch, gate = new Promise(r => { window.__release = r; }); window.fetch = (u, o) => String(u).startsWith('/api/asr-start') ? gate.then(() => of(u, o)) : of(u, o); });
await startSub(); await pg.waitForSelector('#bulk-ai-min'); await pg.click('#bulk-ai-min'); await pg.evaluate(() => window.__release());
const d9 = await pg.waitForFunction(() => { const d = document.querySelector('#vp-ai-dock [data-ai-kind="bulk"]'); return d && /認証が必要です/.test(d.textContent) && { t: d.textContent, x: !!d.querySelector('.vp-ai-x'), spin: !!d.querySelector('.vp-flow-spin'), win: getComputedStyle(document.getElementById('bulk-ai-ov')).display }; }, null, { timeout: 8000 }).then(h => h.jsonValue(), () => null);
ck('⑨ 窓は出さず、上の1行に「⏸ Google ドライブの認証が必要です」・回る印も ✕ も無い', !!d9 && /⏸/.test(d9.t) && !d9.x && !d9.spin && d9.win === 'none', d9);
await pg.click('#vp-ai-dock [data-ai-kind="bulk"]');
ck('⑨ 押すと窓に戻り、「続ける」で最後まで', await pg.evaluate(() => getComputedStyle(document.getElementById('bulk-ai-ov')).display !== 'none'));
await pg.click('#bulk-auth-go'); ck('⑨ 最後まで', await waitTxt(END) && /完了: 3本/.test(await txt()), await txt());

ck('画面のエラーが無い', !errs.length, errs);
console.log(fail ? `\n❌ ${fail}件` : '\n✅ 全部通りました');
await b.close(); srv.close(); process.exit(fail ? 1 : 0);
