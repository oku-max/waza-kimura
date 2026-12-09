// 解説ノートのサーバー側（v53.215・2段で作る）を、Gemini を偽物にして踏む。AI 呼び出しなし・無料。
// node tools/ainote-server-check.mjs
// ① 1段目（講師の主張の抜き出し）→ 2段目（ノート）の順に2回呼ぶ ② 2段目の頼み方に1段目の一覧・お手本・字幕が入る
// ③ 返す summary に claims と core が入る・料金とトークンは2回ぶんの合計・生の返事を2つとも返す
// ④ 1段目が空なら2段目を呼ばない ⑤ 2段目が読めない JSON なら生の返事のまま返す（画面が「AI の返事」で見せる）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, '_worker' + '.js'), 'utf8');
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ainote-srv-')), 'w.mjs');
fs.writeFileSync(tmp, src + '\nexport { _aiNote as __aiNote, AINOTE_SAMPLE as __SAMPLE };\n');
let fail = 0;
const ck = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('    ', JSON.stringify(info).slice(0, 600)); } };

const sent = [];
let replies = [];
globalThis.fetch = async (url, o) => {
  const body = JSON.parse(o.body); sent.push(body.contents[0].parts[0].text);
  const text = replies.shift();
  const chunk = JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10 } });
  return new Response(`data: ${chunk}\n\n`, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
};
const W = await import(pathToFileURL(tmp).href);
const env = { GEMINI_API_KEY: 'x' };
const call = async b => { const r = await W.__aiNote(env, Object.assign({ transcript: '[0:10] knee to shoulder\n[3:15] occupy the space' }, b), '教則', 'ch', 'pl'); return { status: r.status, d: await r.json() }; };

console.log('① 2段で呼ぶ');
replies = [JSON.stringify({ claims: [['膝は肩へ', '0:10', '0:20', '主張']], core: '空間を先に埋める（3:15）' }),
  JSON.stringify({ title: 'T', lead: 'L', sections: [{ name: 'N', body: 'B{{補足}}', clips: [['0:10', '0:20', '説明']] }], pitfalls: [], check: [] })];
let { status, d } = await call({ range: '0:00〜5:00', taste: 'reword' });
ck('2回呼ぶ', sent.length === 2, sent.length);
ck('1段目は「解説はまだ書かない」抜き出しの頼み方・字幕つき', /解説はまだ書かないでください/.test(sent[0]) && /\[3:15\] occupy the space/.test(sent[0]) && /0:00〜5:00/.test(sent[0]), sent[0].slice(0, 200));
ck('2段目に1段目の一覧・核・お手本・字幕・補足の印の決まりが入る', /\[0:10–0:20\]（主張）膝は肩へ/.test(sent[1]) && /空間を先に埋める（3:15）/.test(sent[1]) && sent[1].includes(JSON.stringify(W.__SAMPLE)) && /\[3:15\] occupy the space/.test(sent[1]) && /\{\{ と \}\} で囲む/.test(sent[1]), sent[1].slice(0, 300));
const s = JSON.parse(d.summary);
ck('summary はノート＋claims＋core', status === 200 && s.title === 'T' && s.claims[0][0] === '膝は肩へ' && s.core === '空間を先に埋める（3:15）', d);
ck('トークン・料金は2回ぶんの合計・生の返事を2つとも返す', d.usage.promptTokenCount === 200 && d.usage.candidatesTokenCount === 20 && d.steps === 2 && /claims/.test(d.raw1) && /"title":"T"/.test(d.raw2), d);
ck('テイストは使わない（頼み方に「書き方：」の行が無い）', !sent.some(t => /書き方：「/.test(t)));

console.log('② 1段目が空なら2段目を呼ばない');
sent.length = 0; replies = [JSON.stringify({ claims: [], core: '' })];
({ status, d } = await call({}));
ck('1回だけ呼び、失敗として返す（summary 無し＝保存されない・生の返事は raw1）', sent.length === 1 && status === 502 && /抜き出せませんでした/.test(d.error) && !d.summary && /claims/.test(d.raw1), d);

console.log('③ 2段目が JSON でなければ生の返事のまま');
sent.length = 0; replies = [JSON.stringify({ claims: [['a', '0:10', '0:20', '主張']], core: 'c' }), 'これはJSONではない'];
({ status, d } = await call({}));
ck('summary は生の返事・raw1 も返す', d.summary === 'これはJSONではない' && /claims/.test(d.raw1), d);

console.log('④ お手本の形');
const S = W.__SAMPLE;
ck('お手本は見本の5パート・札つき・AI の補足に印', S.sections.length === 5 && S.sections.every(x => x.name && x.body && x.clips.length) && /\{\{/.test(S.title) && S.table.by === 'ai', S.sections.map(x => x.name));

console.log(fail ? `\n✗ ${fail}件 失敗` : '\n✓ 解説ノートのサーバー: すべて通過');
process.exit(fail ? 1 : 0);
