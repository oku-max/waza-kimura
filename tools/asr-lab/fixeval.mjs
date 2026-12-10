// 音声認識の字幕を Claude に「明らかな聞き間違いだけ」直させ、正解と比べるための試し。
// 字幕の行は短く切れているので、文（。で区切る）にまとめてから渡す。直しは {i, from, to} で受け取り、
// その文の中に from があるときだけ置き換える（行の時刻には触らない＝作りは変えない）。
// 使い方: ANTHROPIC_API_KEY=… node tools/asr-lab/fixeval.mjs <by.json> <設定名,…> [モデル] > by_fix.json
//   by.json … { 音声id: { 設定名: { text } } }。出力は同じ形で、設定名に "+fix" を付けたもの。
import fs from 'node:fs';
const [byF, cfgArg, model = 'claude-haiku-5-5'] = process.argv.slice(2);
const KEY = process.env.ANTHROPIC_API_KEY; // 鍵はリポジトリに置かない
const by = JSON.parse(fs.readFileSync(byF, 'utf8'));
const s = fs.readFileSync(new URL('../../js/tag-master.js', import.meta.url), 'utf8');
const SD = (0, eval)('(' + s.slice(s.indexOf('const SEARCH_DICT = [') + 'const SEARCH_DICT = '.length, s.indexOf('window.SEARCH_DICT = SEARCH_DICT')).trim().replace(/;$/, '') + ')');
const isJa = t => /[ぁ-んァ-ン]/.test(t);
const split = (t, ja) => (ja ? t.match(/[^。！？]+[。！？]?/g) : t.match(/[^.!?]+[.!?]?\s*/g)) || [t];
function prompt(lines, ja) {
  const gloss = SD.map(r => r.find(x => ja ? !/^[\x20-\x7e]+$/.test(x) : /^[\x20-\x7e]+$/.test(x) && x.length > 3)).filter(Boolean).join(ja ? '、' : ', ');
  return `次は、ブラジリアン柔術の教則動画を音声認識で書き起こした字幕の文の一覧です（講師が技を説明しながら実演している）。
音声認識の聞き間違いのうち、**前後の文脈と音の近さから正しい語が確実に分かるものだけ**を直してください。

決まり:
- 直すのは聞き間違いの語だけ。言い回し・語順・句読点・話し言葉の口癖・言い直しは変えない。講師の言い間違い・言い直しは、そのまま残す。
- 表記の揺れ（ひらがな／漢字／カタカナ、数字の書き方）は直さない。
- 正しい語に自信がないものは直さない。直さずに "unsure" に入れる。推測で埋めない。
- 柔術の用語（参考）: ${gloss}
- 返すのは JSON だけ: {"fix":[{"i":番号,"from":"文の中の誤った部分そのまま","to":"直した語"}],"unsure":[{"i":番号,"text":"おかしいが直せない部分"}]}

${lines.map((x, i) => `[${i}] ${x.trim()}`).join('\n')}`;
}
const out = {}, log = [];
let cost = 0;
for (const cfg of cfgArg.split(',')) for (const [id, cs] of Object.entries(by)) {
  const h = cs[cfg]; if (!h) continue;
  const ja = isJa(h.text), lines = split(h.text, ja);
  const t0 = Date.now();
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model, max_tokens: 32000, messages: [{ role: 'user', content: prompt(lines, ja) }] }),
  });
  const j = await res.json();
  if (!res.ok) { console.error(id, cfg, JSON.stringify(j).slice(0, 300)); process.exit(1); }
  const text = j.content.filter(c => c.type === 'text').map(c => c.text).join('');
  let m = {}; try { m = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch { log.push(`${id} ${cfg} PARSE FAIL`); }
  const L = lines.slice(); const applied = [], missed = [];
  for (const f of m.fix || []) {
    if (L[f.i] != null && f.from && L[f.i].includes(f.from)) { L[f.i] = L[f.i].replace(f.from, f.to); applied.push(`「${f.from}→${f.to}」`); }
    else missed.push(`「${f.from}→${f.to}」`);
  }
  const u = j.usage, c = (u.input_tokens * 0.1 + u.output_tokens * 0.5) / 1e6; cost += c;
  (out[id] ||= {})[cfg + '+fix'] = { text: L.join('') };
  log.push(`${id.slice(0, 8)} ${cfg} ${Math.round((Date.now() - t0) / 1000)}s in ${u.input_tokens} out ${u.output_tokens} $${c.toFixed(4)} 直し ${applied.join(' ')}${missed.length ? ' / 当てられず ' + missed.join(' ') : ''} / 迷い ${(m.unsure || []).map(x => x.text).join('、')}`);
}
console.error(log.join('\n') + `\n合計 $${cost.toFixed(4)}`);
console.log(JSON.stringify(out));
