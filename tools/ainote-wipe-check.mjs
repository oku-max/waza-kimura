// 古い「解説」の保存データを消す処理（2026-12-15・js/vp-ainote.js の wkAiNoteWipeOld）。
// 偽の Firestore で: ainote_*・ainoteimg_*・ainoteIndex だけ消え、ほかの文書（videos・settings・drills・ainote で始まらない名前）は残る／
// オーナーでなければ何もしない／2回目は何もしない（印）／途中で失敗したら印を付けない
import fs from 'fs'; import vm from 'vm';
let fail = 0; const ck = (n, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok ? '' : '  ' + JSON.stringify(d))); if (!ok) fail++; };
const src = fs.readFileSync(new URL('../js/vp-ainote.js', import.meta.url), 'utf8');
function run({ owner = true, failCommit = false, docs }) {
  const store = new Map(docs.map(x => [x, { a: 1 }]));
  const ls = new Map();
  const col = { doc: id => ({ id, get: async () => ({ exists: store.has(id) }) }),
    where(_, op1, v1) { return { where(__, op2, v2) { return { get: async () => { const out = []; for (const k of store.keys()) if (k >= v1 && k < v2) out.push({ id: k }); return { forEach: f => out.forEach(f) }; } }; } }; } };
  const fs_ = () => ({ collection: () => ({ doc: () => ({ collection: () => col }) }), batch: () => { const del = []; return { delete: r => del.push(r.id), commit: async () => { if (failCommit) throw new Error('x'); del.forEach(id => store.delete(id)); } }; } });
  fs_.FieldPath = { documentId: () => '__id__' };
  const win = { _firebaseCurrentUser: () => ({ uid: 'U1' }), wkIsOwner: () => owner, videos: [] };
  const ctx = { window: win, firebase: { firestore: fs_ }, localStorage: { getItem: k => ls.get(k) || null, setItem: (k, v) => ls.set(k, v) },
    document: { getElementById: () => null, addEventListener() {}, querySelectorAll: () => [], head: { appendChild() {} }, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }) },
    setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, console: { log() {}, warn() {} }, navigator: {}, location: { search: '' } };
  ctx.window.firebase = ctx.firebase; ctx.window.document = ctx.document;
  vm.createContext(ctx); vm.runInContext(src, ctx);
  return { store, ls, wipe: win.wkAiNoteWipeOld };
}
const DOCS = ['ainote_abc', 'ainote_gd-1_x', 'ainoteimg_abc_r0_100_0_5', 'ainoteIndex', 'videos', 'settings', 'drills', 'cvFilters', 'ainoteX', 'ytsub_abc', 'murmurs'];
{ const r = run({ docs: DOCS }); await r.wipe();
  ck('① ainote_*・ainoteimg_*・ainoteIndex だけ消える', ['ainote_abc', 'ainote_gd-1_x', 'ainoteimg_abc_r0_100_0_5', 'ainoteIndex'].every(x => !r.store.has(x)), [...r.store.keys()]);
  ck('① ほかの文書は1つも消えない', ['videos', 'settings', 'drills', 'cvFilters', 'ainoteX', 'ytsub_abc', 'murmurs'].every(x => r.store.has(x)), [...r.store.keys()]);
  ck('② 終わったらこの端末に印', !!r.ls.get('wk_ainoteWiped_U1'));
  r.store.set('ainote_new', {}); await r.wipe();
  ck('② 印があれば2回目は何もしない', r.store.has('ainote_new')); }
{ const r = run({ owner: false, docs: DOCS }); await r.wipe();
  ck('③ オーナーでなければ何も消さない', r.store.size === DOCS.length && !r.ls.size); }
{ const r = run({ failCommit: true, docs: DOCS }); let threw = false; try { await r.wipe(); } catch (_) { threw = true; }
  ck('④ 消せなかったら印を付けない（次の起動でもう一度）', threw && !r.ls.get('wk_ainoteWiped_U1')); }
console.log(fail ? `\n✗ ${fail}件` : '\n✓ すべて通りました'); process.exit(fail ? 1 : 0);
