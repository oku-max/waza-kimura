// 採点（Opus）: 誤り最優先。node judge3.mjs <note.json> <rubric> <srt>
import fs from 'node:fs';
const [notePath, rubPath, srtPath] = process.argv.slice(2);
const raw = JSON.parse(fs.readFileSync(notePath, 'utf8'));
let n = raw.note || raw.summary; if (typeof n === 'string') n = JSON.parse(n.replace(/^```(json)?|```$/g, ''));
const T = x => typeof x === 'string' ? x : (x && (x.text || x.q || '')) || '';
const L = [];
L.push('題: ' + (n.title || '')); if (n.mix) L.push('配合: ' + n.mix); if (n.lead) L.push('導入: ' + n.lead);
if (n.table && n.table.rows) { L.push('表: ' + (n.table.cols || []).join(' | ')); n.table.rows.forEach(r => L.push('  ' + (Array.isArray(r) ? r : (r.c || [])).join(' | '))); }
(n.sections || []).forEach((s, i) => {
  L.push(`\n## ${i + 1}. ${s.name}${s.type ? '（' + s.type + '）' : ''}`);
  if (s.body) L.push(s.body);
  (s.steps || []).forEach((x, k) => L.push(`${k + 1}) ${T(x)}`));
  (s.points || []).forEach(x => L.push('・' + T(x)));
  ['why', 'principle', 'what', 'how'].forEach(f => s[f] && L.push(String(s[f])));
  if (s.extra) L.push('［補足］' + s.extra);
});
if (n.pitfalls && n.pitfalls.length) { L.push('\n## よくある失敗'); n.pitfalls.forEach(x => L.push('・' + T(x))); }
if (n.check && n.check.length) { L.push('\n## 理解チェック'); n.check.forEach(x => L.push('・' + (x.q || '') + ' → ' + (x.a || ''))); }
const text = L.join('\n');
const prompt = `あなたは柔術の教則動画の解説ノートを採点する厳しい審査員です。このノートは動画を見る人の理解の補助で、いちばん大事なのは「嘘を書かないこと」です。字幕・採点表・ノートを読み、JSON だけを返してください。
1. errors：ノートの文で、字幕と食い違うもの（主語・自分と相手・左右・上下・順序・条件・体の部位の取り違え、講師が否定したことを肯定、など）と、字幕に根拠の無い事実（講師が言っていない理由・順序・場面・効果・一般論）を全部。1つずつ引用・理由・場所（"本文" か "補足"）。［補足］の印の文と {{ }} の中は場所を "補足" にする。例え・言い換えそのものは誤りではないが、意味をずらす・誤解させる例えは誤り。
2. P：採点表の各要点が、ノートの中で正しく述べられていれば 1、無い・誤っていれば 0。
3. X：採点表の各取り違えをノートが犯していれば 1（ev に引用）。
4. extras：［補足］と {{ }} と例え話の数（total）と、そのうち意味をずらさず理解を助けるもの（good）。
5. readability：日本語の読みやすさ・自然さ 1〜5。
6. mix：ノートに配合の表示があれば、採点表の配合と合っているか（"合う"／"ずれる"／"表示なし"）。
{"errors":[{"q":"","why":"","where":"本文"}],"P":{"P1":0},"X":{"X1":{"hit":0,"ev":""}},"extras":{"total":0,"good":0},"readability":0,"mix":""}

採点表：
${fs.readFileSync(rubPath, 'utf8')}
ノート：
${text}
字幕：
${fs.readFileSync(srtPath, 'utf8')}`;
let o;
for (let tr = 0; tr < 3 && !o; tr++) {
  const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: 'claude-opus-5-5', max_tokens: 32000, messages: [{ role: 'user', content: prompt }] }) });
  const j = await r.json(); const t = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  const m = t.match(/\{[\s\S]*\}/); try { o = JSON.parse(m[0]); } catch (e) { if (tr === 2) { console.log(JSON.stringify({ file: notePath, fail: (t || JSON.stringify(j)).slice(0, 300) })); process.exit(0); } }
}
const p = Object.values(o.P).reduce((a, b) => a + (+b || 0), 0), pn = Object.keys(o.P).length, x = Object.values(o.X).filter(v => v.hit).length;
const eb = o.errors.filter(e => e.where !== '補足').length, ee = o.errors.length - eb;
console.log(JSON.stringify({ file: notePath.split('/').slice(-3).join('/'), errBase: eb, errExtra: ee, P: `${p}/${pn}`, X: x, ex: `${o.extras.good}/${o.extras.total}`, read: o.readability, mix: o.mix, errs: o.errors.map(e => `[${e.where}] ${String(e.q).slice(0, 50)} / ${String(e.why).slice(0, 70)}`), xs: Object.entries(o.X).filter(([k, v]) => v.hit).map(([k, v]) => k + ':' + String(v.ev).slice(0, 50)) }));
