// 音声認識（AssemblyAI）に技の名前の一覧（keyterms_prompt）を渡すこと（v53.239）。
//   node tools/asr-terms-check.mjs
// ① 検索辞書の呼び名が渡る・広すぎる短い英単語（half 等）は入らない・上限 1000語・6単語まで
// ② 向こうが 4xx で断ったら、指定なしで1回だけ頼み直す（字幕が作れなくならない）
// ③ 頼み直しても失敗なら今までどおり失敗を返す
// ④ 語が無ければ今までと同じ1回だけの頼み方
// ⑤ 状態の確認で、実際に書き起こしたモデルを返す
// ⑥ 画面（vpanel.js）が SEARCH_DICT を渡し、モデルをコンソールに出す
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, '_worker' + '.js'), 'utf8');
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'asr-terms-')), 'w.mjs');
fs.writeFileSync(tmp, src + '\nexport { handleAsrStart as __start, handleAsrStatus as __status, _asrTerms as __terms, _asrTitleTerms as __title };\n');
let fail = 0;
const ck = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('    ', JSON.stringify(info).slice(0, 600)); } };

// 検索辞書を本物から読む
globalThis.window = {};
const tm = fs.readFileSync(path.join(ROOT, 'js/tag-master.js'), 'utf8');
const SD = (0, eval)('(' + tm.slice(tm.indexOf('const SEARCH_DICT = [') + 'const SEARCH_DICT = '.length, tm.indexOf('window.SEARCH_DICT = SEARCH_DICT')).trim().replace(/;$/, '') + ')');
const ALL = [].concat(...SD);

