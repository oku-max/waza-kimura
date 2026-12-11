// 試し5の採点（Opus）: 前の採点 judge3.mjs と同じ物差し（字幕との食い違い・採点表の要点 P・取り違え X・補足・読みやすさ）に、
// 「誰が動いたか（講師と受けの人）の取り違え」と「見出しと中身の不一致」の欄を足したもの。
//   node tools/ainote-lab5-judge.mjs <note.json> <字幕.srt> [採点表.txt]
//   出力: note.json と同じ場所に judge.json。LAB5_MOCK=1 なら AI を呼ばず偽の採点。
import fs from 'node:fs';
import path from 'node:path';
const [notePath, srtPath, rubPath] = process.argv.slice(2);
if (!notePath || !srtPath) { console.log('使い方: node tools/ainote-lab5-judge.mjs <note.json> <字幕.srt> [採点表.txt]'); process.exit(1); }
const MOCK = process.env.LAB5_MOCK === '1';
const raw = JSON.parse(fs.readFileSync(notePath, 'utf8'));
const n = raw.note;
const L = [];
L.push('題: ' + (n.title || '')); if (n.lead) L.push('導入: ' + n.lead);
if (n.table && n.table.rows) { L.push('表: ' + (n.table.cols || []).join(' | ')); n.table.rows.forEach(r => L.push('  ' + (Array.isArray(r) ? r : (r.c || [])).join(' | '))); }
(n.sections || []).forEach((s, i) => {
  L.push(`\n## ${i + 1}. ${s.name}`);
  (s.scene || []).forEach(x => L.push(x));
  if (s.body) L.push(s.body);
  (s.clips || []).forEach(c => L.push(`［札］${c[0]}–${c[1]} ${c[2] || ''}`));
});
if (n.pitfalls && n.pitfalls.length) { L.push('\n## よくある失敗'); n.pitfalls.forEach(x => L.push('・' + x)); }
if (n.check && n.check.length) { L.push('\n## 理解チェック'); n.check.forEach(x => L.push('・' + (x.q || '') + ' → ' + (x.a || ''))); }
const text = L.join('\n');
const rubric = rubPath ? fs.readFileSync(rubPath, 'utf8') : '';
const prompt = `あなたは柔術の教則動画の解説ノートを採点する厳しい審査員です。このノートは動画を見る人の理解の補助で、いちばん大事なのは「嘘を書かないこと」です。字幕${rubric ? '・採点表' : ''}・ノートを読み、JSON だけを返してください。
ノートの主語は「講師」（説明している人。字幕の I・私・僕）と「受けの人」（技を受ける相手。字幕の he・she・相手・受け）の2つで書かれています。「この場面：…」の行は映像から取った上下で、主語ではありません。
1. errors：ノートの文で、字幕と食い違うもの（主語・講師と受けの人・左右・上下・順序・条件・体の部位の取り違え、講師が否定したことを肯定、など）と、字幕に根拠の無い事実（講師が言っていない理由・順序・場面・効果・一般論）を全部。1つずつ引用・理由・場所（"本文" か "補足"）。{{ }} の中は場所を "補足" にする。例え・言い換えそのものは誤りではないが、意味をずらす・誤解させる例えは誤り。
2. swaps：errors のうち「誰が動いたか（講師と受けの人）の取り違え」だけを、引用と字幕の根拠つきで別に全部挙げる。
3. heads：見出し（## の行）がそのパートの本文の中身と合っていないパートを、見出しと理由つきで全部挙げる（合っていれば空）。
${rubric ? '4. P：採点表の各要点が、ノートの中で正しく述べられていれば 1、無い・誤っていれば 0。\n5. X：採点表の各取り違えをノートが犯していれば 1（ev に引用）。\n' : '4. P と X：採点表が無いので空の {} を返す。\n'}6. extras：{{ }} と例え話の数（total）と、そのうち意味をずらさず理解を助けるもの（good）。
7. readability：日本語の読みやすさ・自然さ 1〜5。
{"errors":[{"q":"","why":"","where":"本文"}],"swaps":[{"q":"","why":""}],"heads":[{"name":"","why":""}],"P":{"P1":0},"X":{"X1":{"hit":0,"ev":""}},"extras":{"total":0,"good":0},"readability":0}
${rubric ? '\n採点表：\n' + rubric : ''}
ノート：
${text}
字幕：
${fs.readFileSync(srtPath, 'utf8')}`;
let o = null, usage = null;
if (MOCK) o = { errors: [{ q: 'x', why: 'y', where: '本文' }], swaps: [], heads: [], P: rubric ? { P1: 1, P2: 0 } : {}, X: rubric ? { X1: { hit: 0, ev: '' } } : {}, extras: { total: 1, good: 1 }, readability: 4 };
for (let tr = 0; tr < 3 && !o; tr++) {
  const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: 'claude-opus-5-5', max_tokens: 32000, messages: [{ role: 'user', content: prompt }] }) });
  const j = await r.json(); usage = j.usage || null; const t = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  const m = t.match(/\{[\s\S]*\}/); try { o = JSON.parse(m[0]); } catch (e) { if (tr === 2) { fs.writeFileSync(path.join(path.dirname(notePath), 'judge.json'), JSON.stringify({ fail: (t || JSON.stringify(j)).slice(0, 2000) }, null, 1)); console.log('採点を読めませんでした'); process.exit(0); } }
}
const P = o.P || {}, X = o.X || {};
const p = Object.values(P).reduce((a, b) => a + (+b || 0), 0), pn = Object.keys(P).length, x = Object.values(X).filter(v => v && v.hit).length;
const errs = Array.isArray(o.errors) ? o.errors : [];
const eb = errs.filter(e => e.where !== '補足').length, ee = errs.length - eb;
const sum = { errBase: eb, errExtra: ee, swaps: (o.swaps || []).length, heads: (o.heads || []).length, P: pn ? `${p}/${pn}` : '採点表なし', X: pn ? x : '採点表なし', extras: o.extras || null, readability: o.readability || 0,
  cost: usage ? ((usage.input_tokens || 0) * 15 + (usage.output_tokens || 0) * 75) / 1e6 : 0 };
fs.writeFileSync(path.join(path.dirname(notePath), 'judge.json'), JSON.stringify({ model: 'claude-opus-5-5', usage, sum, judge: o }, null, 1));
console.log(JSON.stringify({ file: notePath.split('/').slice(-3).join('/'), ...sum }));
