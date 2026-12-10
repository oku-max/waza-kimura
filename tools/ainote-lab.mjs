// 解説ノートを本物の AI で作って比べる（v53.238・オーナー「お前自分で情報取りに行けるようにしろよ」）。
// サーバーと同じ処理（_worker.js の _aiNote）を、この環境から直接呼ぶ。料金がかかる（Haiku 1本 約4〜7円）。
//   ANTHROPIC_API_KEY=… node tools/ainote-lab.mjs <字幕.srt> [開始 m:ss] [終了 m:ss] [モデル,…] [出力ディレクトリ]
//   モデルの既定は haiku,haikum,haikunr（今のまま・考え少なめ・見直しなし）。sonnet・flash・pro も指定できる（Gemini は GEMINI_API_KEY）
// 出力: <出力>/<モデル>.json（返事そのまま）と、標準出力に 時間・段ごとの時間・出力トークン・料金・題・パートの見出し。
// アプリのデータ（Firestore・動画）には何も書かない。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [srtPath, aArg, bArg, mArg, outArg] = process.argv.slice(2);
if (!srtPath) { console.log('使い方: node tools/ainote-lab.mjs <字幕.srt> [開始 m:ss] [終了 m:ss] [モデル,…] [出力ディレクトリ]'); process.exit(1); }
const env = { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '', GEMINI_API_KEY: process.env.GEMINI_API_KEY || '' };
const models = (mArg || 'haiku,haikum,haikunr').split(',').map(s => s.trim()).filter(Boolean);
if (models.some(m => /haiku|sonnet/.test(m)) && !env.ANTHROPIC_API_KEY) { console.log('ANTHROPIC_API_KEY がありません（環境の設定の「環境変数」に入れると、新しいセッションで読めます）'); process.exit(1); }

const sec = t => { const p = String(t).split(':').map(Number); return p.reduce((n, x) => n * 60 + x, 0); };
const fmt = s => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
// 字幕を AI に渡す形（行頭に [m:ss]）にする。アプリの _subTranscriptOf と同じ形
const cues = fs.readFileSync(srtPath, 'utf8').replace(/\r/g, '').split(/\n\n+/).map(b => {
  const L = b.split('\n'); const i = L.findIndex(l => /-->/.test(l)); if (i < 0) return null;
  const m = L[i].match(/(\d+):(\d+):(\d+)[,.](\d+)/); if (!m) return null;
  return { t: (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]), text: L.slice(i + 1).join(' ').trim() };
}).filter(c => c && c.text);
const A = aArg ? sec(aArg) : 0, B = bArg ? sec(bArg) : Infinity;
const transcript = cues.filter(c => c.t >= A && c.t < B).map(c => `[${fmt(c.t)}] ${c.text}`).join('\n');
if (!transcript) { console.log('その範囲に字幕がありません'); process.exit(1); }
const range = aArg ? `${fmt(A)}〜${bArg ? fmt(B) : ''}` : '';

const src = fs.readFileSync(path.join(ROOT, '_worker' + '.js'), 'utf8');
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ainote-lab-')), 'w.mjs');
fs.writeFileSync(tmp, src + '\nexport { _aiNote as __aiNote };\n');
const W = await import(pathToFileURL(tmp).href);
const out = outArg || fs.mkdtempSync(path.join(os.tmpdir(), 'ainote-lab-out-'));
fs.mkdirSync(out, { recursive: true });
const title = path.basename(srtPath).replace(/(\.[a-z]{2})?\.srt$/i, '');
console.log(`字幕 ${cues.length} 行のうち ${transcript.split('\n').length} 行・範囲 ${range || '全体'}・${models.join(' / ')} を同時に頼みます`);

const runs = await Promise.all(models.map(async model => {
  const t0 = Date.now();
  let d;
  try { const r = await W.__aiNote(env, { transcript, range, model, source: 'ainote' }, title, '', ''); d = await r.json(); }
  catch (e) { d = { error: e?.message || String(e) }; }
  d.wallSec = Math.round((Date.now() - t0) / 1000);
  fs.writeFileSync(path.join(out, model + '.json'), JSON.stringify(d, null, 2));
  return { model, d };
}));
for (const { model, d } of runs) {
  console.log(`\n■ ${model}  ${fmt(d.wallSec)}  出力 ${(d.usage?.candidatesTokenCount || 0).toLocaleString()}・入力 ${(d.usage?.promptTokenCount || 0).toLocaleString()}・$${(Number(d.costUsd) || 0).toFixed(4)}${d.reviewed ? '・見直しを採った' : ''}${d.error ? '・失敗: ' + d.error + (d.detail ? '（' + String(d.detail).slice(0, 200) + '）' : '') : ''}`);
  if (Array.isArray(d.timing)) console.log('  ' + d.timing.map(x => `${x.step} ${fmt(x.ms / 1000)}（出力 ${x.out.toLocaleString()}）`).join(' → '));
  let n = null; try { n = JSON.parse(d.summary); } catch (_) {}
  if (n) { console.log(`  題: ${n.title}`); (n.sections || []).forEach((s, i) => console.log(`  ${i + 1}. ${s.name}`)); }
}
console.log(`\n返事そのまま: ${out}`);