let posts = [], plan = [];
globalThis.fetch = async (url, o) => {
  const u = String(url);
  if (u.includes('/transcript/') ) {
    return new Response(JSON.stringify({ status: 'completed', audio_duration: 60, language_code: 'ja', speech_model_used: 'universal-x' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  posts.push(JSON.parse(o.body));
  const st = plan.shift() ?? 200;
  const body = st === 200 ? { id: 'tr1', status: 'queued' } : { error: 'keyterms_prompt is not supported' };
  return new Response(JSON.stringify(body), { status: st, headers: { 'Content-Type': 'application/json' } });
};
const W = await import(pathToFileURL(tmp).href);
const env = { ASSEMBLYAI_API_KEY: 'k' };
const start = async (b) => { const r = await W.__start(new Request('https://x/api/asr-start', { method: 'POST', body: JSON.stringify(b) }), env); return { status: r.status, d: await r.json() }; };

console.log('① 渡す語');
const t = W.__terms(ALL);
ck('検索辞書の呼び名が入る（デラヒーバ・de la riva・ニーシールド）', ['デラヒーバ', 'de la riva', 'ニーシールド'].every(x => t.includes(x)), t.slice(0, 20));
ck('広すぎる短い英単語・略語は入らない（half・open・dlr・rdlr）', !['half', 'open', 'dlr', 'rdlr'].some(x => t.includes(x)));
ck('同じ語を2回入れない（大文字小文字も）', new Set(t.map(x => x.toLowerCase())).size === t.length);
const cost = a => a.reduce((n, x) => { const j = x.replace(/[\x20-\x7e]/g, '').length; return n + j + (x.length - j) / 3.5 + 1; }, 0);
const many = W.__terms(Array.from({ length: 1500 }, (_, i) => 'guard term ' + i));
ck('見積もり 1500 トークン以内に収める（向こうの上限 2672・v53.239 は 2681 で失敗）', cost(many) <= 1500 && cost(t) <= 1500 && many.length > 0, { n: many.length, c: cost(many), dict: cost(t) });
ck('並びの先頭から入れる（日本語の名前を先に渡せば先に入る）', W.__terms(['デラヒーバ', 'de la riva'])[0] === 'デラヒーバ');
ck('7単語以上は入らない', W.__terms(['a b c d e f g']).length === 0 && W.__terms(['one two three four five six']).length === 1);
ck('配列でなければ空', W.__terms('x').length === 0 && W.__terms(null).length === 0);
console.log('    渡す語の数:', t.length, '/ 辞書', ALL.length);

console.log('② 受け付けられたとき');
posts = []; plan = [200];
let r = await start({ fileId: 'f', token: 'tk', langCode: null, terms: ALL });
ck('1回だけ頼む・keyterms_prompt が入る', posts.length === 1 && Array.isArray(posts[0].keyterms_prompt) && posts[0].keyterms_prompt.length === t.length, posts.length);
ck('言語の自動判定は今までどおり', posts[0].language_detection === true && !posts[0].language_code);
ck('返事に渡した語の数', r.status === 200 && r.d.id === 'tr1' && r.d.kt === t.length && r.d.ktDropped == null, r.d);

console.log('③ 4xx で断られたとき');
posts = []; plan = [400, 200];
r = await start({ fileId: 'f', token: 'tk', langCode: 'en', terms: ALL });
ck('指定なしで1回だけ頼み直す（語も説明も外す）', posts.length === 2 && posts[0].keyterms_prompt && posts[0].prompt && !('keyterms_prompt' in posts[1]) && !('prompt' in posts[1]) && posts[1].language_code === 'en', posts.map(p => Object.keys(p)));
ck('字幕の依頼はできる・断られたことを返す', r.status === 200 && r.d.id === 'tr1' && r.d.kt === 0 && /not supported/.test(r.d.ktDropped || ''), r.d);
posts = []; plan = [400, 400];
r = await start({ fileId: 'f', token: 'tk', terms: ALL });
ck('頼み直しも失敗なら失敗を返す（3回目は頼まない）', posts.length === 2 && r.status === 502, { n: posts.length, s: r.status });
posts = []; plan = [500];
r = await start({ fileId: 'f', token: 'tk', terms: ALL });
ck('5xx は頼み直さない（向こうの障害）', posts.length === 1 && r.status === 502);

console.log('④ 題名の語と音声の説明（v53.242）');
posts = []; plan = [200];
r = await start({ fileId: 'f', token: 'tk', title: '4.07_Seated Guard Kuzushi_ 2 on 1 Wrist' });
ck('題名の語を渡す（番号は捨て、英語は語のまとまりのまま）', JSON.stringify(posts[0].keyterms_prompt) === JSON.stringify(['Seated Guard Kuzushi', '2 on 1 Wrist']), posts[0].keyterms_prompt);
ck('音声の説明1文を渡す・言語は自動判定のまま', /jiu-jitsu/.test(posts[0].prompt || '') && posts[0].language_detection === true && r.d.prompt === true && r.d.kt === 2, posts[0]);
const TT = [
  ['08-Quick3 ハイポスチャー vs ダブルグリップ', ['ハイポスチャー', 'ダブルグリップ']],
  ['05-Quick3. ウエイター→ニーロックスイープ、Xガードトランジション', ['ウエイター', 'ニーロックスイープ', 'Xガードトランジション']],
  ['28-Quick2. ウィンドミル式パスガード vs ディープハーフ .mp4', ['ウィンドミル式パスガード', 'ディープハーフ']],
  ['4.09_Recumbent Guard Kuzushi_ Inside Hook Stomp', ['Recumbent Guard Kuzushi', 'Inside Hook Stomp']],
  // 末尾の番号を外す（v53.299。「K GUARD-1」を渡すと字幕に「K guard-1」が出た）
  ['K GUARD-1.mp4', ['K GUARD']],
  ['Adam Wardzinski - Closed Guard Reintroduced 01.mp4', ['Adam Wardzinski - Closed Guard Reintroduced']],
];
for (const [ti, want] of TT) ck('題名 ' + ti, JSON.stringify(W.__terms(W.__title(ti))) === JSON.stringify(want), W.__terms(W.__title(ti)));
posts = []; plan = [200];
r = await start({ fileId: 'f', token: 'tk' });
ck('題名が無くても説明は渡す（語は無し）', posts.length === 1 && !('keyterms_prompt' in posts[0]) && posts[0].prompt && r.d.kt === 0);
posts = []; plan = [200];
r = await start({ fileId: 'f', token: 'tk', title: '08-Quick2 スピニングアームスロー', plain: true });
ck('plain:true なら今までと同じ頼み方（語も説明も無し・1回）', posts.length === 1 && !('keyterms_prompt' in posts[0]) && !('prompt' in posts[0]) && r.d.kt === 0 && r.d.prompt === false, posts[0]);

console.log('⑤ 状態の確認');
const s = await (await W.__status(new Request('https://x/api/asr-status?id=tr1'), env)).json();
ck('実際のモデルを返す', s.model === 'universal-x' && s.lang === 'ja', s);

console.log('⑥ 画面');
const vp = fs.readFileSync(path.join(ROOT, 'js/vpanel.js'), 'utf8');
ck('画面は技の名前を渡さない（v53.240 で戻した: AssemblyAI の頼み方の上限 2672 トークンを超えて書き起こしが失敗した）', !/terms:\s*\[\]\.concat\(\.\.\.\(window\.SEARCH_DICT/.test(vp));
ck('モデルと語の数をコンソールに出す', /\[asr\] 書き起こし: モデル/.test(vp));
ck('画面は動画の名前を渡す', /title:\s*base,\s*plain/.test(vp));
ck('手がかりを付けた書き起こしが途中で失敗したら、付けずに1回だけ頼み直す（v53.240 の失敗の形）',
  /attempt < 2/.test(vp) && /st\.status === 'error' && !plain && \(startD\.kt \|\| startD\.prompt\)/.test(vp));

console.log(fail ? `\n✗ ${fail} 件` : '\n✓ 全部通りました');
process.exit(fail ? 1 : 0);
