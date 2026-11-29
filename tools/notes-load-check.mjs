// ═══ ノートの読み込み（v53.092）═══
// 使い方: node tools/notes-load-check.mjs
//
// なぜ要るか（2026-11-29 オーナー「ノートの読み込みが遅い」）:
//   ノートの読み込み（data/notes の見張り）は、動画（10MB 超）・設定・タグの読み込みが全部終わってから始まっていた。
//   さらにノートには「クラウドを読み終えるまで保存しない」の決まりが無く、読み込みの前にノートを作る・直すと、
//   その1件だけの中身でクラウドのノート全部を上書きしていた（ほかのノートが全部消える）。読み込みが遅いほど起きやすい。
// 見ること（本物の index.html と js/firebase.js を、クラウドの代わりにつないで踏む。動画の読み込みを遅くする）:
//  ① ノートは動画の読み込みを待たずに届く
//  ② 届く前にノートを作っても、クラウドのノートを上書きしない（届くまで送らない）
//  ③ 届いたら、作ったノートは消えずにクラウドのノートに足して送る（元のノートも残る）
//  ④ クラウドにノートが無い人は、届いた（無いと分かった）時点で作ったノートを送る
//  ⑤ クラウドを読めなかったら送らない
import http from 'http'; import fs from 'fs'; import path from 'path';
import { fileURLToPath } from 'url';
const { execSync } = await import('child_process');
let chromium;
for (const c of ['playwright', path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs')]) {
  try { chromium = (await import(c)).chromium; break; } catch {} }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8263;
setTimeout(() => { console.log('⏱ 打ち切り'); process.exit(3); }, 170000).unref?.();
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(''); }
  r.writeHead(200, {'Content-Type': MIME[path.extname(f)] || 'application/octet-stream'}); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(PORT, r));
const exe = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {});
const CLOUD = {};
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (!ok && d !== undefined ? '  → ' + String(d).slice(0, 300) : '')); if (!ok) fail++; };

