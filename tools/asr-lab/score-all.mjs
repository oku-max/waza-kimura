// 使い方: node tools/asr-lab/score-all.mjs tools/asr-lab/by-ja-2026-12-10.json tools/asr-lab/refs-ja.json
// tools/asr-lab/score.mjs と同じ数え方。違い: 設定名を全部使う・言いよどみ（えー/おー）と漢字の書き方の揺れを数えない
import fs from 'node:fs';
const [byF, refF] = process.argv.slice(2);
const by = JSON.parse(fs.readFileSync(byF, 'utf8')), refs = JSON.parse(fs.readFileSync(refF, 'utf8'));
const VAR = [[/跨/g, 'また'], [/捕/g, '捉'], [/極/g, '決'], [/真っ直ぐ/g, 'まっすぐ'], [/身体/g, '体'], [/後は/g, 'あとは'], [/抑え/g, '押さえ'], [/四つんばい/g, '四つん這い'], [/一/g, '1'], [/二/g, '2']];
const norm = s => { s = s.replace(/[えお]ー[、,]?/g, ''); for (const [a, b] of VAR) s = s.replace(a, b); return [...s.replace(/[\s、。,.!?！？「」ー・]/g, '')]; };
function ed(a, b) {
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
const tot = {};
for (const [id, ref] of Object.entries(refs)) {
  const R = norm(ref); console.log(`\n== ${id} ${R.length}文字`);
  for (const [c, h] of Object.entries(by[id] || {})) {
    const { dist, ops } = ed(R, norm(h.text));
    const t = (tot[c] ||= { e: 0, n: 0 }); t.e += dist; t.n += R.length;
    console.log(`  ${c.padEnd(15)} ${(dist / R.length * 100).toFixed(1).padStart(5)}%  ${ops.map(([a, b]) => `「${a}→${b}」`).join(' ')}`);
  }
}
console.log('\n== 合計');
for (const [c, t] of Object.entries(tot).sort((a, b) => a[1].e / a[1].n - b[1].e / b[1].n)) console.log(`  ${c.padEnd(15)} ${(t.e / t.n * 100).toFixed(2)}%  (${t.e}/${t.n})`);
