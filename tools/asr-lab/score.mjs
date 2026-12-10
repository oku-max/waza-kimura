// 書き起こしを正解の文と比べて、誤りの割合を出す（日本語は文字・英語は単語）。
// 使い方: node tools/asr-lab/score.mjs <by.json> <refs.json>
//   by.json  … { 音声id: { 設定名: { text } } }（AssemblyAI の書き起こしを集めたもの）
//   refs.json … { 音声id: 正解の文 }
// 書き方の揺れ（句読点・空白・長音・漢数字・大文字小文字・ハイフン）は数えない。
import fs from 'node:fs';
const [byF, refF] = process.argv.slice(2);
const by = JSON.parse(fs.readFileSync(byF, 'utf8')), refs = JSON.parse(fs.readFileSync(refF, 'utf8'));
const isJa = s => /[ぁ-んァ-ン]/.test(s);
const normJa = s => [...s.replace(/[一]/g, '1').replace(/[二]/g, '2').replace(/[\s、。,.!?！？「」ー・]/g, '')];
const normEn = s => s.toLowerCase().replace(/[-—]/g, ' ').replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(w => w && !/^(uh|um)$/.test(w));
function ed(a, b) { // 編集距離と、ずれた箇所
  const n = a.length, m = b.length, d = Array.from({ length: n + 1 }, (_, i) => { const r = new Int32Array(m + 1); r[0] = i; return r; });
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  const ops = []; let i = n, j = m, ra = [], hb = [];
  const flush = () => { if (ra.length || hb.length) ops.push([ra.reverse().join(''), hb.reverse().join('')]); ra = []; hb = []; };
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && d[i][j] === d[i - 1][j - 1]) { flush(); i--; j--; }
    else if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + 1) { ra.push(a[--i]); hb.push(b[--j]); }
    else if (i > 0 && d[i][j] === d[i - 1][j] + 1) ra.push(a[--i]);
    else hb.push(b[--j]);
  }
  flush(); return { dist: d[n][m], ops: ops.reverse() };
}
const cfgs = process.env.CFGS ? process.env.CFGS.split(',') : ['auto', 'lang', 'lang+kt', 'lang+prompt', 'lang+prompt+kt', 'auto+prompt+kt'];
const tot = { ja: {}, en: {} };
for (const [id, ref] of Object.entries(refs)) {
  const ja = isJa(ref), norm = ja ? normJa : normEn, R = norm(ref), sep = ja ? '' : ' ';
  console.log(`\n== ${id.slice(0, 8)} ${ja ? 'ja 文字' : 'en 単語'} ${R.length}`);
  for (const c of cfgs) {
    const h = by[id]?.[c]; if (!h) continue;
    const { dist, ops } = ed(R, norm(h.text).map(x => x));
    const t = (tot[ja ? 'ja' : 'en'][c] ||= { e: 0, n: 0 }); t.e += dist; t.n += R.length;
    const show = ja ? ops : ed(R, norm(h.text)).ops.map(([a, b]) => [a, b]);
    console.log(`  ${c.padEnd(15)} ${(dist / R.length * 100).toFixed(1).padStart(5)}%  ${show.map(([a, b]) => `「${a}→${b}」`).join(' ')}`);
  }
}
console.log('\n== 合計');
for (const L of ['ja', 'en']) for (const c of cfgs) { const t = tot[L][c]; if (t) console.log(`  ${L} ${c.padEnd(15)} ${(t.e / t.n * 100).toFixed(2)}%  (${t.e}/${t.n})`); }
