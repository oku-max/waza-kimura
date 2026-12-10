// 文字誤り率（CER）: 正解の字幕と書き起こしを比べる（字幕の精度の比べ用・アプリでは使わない）。
// 使い方: node tools/asr-lab/cer.mjs <正解.txt> <書き起こし.txt> [...]
// 句読点・空白・記号は数えない。英語は小文字にそろえる。言語ごとの決め打ちはしない。
import fs from 'node:fs';
const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]/gu, '');
function dist(a, b) {
  const A = [...a], B = [...b]; let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[B.length];
}
const [ref, ...hyps] = process.argv.slice(2);
const R = norm(fs.readFileSync(ref, 'utf8'));
for (const h of hyps) {
  const d = dist(R, norm(fs.readFileSync(h, 'utf8')));
  console.log(`${(100 * d / R.length).toFixed(1)}%  誤り ${d} / ${[...R].length}字  ${h}`);
}
