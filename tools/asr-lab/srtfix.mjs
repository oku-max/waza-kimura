// srt の字幕を Claude に「明らかな聞き間違いだけ」直させる試し（日本語・英語）。
import fs from 'node:fs';
// 使い方: ANTHROPIC_API_KEY=… node tools/asr-lab/srtfix.mjs <字幕.srt> <名前> [モデル]
const OUT = process.env.OUT || './asr-out/';
const KEY = process.env.ANTHROPIC_API_KEY; // 鍵はリポジトリに置かない
fs.mkdirSync(OUT, { recursive: true });
const [file, name, model = 'claude-haiku-5-5'] = process.argv.slice(2);
const cues = fs.readFileSync(file, 'utf8').replace(/\r/g, '').split(/\n\s*\n/).map(b => {
  const L = b.trim().split('\n'); const k = L.findIndex(l => l.includes('-->'));
  return k < 0 ? null : { t: L[k].split('-->')[0].trim().replace(/,\d+$/, ''), s: L.slice(k + 1).join(' ').trim() };
}).filter(c => c && c.s);
const en = cues.map(c => c.s).join('').replace(/[^\x20-\x7e]/g, '').length > cues.map(c => c.s).join('').length * 0.8;
const s = fs.readFileSync(new URL('../../js/tag-master.js', import.meta.url), 'utf8');
const SD = (0, eval)('(' + s.slice(s.indexOf('const SEARCH_DICT = [') + 'const SEARCH_DICT = '.length, s.indexOf('window.SEARCH_DICT = SEARCH_DICT')).trim().replace(/;$/, '') + ')');
const gloss = SD.map(r => r.find(x => en ? /^[\x20-\x7e]+$/.test(x) && x.length > 3 : !/^[\x20-\x7e]+$/.test(x))).filter(Boolean).join(en ? ', ' : '、');
const prompt = `次は、ブラジリアン柔術の教則動画（${en ? '英語' : '日本語'}）を音声認識で書き起こした字幕の行の一覧です（講師が技を説明しながら実演している）。
音声認識の聞き間違いのうち、**前後の文脈と音の近さから正しい語が確実に分かるものだけ**を直してください。

決まり:
- 直すのは聞き間違いの語だけ。言い回し・語順・句読点・話し言葉の口癖・言い直しは変えない。講師の言い間違い・言い直しは、そのまま残す。
- 正しい語に自信がないものは直さない。直さずに "unsure" に入れる。推測で埋めない。
- 誤りが2行にまたがるときは、i を前の行の番号にし、from は2行をそのまま続けた文字（${en ? '間に空白1つ' : '間に何も入れない'}）にする。
- 柔術の用語（参考）: ${gloss}
- 返すのは JSON だけ: {"fix":[{"i":番号,"from":"行の中の誤った部分そのまま","to":"直した語"}],"unsure":[{"i":番号,"text":"おかしいが直せない部分"}]}

${cues.map((x, i) => `[${i}] ${x.s}`).join('\n')}`;
const t = Date.now();
const res = await fetch('https://api.anthropic.com/v1/messages', {
  method: 'POST',
  headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
  body: JSON.stringify({ model, max_tokens: 32000, messages: [{ role: 'user', content: prompt }] }),
});
const j = await res.json();
if (!res.ok) { console.log(name, JSON.stringify(j).slice(0, 300)); process.exit(1); }
const text = j.content.filter(c => c.type === 'text').map(c => c.text).join('');
fs.writeFileSync(OUT + name + '.raw.txt', text);
const u = j.usage;
let out = `${name} ${en ? 'en' : 'ja'} cues ${cues.length} ${Math.round((Date.now() - t) / 1000)}s in ${u.input_tokens} out ${u.output_tokens} $${((u.input_tokens * 0.1 + u.output_tokens * 0.5) / 1e6).toFixed(4)}\n`;
let m; try { m = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch (e) { out += 'PARSE FAIL\n'; m = {}; }
const line = i => (cues[i]?.s || '');
for (const f of m.fix || []) {
  const one = line(f.i), two = one + (en ? ' ' : '') + line(f.i + 1);
  const ok = one.includes(f.from) ? '' : two.includes(f.from) ? '(2行)' : '(見つからない)';
  out += `FIX [${f.i}] ${cues[f.i]?.t} ${ok} 「${f.from}」→「${f.to}」 | ${one.slice(0, 90)}\n`;
}
for (const f of m.unsure || []) out += `UNSURE [${f.i}] ${cues[f.i]?.t} ${f.text}\n`;
fs.writeFileSync(OUT + name + '.txt', out);
console.log(out.split('\n')[0], 'fix', (m.fix || []).length, 'unsure', (m.unsure || []).length);
