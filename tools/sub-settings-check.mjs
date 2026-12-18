// 字幕設定の「生成の設定」に、音声認識で効かない設定を出さないこと（v53.315・オーナー「効かない設定は画面から外して」「AIに見せる、も使わないから表示させない」）
// 使い方: node tools/sub-settings-check.mjs
// 出すのは 文体・専門用語（英語の字幕を日本語に訳すときに効く）だけ。Drive の動画はいつも音声認識で作る（前に保存した genEngine='gemini' は読まない）。
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../js/vpanel.js', import.meta.url), 'utf8');
let fail = 0; const ck = (n, ok) => { console.log((ok ? '  ✓ ' : '  ✗ ') + n); if (!ok) fail++; };
const a = src.indexOf("sec('生成の設定"), b = src.indexOf("wkSubOptsReset()", a);
const block = a > 0 && b > a ? src.slice(a, b) : '';
ck('生成の設定の欄が見つかる', !!block);
for (const k of ['genEngine', 'genLang', 'genVerbatim', 'genFillers', 'genOnScreen', 'AIに見せる'])
  ck(`「${k}」を画面に出さない`, !block.includes(`'${k}'`) && !block.includes(`_subSeg('${k}'`) && !(k === 'AIに見せる' && block.includes(k)));
ck('文体・専門用語は出す', block.includes("_subSeg('genStyle'") && block.includes("_subSeg('genTerms'"));
const eng = src.match(/const engine0 = [^\n]+/)?.[0] || '';
ck('Drive の動画は保存した genEngine を読まず音声認識', !!eng && !eng.includes('genEngine') && eng.includes("'asr'"));
console.log(fail ? `✗ ${fail} 件` : '✓ すべて通過'); process.exit(fail ? 1 : 0);
