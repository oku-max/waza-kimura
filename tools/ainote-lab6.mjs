// 解説ノートの試し6・作り方 E（2026-12-12）: AI に文章を書かせない。
//   オーナーの目標「Haiku だけ・嘘は動画5分あたり1個以下・中身は薄くてよい（何があるか分かって、好きな所に飛べて、要点が文字になっていれば十分）」。
//   試し5 の追跡で、間違いは「AI が書いた文の数」にほぼ比例し、点検の段が直すときにも入っていた。だから AI が自由に書く場所を無くす。
//   ① 選ぶ（Haiku・1回）: 字幕を文ごとに番号を付けて渡し、パートの区切り・見出し・要点にする文の番号だけを返させる。文は書かせない。
//   ② 訳す（Haiku・パートごとに同時に）: 選んだ文だけを、足さず・削らず日本語にする（日本語の字幕なら誤字と言い淀みを直すだけ）。
//   点検の段は無い（試し5 で点検が直すときに入れた間違いが 38個中 13個あったため）。
//   node tools/ainote-lab6.mjs <字幕.srt> <出力ディレクトリ> [--name 動画名]
//   ANTHROPIC_API_KEY が要る。LAB6_MOCK=1 なら偽の返事で流れだけ（料金なし）。アプリのデータには何も書かない。
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = { name: '' }; const pos = [];
for (let i = 0; i < args.length; i++) { if (args[i] === '--name') opt.name = args[++i] || ''; else pos.push(args[i]); }
const [srtPath, outDir] = pos;
if (!srtPath || !outDir) { console.log('使い方: node tools/ainote-lab6.mjs <字幕.srt> <出力ディレクトリ> [--name 動画名]'); process.exit(1); }
const MOCK = process.env.LAB6_MOCK === '1';
const KEY = process.env.ANTHROPIC_API_KEY;
if (!KEY && !MOCK && !process.env.LAB6_REPLAY) { console.log('ANTHROPIC_API_KEY がありません'); process.exit(1); }
const MODEL = 'claude-haiku-5-5';
const price = inT => inT > 100000 ? { in: 0.5, out: 2.5 } : { in: 0.10, out: 0.50 };

