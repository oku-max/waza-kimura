// 試し5の結果を1本につき1枚の HTML にする（A と B を横に並べる・数えたもの・本文・直した文の一覧・採点の誤りの一覧）
//   node tools/ainote-lab5-report.mjs <結果のディレクトリ（A/ と B/ がある）> <出力.html> [--title 動画名]
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
let title = '';
const pos = [];
for (let i = 0; i < args.length; i++) { if (args[i] === '--title') title = args[++i] || ''; else pos.push(args[i]); }
const [dir, outPath] = pos;
if (!dir || !outPath) { console.log('使い方: node tools/ainote-lab5-report.mjs <結果のディレクトリ> <出力.html> [--title 動画名]'); process.exit(1); }
const rd = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const T = {};
const KS = ['A', 'B', 'C', 'D'].filter(k => fs.existsSync(path.join(dir, k, 'note.json')) || fs.existsSync(path.join(dir, k, 'error.txt')));
for (const k of KS) T[k] = { note: rd(path.join(dir, k, 'note.json')), judge: rd(path.join(dir, k, 'judge.json')), err: fs.existsSync(path.join(dir, k, 'error.txt')) ? fs.readFileSync(path.join(dir, k, 'error.txt'), 'utf8') : '' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rich = s => esc(s).replace(/\{\{([\s\S]+?)\}\}/g, '<span class="add" title="講師が言っていない補足">$1</span>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const fmt = s => { s = Math.round(s || 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const usd = x => `$${(Number(x) || 0).toFixed(3)}`;
const name = title || (T.A.note && T.A.note.name) || (T.B.note && T.B.note.name) || path.basename(dir);
const LABEL = { A: 'A：全部 Haiku', B: 'B：抜き出しと役の点検だけ Sonnet、書く・点検は Haiku', C: 'C：全部 Haiku・講師が言ったことだけを出典つきで書く・点検は出典と突き合わせ・例えと補足なし', D: 'D：全部 Haiku・抜き出しは訳さず講師の言葉のまま・日本語にするのは書く段だけ・点検は原文と直に比べる' };

function statRows() {
  const rows = [];
  const g = (k, f) => { const t = T[k]; if (!t.note) return t.err ? '失敗' : '—'; try { return f(t.note, t.judge); } catch (_) { return '—'; } };
  const add = (lb, f) => rows.push(`<tr><th>${esc(lb)}</th>${KS.map(k => `<td>${g(k, f)}</td>`).join('')}</tr>`);
  add('かかった時間', n => fmt(n.stats.sec) + '（抜き出し・役の点検 ' + fmt(n.stats.steps[0].sec) + '／書く ' + fmt(n.stats.steps[1].sec) + '／点検 ' + fmt(n.stats.steps[2].sec) + '）');
  add('料金（概算・単価は 2026-11 の公式の表）', n => usd(n.stats.cost));
  add('トークン（入力／出力）', n => `${n.stats.inTok.toLocaleString()} ／ ${n.stats.outTok.toLocaleString()}`);
  add('抜き出した項目', n => `${n.stats.nClaims0} → ${n.stats.nClaims}（役の点検で直し ${n.stats.rcFixed}・消し ${n.stats.rcDropped}）`);
  add('パート', n => `下書き ${n.stats.secDraft} → ${n.stats.secFinal}（本文が空で消えた ${n.stats.secEmpty}）`);
  add('1文だけのパート', n => `点検の後 ${n.stats.singleBefore} → まとめた後 ${n.stats.singleAfter}（まとめた数 ${n.stats.merged}）`);
  add('点検（本文・見出し・札・表・失敗・問い）', n => `直し ${n.stats.ckFixed}・消し ${n.stats.ckDropped}` + (n.stats.noSrc != null && (n.tier === 'C' || n.tier === 'D') ? `・出典の無い文 ${n.stats.noSrc}` : ''));
  add('採点: 字幕との食い違い（本文／補足）', (n, j) => j && j.sum ? `${j.sum.errBase} ／ ${j.sum.errExtra}` : '未採点');
  add('採点: 誰が動いたかの取り違え', (n, j) => j && j.sum ? String(j.sum.swaps) : '未採点');
  add('採点: 見出しと中身の不一致', (n, j) => j && j.sum ? String(j.sum.heads) : '未採点');
  add('採点: 要点の網羅 P ／ 採点表の取り違え X', (n, j) => j && j.sum ? `${j.sum.P} ／ ${j.sum.X}` : '未採点');
  add('採点: 補足・例え（効くもの／全部）・読みやすさ 1〜5', (n, j) => j && j.sum ? `${j.sum.extras ? j.sum.extras.good + '／' + j.sum.extras.total : '—'}・${j.sum.readability}` : '未採点');
  add('採点の料金（Opus・概算）', (n, j) => j && j.sum ? usd(j.sum.cost) : '—');
  return rows.join('');
}
function noteHTML(k) {
  const t = T[k]; if (!t.note) return `<p class="fail">作れませんでした${t.err ? '：' + esc(t.err) : ''}</p>`;
  const n = t.note.note;
  const tb = n.table && n.table.rows && n.table.rows.length ? `<table class="tb"><tr>${(n.table.cols || []).map(c => `<th>${esc(c)}</th>`).join('')}</tr>${n.table.rows.map(r => `<tr>${r.map(c => `<td>${rich(c)}</td>`).join('')}</tr>`).join('')}</table>` : '';
  const secs = (n.sections || []).map((s, i) => `<section><h4>${i + 1}. ${esc(s.name)}</h4>${(s.scene || []).map(x => `<p class="scene">${esc(x)}</p>`).join('')}<p>${rich(s.body)}</p><p class="clips">${(s.clips || []).map(c => `<span class="chip">${esc(c[0])}–${esc(c[1])} ${esc(c[2] || '')}</span>`).join('')}</p></section>`).join('');
  const pit = n.pitfalls && n.pitfalls.length ? `<h4>間違えやすいポイント</h4><ul>${n.pitfalls.map(x => `<li>${rich(x)}</li>`).join('')}</ul>` : '';
  const chk = n.check && n.check.length ? `<h4>理解チェック</h4>${n.check.map(c => `<details><summary>${esc(c.q)}</summary><p>${rich(c.a)}</p></details>`).join('')}` : '';
  return `<h3>${rich(n.title)}</h3><p class="lead">${rich(n.lead)}</p>${tb}${secs}${pit}${chk}`;
}
function fixesHTML(k) {
  const t = T[k]; if (!t.note) return '';
  const n = t.note;
  const row = (where, x) => `<tr><td>${esc(where)}</td><td>${rich(x.from)}</td><td>${esc(x.why || x.who || '')}</td><td>${x.to === '（消した）' ? '<i>（消した）</i>' : rich(x.to)}</td></tr>`;
  const rows = [...(n.rcLog || []).map(x => row('役の点検（抜き出し）', x)), ...(n.note.sections || []).flatMap((s, i) => (s.changes || []).map(x => row(`点検 パート${i + 1}（${x.id}）`, x))), ...(n.extraLog || []).map(x => row(`点検（${x.id[0] === 't' ? '表' : x.id[0] === 'p' ? '失敗' : '問い'}）`, x))];
  const merged = (n.merged || []).length ? `<p>1文だけになったパートをまとめた: ${n.merged.map(m => `「${esc(m.name)}」→「${esc(m.into)}」`).join('、')}</p>` : '';
  const errs = (n.note.sections || []).filter(s => s.ckErr).map(s => `<p class="fail">点検できなかったパート「${esc(s.name)}」: ${esc(s.ckErr)}</p>`).join('');
  return `${merged}${errs}${rows.length ? `<table class="fx"><tr><th>どこ</th><th>元の文</th><th>問題</th><th>直した文</th></tr>${rows.join('')}</table>` : '<p>直した文はありません。</p>'}`;
}
function judgeHTML(k) {
  const t = T[k]; if (!t.judge || !t.judge.judge) return '<p>未採点</p>';
  const j = t.judge.judge;
  const li = (arr, f) => arr && arr.length ? `<ul>${arr.map(x => `<li>${f(x)}</li>`).join('')}</ul>` : '<p>なし</p>';
  const miss = Object.entries(j.P || {}).filter(([, v]) => !v).map(([k]) => k);
  return `<h4>字幕との食い違い（${(j.errors || []).length}）</h4>${li(j.errors, e => `<b>[${esc(e.where)}]</b> ${esc(e.q)}<br><small>${esc(e.why)}</small>`)}
<h4>誰が動いたかの取り違え（${(j.swaps || []).length}）</h4>${li(j.swaps, e => `${esc(e.q)}<br><small>${esc(e.why)}</small>`)}
<h4>見出しと中身の不一致（${(j.heads || []).length}）</h4>${li(j.heads, e => `${esc(e.name)}<br><small>${esc(e.why)}</small>`)}
${Object.keys(j.P || {}).length ? `<h4>採点表</h4><p>無かった要点: ${miss.length ? esc(miss.join(', ')) : 'なし'}</p>${li(Object.entries(j.X || {}).filter(([, v]) => v && v.hit), ([k, v]) => `${esc(k)}: ${esc(v.ev)}`)}` : ''}`;
}
const logHTML = k => { const t = T[k]; if (!t.note) return ''; return `<details><summary>段ごとの時間・モデル</summary><table class="fx"><tr><th>段</th><th>モデル</th><th>考える量</th><th>秒</th><th>入力</th><th>出力</th><th>料金</th></tr>${t.note.log.map(l => `<tr><td>${esc(l.step)}</td><td>${esc(l.model)}</td><td>${esc(l.effort)}</td><td>${l.sec}</td><td>${l.in}</td><td>${l.out}</td><td>${usd(l.cost)}</td><td>${esc(l.err)}</td></tr>`).join('')}</table></details>`; };
const html = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)} 解説ノートの試し5（A と B）</title>
<style>
body{font-family:system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;margin:16px;color:#222;line-height:1.6;max-width:1400px}
h1{font-size:20px}h2{font-size:17px;margin-top:28px;border-bottom:2px solid #ddd;padding-bottom:4px}h3{font-size:16px;margin:8px 0}h4{font-size:14px;margin:14px 0 4px}
.cols{display:grid;grid-template-columns:repeat(var(--n,2),1fr);gap:20px}@media(max-width:800px){.cols{grid-template-columns:1fr}}
.col{border:1px solid #ddd;border-radius:8px;padding:12px;background:#fafafa}.col>.lb{font-weight:700;color:#444;margin-bottom:6px}
table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid #ccc;padding:4px 6px;vertical-align:top;text-align:left}th{background:#f0f0f0}
.st th{width:30%}.tb{margin:8px 0}.fx td{font-size:12px}
.lead{font-weight:600}.scene{color:#1a5a9a;font-size:13px;margin:0 0 4px}.chip{display:inline-block;border:1px solid #c8831a;color:#8a5a0a;border-radius:12px;padding:0 8px;font-size:12px;margin:2px 4px 2px 0}
.add{border-bottom:1px dotted #777}.fail{color:#a00}section{margin:10px 0;padding:6px 0;border-top:1px dashed #ddd}small{color:#555}
</style></head><body>
<h1>${esc(name)}：解説ノートの試し5（2026-12-11）</h1>
<p>A と B の違いは「抜き出し」と「役の点検」のモデルだけ。書く・点検はどちらも Haiku。C は全部 Haiku で、講師が言ったことだけを出典（抜き出しの項目の番号）つきで書き、点検は文ごとにその出典と突き合わせる（例え・補足なし）。採点は Opus（前の試しと同じ物差し＋取り違え・見出し不一致）。「この場面」の行は映像の上下から（無い動画には出ない）。点線の下線は講師が言っていない補足。</p>
<h2>数えたもの</h2>
<table class="st"><tr><th></th>${KS.map(k => `<th>${esc(LABEL[k])}</th>`).join('')}</tr>${statRows()}</table>
<h2>ノート</h2>
<div class="cols" style="--n:${KS.length}">${KS.map(k => `<div class="col"><div class="lb">${esc(LABEL[k])}</div>${noteHTML(k)}</div>`).join('')}</div>
<h2>点検で直した文・消した文</h2>
<div class="cols" style="--n:${KS.length}">${KS.map(k => `<div class="col"><div class="lb">${esc(LABEL[k])}</div>${fixesHTML(k)}</div>`).join('')}</div>
<h2>採点（Opus）の中身</h2>
<div class="cols" style="--n:${KS.length}">${KS.map(k => `<div class="col"><div class="lb">${esc(LABEL[k])}</div>${judgeHTML(k)}</div>`).join('')}</div>
<h2>段ごとの記録</h2>
<div class="cols" style="--n:${KS.length}">${KS.map(k => `<div class="col"><div class="lb">${esc(LABEL[k])}</div>${logHTML(k)}</div>`).join('')}</div>
</body></html>`;
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html);
console.log('書いた: ' + outPath);