async function mkCtx(opt){
  const ctx = await b.newContext({ viewport: { width: 1300, height: 860 }, locale: 'ja-JP' });
  await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`), r => r.abort());
  await ctx.exposeFunction('__fsAll', () => JSON.stringify(CLOUD));
  await ctx.exposeFunction('__fsPut', (p, d) => { if (d === null) delete CLOUD[p]; else CLOUD[p] = JSON.parse(d); });
  await ctx.exposeFunction('__fsSet', (p, dj, merge) => { const d = JSON.parse(dj); CLOUD[p] = merge ? { ...(CLOUD[p] || {}), ...d } : d; });
  await ctx.addInitScript(o => {
    const all = async () => JSON.parse(await window.__fsAll());
    const put = async (p, d) => { await window.__fsPut(p, d === undefined ? null : JSON.stringify(d)); };
    const snapOf = d => ({ exists: d !== undefined, data: () => d && JSON.parse(JSON.stringify(d)), metadata: {} });
    const doc = p => ({
      get: async () => snapOf((await all())[p]),
      set: async (d, opt2) => { await window.__fsSet(p, JSON.stringify(d), !!(opt2 && opt2.merge)); },
      update: async () => {}, delete: async () => { await put(p, undefined); },
      onSnapshot: (cb, err) => {
        if (!/\/data\/notes$/.test(p)) return () => {};
        let off = false;
        setTimeout(async () => { if (off) return;
          if (o.notesFail) { err && err(new Error('offline')); return; }
          cb(snapOf((await all())[p])); }, o.notesDelay);
        return () => { off = true; };
      },
      collection: c => col(p + '/' + c),
    });
    const col = p => ({ doc: id => doc(p + '/' + id), get: async () => ({ docs: [], empty: true, forEach(){} }), where: () => col(p), orderBy: () => col(p), limit: () => col(p) });
    const fsFn = () => ({ settings: () => {}, collection: c => col(c), doc: p => doc(p), enablePersistence: async () => {} });
    fsFn.FieldValue = { arrayUnion: (...a) => ({ __au: a }), arrayRemove: (...a) => ({ __ar: a }), serverTimestamp: () => 0, delete: () => null };
    const user = { uid:'u1', email:'tester@example.com', displayName:'H', getIdToken: async () => 't' };
    const authFn = () => ({ onAuthStateChanged: cb => { setTimeout(() => cb(user), 50); return () => {}; }, currentUser: user, setPersistence: async () => {},
      getRedirectResult: async () => ({}), signOut: async () => {} });
    authFn.GoogleAuthProvider = function () { this.addScope = () => {}; this.setCustomParameters = () => {}; };
    authFn.Auth = { Persistence: { LOCAL: 'local' } };
    const sref = p => ({ child: c => sref(p + '/' + c),
      // 動画（videos.json）の取得を遅くする＝本番で重いところ
      getDownloadURL: async () => { await new Promise(r => setTimeout(r, o.videosDelay)); const d = (await all())[p]; if (!d) { const e = new Error('nf'); e.code = 'storage/object-not-found'; throw e; } return 'data:application/json,' + encodeURIComponent(JSON.stringify(d)); },
      getMetadata: async () => ({ size: 1, customMetadata: {} }),
      put: async blob => { await put(p, JSON.parse(await blob.text())); return {}; } });
    window.firebase = { initializeApp: () => {}, auth: authFn, firestore: fsFn, storage: () => ({ ref: p => sref(p || '') }), apps: [] };
    localStorage.setItem('wk_lang','ja');
  }, opt);
  return ctx;
}
const NOTES = { data: [{ id:'f1', name:'フォルダ', notes:[
  { id:'a1', name:'ノートA', status:'new', tags:[], updatedAt:1, blocks:[{type:'text',html:'Aの本文'}] },
  { id:'b1', name:'ノートB', status:'new', tags:[], updatedAt:1, blocks:[] } ] }], root: [], updatedAt:'x', savedBy:'other' };
const VIDEOS = { videos:[{id:'v1',title:'A',addedAt:'2026-01-01'}], updatedAt:'x' };
function reset(withNotes){ for (const k of Object.keys(CLOUD)) delete CLOUD[k];
  CLOUD['users/u1/videos.json'] = JSON.parse(JSON.stringify(VIDEOS));
  if (withNotes) CLOUD['users/u1/data/notes'] = JSON.parse(JSON.stringify(NOTES)); }
const cloudNoteNames = () => { const d = CLOUD['users/u1/data/notes']; if (!d) return null;
  const out = []; const walk = arr => (arr || []).forEach(x => { if (x.notes) walk(x.notes); if (x.children) walk(x.children); if (x.blocks) out.push(x.name); });
  walk(d.data); walk(d.root); return out.sort(); };
const localNoteNames = pg => pg.evaluate(() => { const out = []; const walk = arr => (arr || []).forEach(x => { if (x.notes) walk(x.notes); if (x.children) walk(x.children); if (x.blocks) out.push(x.name); });
  walk(window._notesGetData?.()); walk(window._notesGetRoot?.()); return out.sort(); });

console.log('\n── ① 動画の読み込みが遅くても、ノートは先に届く ──');
reset(true);
{ const ctx = await mkCtx({ notesDelay: 300, videosDelay: 6000, notesFail: false });
  const pg = await ctx.newPage(); pg.on('dialog', d => d.accept());
  const t0 = Date.now();
  await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  let tNotes = null;
  for (let i = 0; i < 60; i++) { if ((await localNoteNames(pg)).length >= 2) { tNotes = Date.now() - t0; break; } await pg.waitForTimeout(150); }
  const vNow = await pg.evaluate(() => (window.videos || []).length);
  ck('★ ノートが動画より先に届く（動画は6秒かかる設定）', tNotes != null && tNotes < 5000, `ノート ${tNotes}ms / その時点の動画 ${vNow}本`);
  console.log(`    ノートが届くまで ${tNotes}ms`);
  await ctx.close(); }

console.log('\n── ②③ 届く前にノートを作る ──');
reset(true);
{ const ctx = await mkCtx({ notesDelay: 4000, videosDelay: 200, notesFail: false });
  const pg = await ctx.newPage(); pg.on('dialog', d => d.accept());
  await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await pg.waitForFunction(() => typeof window._notesCreateNote === 'function' && window._currentUserUid?.() === 'u1', null, { timeout: 15000 });
  await pg.evaluate(() => window._notesCreateNote({ name: '届く前に作った' }));
  await pg.waitForTimeout(1500);   // 保存の待ち（0.5秒）より長く
  ck('★ 届く前は、クラウドのノートを上書きしない', JSON.stringify(cloudNoteNames()) === JSON.stringify(['ノートA','ノートB']), JSON.stringify(cloudNoteNames()));
  await pg.waitForTimeout(4500);   // 届く
  ck('★ 届いた後、作ったノートは画面から消えない', (await localNoteNames(pg)).includes('届く前に作った'), JSON.stringify(await localNoteNames(pg)));
  const loc = await localNoteNames(pg);
  ck('★ 届いた後、元のノートも画面にある（A・B）', loc.includes('ノートA') && loc.includes('ノートB'), JSON.stringify(loc));
  await pg.waitForTimeout(1500);
  ck('★ クラウドには元のノート＋作ったノート', JSON.stringify(cloudNoteNames()) === JSON.stringify(['ノートA','ノートB','届く前に作った'].sort()), JSON.stringify(cloudNoteNames()));
  ck('元のノートの中身はそのまま', JSON.stringify(CLOUD['users/u1/data/notes']).includes('Aの本文'));
  await ctx.close(); }

console.log('\n── ④ クラウドにノートが無い人 ──');
reset(false);
{ const ctx = await mkCtx({ notesDelay: 2500, videosDelay: 200, notesFail: false });
  const pg = await ctx.newPage(); pg.on('dialog', d => d.accept());
  await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await pg.waitForFunction(() => typeof window._notesCreateNote === 'function' && window._currentUserUid?.() === 'u1', null, { timeout: 15000 });
  await pg.evaluate(() => window._notesCreateNote({ name: '最初のノート' }));
  await pg.waitForTimeout(4500);
  ck('★ 無いと分かった時点で、作ったノートを送る', JSON.stringify(cloudNoteNames()) === JSON.stringify(['最初のノート']), JSON.stringify(cloudNoteNames()));
  await ctx.close(); }

console.log('\n── ⑤ クラウドを読めなかった ──');
reset(true);
{ const ctx = await mkCtx({ notesDelay: 500, videosDelay: 200, notesFail: true });
  const pg = await ctx.newPage(); pg.on('dialog', d => d.accept());
  await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await pg.waitForFunction(() => typeof window._notesCreateNote === 'function' && window._currentUserUid?.() === 'u1', null, { timeout: 15000 });
  await pg.waitForTimeout(1200);
  await pg.evaluate(() => window._notesCreateNote({ name: '読めないときに作った' }));
  await pg.waitForTimeout(2000);
  ck('★ 読めなかったら送らない（クラウドのノートはそのまま）', JSON.stringify(cloudNoteNames()) === JSON.stringify(['ノートA','ノートB']), JSON.stringify(cloudNoteNames()));
  await ctx.close(); }

console.log('\n── ⑥ ノートの画面でタイトルを直接直す ──');
reset(true);
{ const ctx = await mkCtx({ notesDelay: 200, videosDelay: 200, notesFail: false });
  const pg = await ctx.newPage(); pg.on('dialog', d => d.accept());
  await pg.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await pg.waitForFunction(() => (window._notesGetData?.() || []).length > 0, null, { timeout: 15000 });
  await pg.evaluate(() => document.querySelectorAll('#ob-start,#ob-overlay,.ob-overlay').forEach(e => e.remove()));
  await pg.click('nav >> text=Notes').catch(() => pg.evaluate(() => window.switchTab('notes'))); await pg.waitForTimeout(300);
  await pg.evaluate(() => window._notesOpenNote('a1')); await pg.waitForTimeout(400);
  const t = pg.locator(".n-page-title:visible");
  ck('タイトルは直接書ける（contenteditable・英語表示で訳さない）', await t.getAttribute('contenteditable') === 'true');
  await t.click(); await pg.keyboard.press('Control+a'); await pg.keyboard.type('ノートA 改');
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(1200);
  ck('★ Enter で確定し、ノートの名前が変わる', (await localNoteNames(pg)).includes('ノートA 改'), JSON.stringify(await localNoteNames(pg)));
  ck('★ クラウドにも保存される（ほかのノートはそのまま）', JSON.stringify(cloudNoteNames()) === JSON.stringify(['ノートA 改','ノートB']), JSON.stringify(cloudNoteNames()));
  ck('★ 本文はそのまま', JSON.stringify(CLOUD['users/u1/data/notes']).includes('Aの本文'));
  ck('タイトルに改行が入らない', !(await t.innerHTML()).includes('<br') && !(await t.textContent()).includes('\n'), await t.innerHTML());
  await t.click(); await pg.keyboard.press('Control+a'); await pg.keyboard.press('Backspace'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
  ck('★ 空にして確定すると元の名前に戻る（空の名前は保存しない）', (await t.textContent()) === 'ノートA 改' && (await localNoteNames(pg)).includes('ノートA 改'), await t.textContent());
  await t.click(); await pg.keyboard.press('Control+a'); await pg.keyboard.type('やめる'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(800);
  ck('★ Esc でやめると元の名前のまま', (await t.textContent()) === 'ノートA 改' && !(await localNoteNames(pg)).includes('やめる'), await t.textContent());
  const sb = await pg.evaluate(() => document.body.innerText.includes('ノートA 改'));
  ck('サイドバー・最近にも新しい名前', sb);
  await ctx.close(); }

await b.close(); srv.close();
console.log(fail ? `\n✗ ${fail}件の失敗` : '\n✓ ノートの読み込み 全部通過');
process.exit(fail ? 1 : 0);