// ── 字幕 → 文（字幕の1行は文の途中で切れているので、文の終わりまでつなぐ） ──
const fmt = s => { s = Math.floor(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const squeeze = t => String(t).replace(/([^\x00-\x7F])\s+(?=[^\x00-\x7F])/g, '$1');
const cues = fs.readFileSync(srtPath, 'utf8').replace(/\r/g, '').split(/\n\n+/).map(b => {
  const L = b.trim().split('\n'); const i = L.findIndex(l => /-->/.test(l)); if (i < 0) return null;
  const m = L[i].match(/(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)/); if (!m) return null;
  return { t: (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]), e: (+m[5]) * 3600 + (+m[6]) * 60 + (+m[7]), text: squeeze(L.slice(i + 1).join(' ').trim()) };
}).filter(c => c && c.text);
if (!cues.length) { console.log('字幕を読めませんでした'); process.exit(1); }
const JA = cues.filter(c => /[ぁ-んァ-ヶ一-龠]/.test(c.text)).length > cues.length / 2;
const sents = [];

{ // 字幕の行を文の終わり（. ? ! 。 ？ ！）で切り直す。切れ目の無い長い話は、字幕の行の切れ目で区切る
  const END = JA ? /(?<=[。？！])/ : /(?<=[.?!]["”)]?)\s+/;
  const pieces = cues.flatMap(c => { const ps = c.text.split(END).map(x => x.trim()).filter(Boolean); return ps.map((x, i) => ({ t: c.t, e: c.e, text: x, end: i < ps.length - 1 || /[.?!。？！]["”)」』]?$/.test(x) })); });
  const CAP = JA ? 70 : 240;
  let cur = null;
  for (const p of pieces) {
    if (!cur) cur = { t: p.t, e: p.e, text: '' };
    cur.text += (cur.text && !JA ? ' ' : '') + p.text; cur.e = p.e;
    if (p.end || cur.text.length > CAP) { sents.push(cur); cur = null; }
  }
  if (cur) sents.push(cur);
  sents.forEach(s => { s.text = squeeze(s.text); }); }
const S = (a, b) => sents.slice(a - 1, b).map((s, k) => `${a + k}. [${fmt(s.t)}] ${s.text}`).join('\n');
const ALL = S(1, sents.length);
const dur = cues[cues.length - 1].e - cues[0].t;

const GLOSS = fs.existsSync(new URL('../docs/ainote-trial-2026-12-11/用語カタカナ.txt', import.meta.url)) ? fs.readFileSync(new URL('../docs/ainote-trial-2026-12-11/用語カタカナ.txt', import.meta.url), 'utf8').split('\n').filter(l => l && !l.startsWith('#')).join('\n') : '';

// ── 頼み方 ──
const nMax = Math.max(2, Math.min(8, Math.round(dur / 90)));
const PICK = () => `下は柔術の教則動画の字幕を、文ごとに番号を付けたものです。動画の目次を作ります。あなたは文を書きません。番号を選ぶだけです。
・parts：動画を、話のまとまりごとに最大${nMax}個のパートに区切る。from・to はそのパートの最初と最後の文の番号。パートは番号の順に並べ、重ねない。あいさつ・宣伝・雑談だけの所はどのパートにも入れなくてよい。
・head：そのパートで扱っている技・場面・動きの名前を、15字までの名詞で（例：「ニースライスの入り方」「襟の握り方」）。そのパートの字幕に出てくる言葉だけで作る。やり方・理由・良し悪しは書かない（「〜する」「〜が大事」にしない）。${JA ? '' : '日本語で書く。柔術の用語は訳さず下の一覧のカタカナにする。'}
・points：そのパートで講師が言っている大事なこと（やり方の1手順・原則・注意・例外）を、2〜5個。1つの point は [最初の番号, 最後の番号] で、1〜3個の続いた文。その文だけを読んで意味が通るものを選ぶ（「これ」「そこ」だけで何のことか分からない文は避ける）。
・番号は上の一覧にあるものだけ。出力は JSON のみ：{"parts":[{"from":1,"to":12,"head":"","points":[[3,4],[8,8]]}]}
${JA ? '' : `\n柔術の用語のカタカナ：\n${GLOSS}\n`}
字幕：
${ALL}`;
const TR = b => JA ? `下は柔術の教則動画の日本語字幕（音声認識）から選んだ文です。各項目を、読みやすい日本語の1〜2文に整えてください。
・やってよいのは、音声認識の誤字を直す（技名・用語は文脈で確かに分かるときだけ）・言い淀み（えー・あの・まあ）と言い直しを落とす・話し言葉を書き言葉にする、だけ。
・語を足さない。理由・主語・条件・場面を補わない。程度（〜が多い・〜こともある）を言い切りに変えない。意味が取れなければ ja を "" にする。
・前後の文は、何の話かをつかむためだけに読む。訳すのは「対象」の文だけ。
出力は JSON のみ：{"v":[{"id":"","ja":""}]}

${b}` : `下は柔術の教則動画の英語字幕から選んだ文です。各項目の「対象」の文を、日本語の1〜2文に訳してください。
・対象の文にあることだけを訳す。語を足さない。理由・条件・場面を補わない。程度（often・usually・might・can・if）を落として言い切りにしない。否定・左右・上下・順序・体の部位は原文のとおり。
・主語は原文にあるときだけ書く。I・me・my は「講師」、he・she・名前で呼ばれた人は「受けの人」。you（視聴者への指示）は主語を書かず「〜する」で終える。誰のことか原文から分からなければ主語を書かない。
・柔術の用語は訳さず下の一覧のカタカナにする。一覧に無い技・動きの名前も、カタカナにするだけで意味を説明しない。
・やさしい言葉・です・ます調にしない（「〜する」「〜しない」の言い切り）。言い淀み（uh・um・you know・like）は落とす。
・前後の文は、何の話かをつかむためだけに読む。訳すのは「対象」の文だけ。意味が取れなければ ja を "" にする。
出力は JSON のみ：{"v":[{"id":"","ja":""}]}

柔術の用語のカタカナ：
${GLOSS}

${b}`;

// ── JSON を読む・Claude を呼ぶ（試し5 と同じ） ──
function jsonBalance(t) { const st = []; let out = '', inS = false, esc = false;
  for (const ch of t) { if (inS) { out += ch; if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inS = false; continue; }
    if (ch === '"') { inS = true; out += ch; continue; } if (ch === '{' || ch === '[') { st.push(ch); out += ch; continue; }
    if (ch === '}' || ch === ']') { const want = ch === '}' ? '{' : '['; if (!st.includes(want)) continue; while (st.length && st[st.length - 1] !== want) out += st.pop() === '{' ? '}' : ']'; st.pop(); out += ch; continue; } out += ch; }
  while (st.length) out += st.pop() === '{' ? '}' : ']'; return out; }
function aiJson(s) { const t = String(s || '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t); } catch (_) {} const m = t.match(/[\[{][\s\S]*[\]}]/); if (m) { try { return JSON.parse(m[0]); } catch (_) {} }
  try { return JSON.parse(jsonBalance(m ? m[0] : t)); } catch (_) {} return null; }
const log = []; let cost = 0, inTok = 0, outTok = 0;
const REPLAY = process.env.LAB6_REPLAY ? JSON.parse(fs.readFileSync(process.env.LAB6_REPLAY, 'utf8')) : null;
async function CG(prompt, effort, label) {
  if (REPLAY) { const o = label === '選ぶ' ? REPLAY.pick : REPLAY.trs[+label.replace(/\D/g, '') - 1]; return { text: JSON.stringify(o), inT: 0, outT: 0, cost: 0 }; }
  if (MOCK) return mock(prompt);
  const body = { model: MODEL, max_tokens: 64000, stream: true, messages: [{ role: 'user', content: prompt }], output_config: { effort } };
  const headers = { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' };
  for (let tr = 0; ; tr++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body) });
    if (!res.ok) { const d = (await res.text()).slice(0, 300); if ((res.status === 429 || res.status >= 500) && tr < 4) { await new Promise(r => setTimeout(r, 4000 * (tr + 1))); continue; } return { error: 'HTTP ' + res.status + ' ' + d }; }
    let out = '', inT = 0, outT = 0, buf = ''; const dec = new TextDecoder(), rd = res.body.getReader();
    const take = l => { if (!l.startsWith('data:')) return; let j; try { j = JSON.parse(l.slice(5)); } catch (_) { return; }
      if (j.type === 'message_start') inT = j.message.usage.input_tokens; else if (j.type === 'content_block_delta' && j.delta.type === 'text_delta') out += j.delta.text; else if (j.type === 'message_delta' && j.usage) outT = j.usage.output_tokens; };
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } }
    const p = price(inT); return { text: out, inT, outT, cost: (inT * p.in + outT * p.out) / 1e6 };
  }
}
async function ask(label, prompt, effort) {
  const t0 = Date.now();
  for (let tr = 0; tr < 2; tr++) {
    const r = await CG(prompt, effort, label);
    cost += r.cost || 0; inTok += r.inT || 0; outTok += r.outT || 0;
    log.push({ step: label, model: MODEL, effort, sec: Math.round((Date.now() - t0) / 10) / 100, in: r.inT || 0, out: r.outT || 0, cost: r.cost || 0, err: r.error || '' });
    if (r.error) throw new Error(label + ': ' + r.error);
    const j = aiJson(r.text); if (j) return j;
    fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, `raw-${label}-${tr + 1}.txt`), String(r.text || ''));
  }
  throw new Error(label + ': JSON が読めない');
}

// ── ① 選ぶ ──
const T0 = Date.now();
const pick = await ask('選ぶ', PICK(), 'medium');
const N = sents.length, ok = n => Number.isInteger(n) && n >= 1 && n <= N;
let lastTo = 0;
const parts = (Array.isArray(pick.parts) ? pick.parts : []).map(p => ({ from: +p.from, to: +p.to, head: String(p.head || '').trim().slice(0, 20),
  points: (Array.isArray(p.points) ? p.points : []).map(x => Array.isArray(x) ? [+x[0], +(x[1] ?? x[0])] : [+x, +x]) }))
  .filter(p => ok(p.from) && ok(p.to) && p.to >= p.from)
  .sort((a, b) => a.from - b.from)
  .filter(p => { if (p.from <= lastTo) return false; lastTo = p.to; return true; })   // 重なったパートは捨てる
  .map(p => Object.assign(p, { points: p.points.filter(([a, b]) => ok(a) && ok(b) && b >= a && b - a <= 3 && a >= p.from && b <= p.to) }))  // パートの外・長すぎる point は捨てる
  .filter(p => p.points.length);
if (!parts.length) throw new Error('パートを選べませんでした');
const tPick = (Date.now() - T0) / 1000;

// ── ② 訳す（パートごとに同時に） ──
const done = await Promise.all(parts.map(async (p, k) => {
  const items = p.points.map(([a, b], i) => `【p${i + 1}】\n前後：\n${S(Math.max(1, a - 2), a - 1)}\n対象：\n${S(a, b)}\n前後：\n${S(b + 1, Math.min(N, b + 2))}`).join('\n\n');
  let v; try { v = await ask('訳す' + (k + 1), TR(items), 'medium'); } catch (e) { v = { v: [], err: e.message }; }
  // 返事の id の書き方は揺れる（p1・p1-3・文の番号 6 など）。id の中の数を見て、それが入る要点に当てる。
  //   ・文の番号（要点の範囲に入る数）なら、その要点に足す（1つの要点が2文なら2つの訳をつなぐ）
  //   ・p の番号なら、その要点に当てる
  const arr = Array.isArray(v.v) ? v.v : Array.isArray(v) ? v : Array.isArray(v.items) ? v.items : [];
  const got = p.points.map(() => []);
  arr.forEach((x, k) => { const ja = String(x && (x.ja ?? x.text ?? '') || '').trim(); if (!ja) return;
    const id = String(x && (x.id ?? x.p ?? '')); const nums = (id.match(/\d+/g) || []).map(Number);
    let i = -1;
    for (const n of nums.slice().reverse()) { i = p.points.findIndex(([a, b]) => n >= a && n <= b); if (i >= 0) break; }
    if (i < 0 && /^\s*[【\[]?p/i.test(id) && nums.length) i = nums[0] - 1;
    if (i < 0 && arr.length === p.points.length) i = k;
    if (i >= 0 && i < got.length && !got[i].includes(ja)) got[i].push(ja); });
  const m = new Map(got.map((g, i) => ['p' + (i + 1), g.join('')]));
  const pts = p.points.map(([a, b], i) => ({ t: fmt(sents[a - 1].t), e: fmt(sents[b - 1].e), ja: m.get('p' + (i + 1)) || '', src: sents.slice(a - 1, b).map(s => s.text).join(' ') })).filter(x => x.ja);
  return { name: p.head, t: fmt(sents[p.from - 1].t), e: fmt(sents[p.to - 1].e), points: pts, err: v.err || '', raw: v };
}));
const sections = done.filter(s => s.points.length).map(s => ({ name: s.name, body: s.points.map(x => `・${x.ja}（${x.t}）`).join('\n'), clips: [[s.t, s.e, s.name]], points: s.points, err: s.err }));
const wall = (Date.now() - T0) / 1000;
const note = { title: opt.name || '', lead: '', table: null, sections, pitfalls: [], check: [] };
const stats = { tier: 'E', sec: Math.round(wall), cost, inTok, outTok, nSents: N, nParts: sections.length, nPoints: sections.reduce((n, s) => n + s.points.length, 0),
  steps: [{ step: '選ぶ', sec: Math.round(tPick) }, { step: '訳す', sec: Math.round(wall - tPick) }] };
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'note.json'), JSON.stringify({ name: opt.name || path.basename(srtPath).replace(/\.[a-z]{2}\.srt$|\.srt$/i, ''), tier: 'E', models: { pick: [MODEL, 'medium'], tr: [MODEL, 'medium'] }, note, pick, trs: done.map(d => d.raw), log, stats }, null, 1));
// 人が読む用（見出し・時刻・要点・その下に元の字幕）
const md = [`# ${opt.name || ''}（作り方 E・${fmt(wall)}・$${cost.toFixed(4)}）`, ...sections.map(s => [`\n## ${s.name}（${s.clips[0][0]}–${s.clips[0][1]}）`, ...s.points.map(x => `- ${x.ja}（${x.t}）\n  - 元: ${x.src}`)].join('\n'))].join('\n');
fs.writeFileSync(path.join(outDir, 'note.md'), md + '\n');
console.log(`E: ${fmt(wall)}・入力 ${inTok}・出力 ${outTok}・$${cost.toFixed(4)}・文 ${N}・パート ${sections.length}・要点 ${stats.nPoints}`);

// ── 偽の返事（LAB6_MOCK=1） ──
function mock(prompt) {
  const J = o => ({ text: JSON.stringify(o), inT: 1000, outT: 100, cost: 0 });
  if (prompt.startsWith('下は柔術の教則動画の字幕を')) { const n = sents.length, k = Math.min(3, n); const sz = Math.floor(n / k);
    return J({ parts: Array.from({ length: k }, (_, i) => ({ from: i * sz + 1, to: i === k - 1 ? n : (i + 1) * sz, head: '見出し' + (i + 1), points: [[i * sz + 1, i * sz + 1], [i * sz + 2, i * sz + 3], [999, 999]] })) }); }
  const ids = [...prompt.matchAll(/【(p\d+)】/g)].map(m => m[1]);
  return J({ v: ids.map(id => ({ id, ja: '訳した文（' + id + '）' })) });
}
