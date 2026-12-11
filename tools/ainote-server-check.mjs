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
fs.writeFileSync(tmp, src + '\nexport { _aiNote as __aiNote, AINOTE_SAMPLE as __SAMPLE, _estimateCostUsd as __cost, AINOTE_FORM as __FORM, _aiNoteShot as __shot, _aiNote2Step as __step2, _aiNote2Prompt as __p2 };\n');
let fail = 0;
const ck = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('    ', JSON.stringify(info).slice(0, 600)); } };

const sent = [];
let replies = [];
const temps = [], cfgs = [], bodies = []; let deny = null;   // deny: このモデル名を呼ぶと「新しい利用者には出さない」の 404 を返す
globalThis.fetch = async (url, o) => {
  const body = JSON.parse(o.body); bodies.push(body);
  if (deny && String(url).includes('/models/' + deny + ':')) return new Response(JSON.stringify({ error: { message: `This model models/${deny} is no longer available to new users.` } }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  sent.push(body.contents[0].parts[0].text); temps.push(body.generationConfig.temperature); cfgs.push(body.generationConfig);
  const text = replies.shift();
  const chunk = JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10 } });
  return new Response(`data: ${chunk}\n\n`, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
};
const W = await import(pathToFileURL(tmp).href);
const env = { GEMINI_API_KEY: 'x' };
const call = async b => { const r = await W.__aiNote(env, Object.assign({ transcript: '[0:10] knee to shoulder\n[3:15] occupy the space' }, b), '教則', 'ch', 'pl'); return { status: r.status, d: await r.json() }; };

const urls = [];
const _f = globalThis.fetch; globalThis.fetch = async (url, o) => { urls.push(String(url)); return _f(url, o); };
const C1 = JSON.stringify({ claims: [{ text: '膝は外に開いて肩へ寄せる', kind: '主張', at: [['0:10', '0:20'], ['4:44', '4:50']] }, { text: '腹筋を入れて肩が膝を追う', kind: '主張', at: [['0:23', '0:34']] }, { text: '柔軟性は取り組み中', kind: '但し書き', at: [['1:54', '2:00']] }], core: '空間を先に埋める（3:15）' });
const N = (from2) => JSON.stringify({ title: 'T', lead: 'L', sections: [{ name: 'N', body: 'B{{補足}}', clips: [['0:10', '0:20', '説明']], from: [1] }].concat(from2 ? [{ name: 'N2', body: 'B2', clips: [['0:23', '0:34', '説明']], from: [2] }] : []), pitfalls: [], check: [] });

console.log('① 2段で呼ぶ（取りこぼしが無ければ2回だけ）');
replies = [C1, N(true)];
let { status, d } = await call({ range: '0:00〜5:00', taste: 'reword' });
ck('2回呼ぶ', sent.length === 2, sent.length);
const SAMPLE_WORDS = ['膝', 'トンネル', 'ニートゥ', 'ひとかたまり', '通りたい空間', 'アリ', '空間を先に埋める', '真逆の姿勢', '腹筋', '腰のライン'];
const leak = sent.flatMap((t, i) => SAMPLE_WORDS.filter(w => t.replace(/字幕[^\n]*：[\s\S]*$/, '').replace(/講師の主張の一覧[\s\S]*?・この章で講師が一番伝えたいこと：[^\n]*/, '').includes(w)).map(w => `${i + 1}段目: ${w}`));
ck('頼み方の文に見本の中身（技・例え・言葉）が入っていない（v53.222・字幕と1段目の一覧の部分は除く）', leak.length === 0, leak);
ck('命令口調にしない（v53.223）: 「命令形」で書けと頼まず、命令形を使わないと頼む', !/実行できる命令形/.test(sent[1]) && /命令形（〜しろ・〜になれ・〜するな）と呼びかけ（〜しましょう）は使わない/.test(sent[1]) && /命令形にしない/.test(sent[1]));
ck('2段目は見本の中身ではなく形（AINOTE_FORM）を渡す', !sent[1].includes('ニートゥチェスト') && sent[1].includes(JSON.stringify(W.__FORM)) && /字幕に出てこない技・姿勢・場面を書かない/.test(sent[1]));
ck('v53.235: 例え話は0〜2つ・すぐ場面が浮かぶものだけ・無理に作らない', /例え話は、ノート全体で0〜2つ/.test(sent[1]) && /すぐ場面を思い浮かべられるものだけ/.test(sent[1]) && /無理に作らない/.test(sent[1]) && !/0にしない/.test(sent[1]));
ck('v53.232: 表は場面ごと（相手の動き → とる形 → なぜ）・3行以上を目安・2択だけで終わらせない', /場面ごとの表にする/.test(sent[1]) && /相手の動き・場面 → とる形 → なぜ/.test(sent[1]) && /3行以上/.test(sent[1]) && /2択の比べだけで終わらせない/.test(sent[1]));
ck('v53.232: 実演・実戦のパートは「m:ss の場面で〜」を1文・体の部位と向きを残す', /m:ss の場面で〜している/.test(sent[1]) && /体の部位・向き・力の方向/.test(sent[1]));
ck('v53.234: 本文の時刻は「m:ss の場面で〜」の1文だけ・パンメル等のカタカナ語にも日本語', /この「m:ss の場面で〜」の1文だけ/.test(sent[1]) && /「（m:ss）」を付けない/.test(sent[1]) && /パンメル・アーム/.test(sent[1]));
ck('v53.232: 講師の一人称「私」を言い換える・1文は短く・カタカナ語に日本語を添える', /一人称「私」「I」はそのまま書かない/.test(sent[1]) && /1文は短く/.test(sent[1]) && /カタカナ語/.test(sent[1]));
ck('v53.225: ループの札は中身が分かる名前（「説明」「実戦の場面」だけにしない）', /何が分かるかが読める名前/.test(sent[1]) && /中身の無い名前だけにしない/.test(sent[1]) && !/\["m:ss","m:ss","説明"\]/.test(sent[1]));
ck('v53.227: 題は一言・20字まで・です/ますで終えない', /20字まで/.test(sent[1]) && /「〜です」「〜ます」で終えない/.test(sent[1]));
ck('v53.229: 基本はより易しく・造語を作らず字幕の言い方をやさしくする・やわらかい言い切り', /基本は「より易しく」/.test(sent[1]) && /字幕で講師が使っている言い方（またはそれに近い言い方）を、よりやさしい言葉に言い換えて使う/.test(sent[1]) && /やわらかく自然な言い切り/.test(sent[1]) && /字幕で講師が使っている言い方をやさしくして短く言う/.test(sent[1]));
ck('1段目: 解説はまだ書かない・字幕を写さない・同じ主張はまとめて区間を複数・字幕つき', /解説はまだ書かないでください/.test(sent[0]) && /字幕を写したり、字幕を順に区切って訳したりしない/.test(sent[0]) && /1項目にまとめ、根拠の区間を全部 at に入れる/.test(sent[0]) && /\[3:15\] occupy the space/.test(sent[0]) && /0:00〜5:00/.test(sent[0]), sent[0].slice(0, 200));
ck('1段目: core は言い直している所を優先・最初の行だからと選ばない', /原則として言い直している所を優先/.test(sent[0]) && /字幕の最初の行だという理由で選ばない/.test(sent[0]));
ck('2段目に一覧（区間を複数）・核・お手本・字幕・from の決まり・印の決まりが入る', /1\. （主張）膝は外に開いて肩へ寄せる　区間: 0:10–0:20 \/ 4:44–4:50/.test(sent[1]) && /空間を先に埋める（3:15）/.test(sent[1]) && sent[1].includes(JSON.stringify(W.__FORM)) && /\[3:15\] occupy the space/.test(sent[1]) && /from に、そのパートで使った主張の番号/.test(sent[1]) && /一覧にある講師の主張と同じ内容は、言い換えていても \{\{ \}\} で囲まない/.test(sent[1]), sent[1].slice(0, 400));
const s = JSON.parse(d.summary);
ck('summary はノート＋claims（そろえた形）＋core', status === 200 && s.title === 'T' && s.claims[0].text === '膝は外に開いて肩へ寄せる' && s.claims[0].at.length === 2 && s.core === '空間を先に埋める（3:15）', d);
ck('トークン・料金は呼んだ回数ぶんの合計・生の返事・書き直しなし', d.usage.promptTokenCount === 200 && d.steps === 2 && d.retried === 0 && JSON.stringify(d.missed) === '[]' && /claims/.test(d.raw1) && /"title":"T"/.test(d.raw2), d);
ck('テイストは使わない', !sent.some(t => /書き方：「/.test(t)));
ck('既定は Flash＝gemini-3.8-flash を名前で呼ぶ・temperature 1.0（v53.219）', urls.length === 2 && urls.every(u => /models\/gemini-3\.8-flash:/.test(u)) && temps.slice(-2).every(t => t === 1), { urls, temps });
ck('料金は 3.8 Flash の単価（2026年中 入力$0.75・出力$3.75）', Date.now() >= Date.UTC(2027, 0, 1) || Math.abs(d.costUsd - (2 * (100 * 0.75 + 10 * 3.75) / 1e6)) < 3e-6, d.costUsd);

console.log('② 主張の取りこぼしがあれば1回だけ書き直しを頼む（但し書きは数えない）');
sent.length = 0; replies = [C1, N(false), N(true)];
({ status, d } = await call({}));
ck('3回呼ぶ・書き直しの頼みに取りこぼした主張だけが入る', sent.length === 3 && /入っていませんでした/.test(sent[2]) && /2\. （主張）腹筋を入れて肩が膝を追う/.test(sent[2]) && !/3\. （但し書き）/.test(sent[2].split('入っていませんでした')[1] || ''), sent[2] && sent[2].slice(-600));
ck('取りこぼしが減った書き直しを採る・料金は3回ぶん', JSON.parse(d.summary).sections.length === 2 && d.retried === 1 && d.steps === 3 && d.usage.promptTokenCount === 300 && /【書き直し】/.test(d.raw2), d);
sent.length = 0; replies = [C1, N(false), N(false)];
({ status, d } = await call({}));
ck('書き直しでも減らなければ1回目を採る・取りこぼしの番号を返す', sent.length === 3 && JSON.parse(d.summary).sections.length === 1 && JSON.stringify(d.missed) === '[2]' && /採らなかった/.test(d.raw2), d);

console.log('③ 1段目が空なら2段目を呼ばない');
sent.length = 0; replies = [JSON.stringify({ claims: [], core: '' })];
({ status, d } = await call({}));
ck('1回だけ呼び、失敗として返す（summary 無し＝保存されない・生の返事は raw1）', sent.length === 1 && status === 502 && /抜き出せませんでした/.test(d.error) && !d.summary && /claims/.test(d.raw1), d);

console.log('④ 2段目が JSON でなければ生の返事のまま・前の形の1段目も読む');
sent.length = 0; replies = [JSON.stringify({ claims: [['a', '0:10', '0:20', '主張']], core: 'c' }), 'これはJSONではない'];
({ status, d } = await call({}));
ck('summary は生の返事・raw1 も返す・書き直さない', d.summary === 'これはJSONではない' && /claims/.test(d.raw1) && sent.length === 2, d);

console.log('⑤ Pro の比較（model:"pro" のときだけ）');
sent.length = 0; urls.length = 0; replies = [C1, N(true)];
({ status, d } = await call({ model: 'pro' }));
ck('両方の段を gemini-3.1-pro-preview で呼ぶ（v53.218）・料金は Pro の単価（入力 $2・出力 $12）', urls.length === 2 && urls.every(u => /models\/gemini-3\.1-pro-preview:/.test(u)) && Math.abs(d.costUsd - (2 * (100 * 2 + 10 * 12) / 1e6)) < 3e-6, { urls, cost: d.costUsd });
ck('Gemini 3 は temperature 1.0（下げない）', temps.slice(-2).every(t => t === 1), temps.slice(-2));
sent.length = 0; urls.length = 0; deny = 'gemini-3.1-pro-preview'; replies = [C1, N(true)];
({ status, d } = await call({ model: 'pro' }));
ck('1つ目の Pro が使えなければ gemini-pro-latest で作り、2段目も同じモデル', status === 200 && urls.length === 3 && /gemini-3\.1-pro-preview/.test(urls[0]) && urls.slice(1).every(u => /models\/gemini-pro-latest:/.test(u)) && sent.length === 2, { status, urls, d });
sent.length = 0; urls.length = 0; deny = 'gemini-3.8-flash'; replies = [C1, N(true)];
({ status, d } = await call({}));
ck('3.8 Flash の名前が通らなければ、今まで動いていた 2.5 の名前で呼び直し、以後は 2.5 で呼ぶ（Pro は呼ばない）', status === 200 && urls.length === 3 && /gemini-3\.8-flash/.test(urls[0]) && urls.slice(1).every(u => /models\/gemini-2\.5-flash:/.test(u)) && !urls.some(u => /pro/.test(u)), { status, urls });
deny = null;
sent.length = 0; urls.length = 0; replies = [C1, N(true)];
({ status, d } = await call({ model: 'gpt-9' }));
ck('知らない名前は Flash のまま', urls.every(u => !/pro/.test(u)), urls);

console.log('⑦ 1段目の JSON の閉じかっこが崩れても読む（v53.226・オーナーの画面の返事そのまま）');
const BROKEN = '{"claims":[{"text":"膝を肩に引き寄せる","kind":"主張","at":[["0:00","0:10"]]},{"text":"体は天井に向けたまま角度をつける","kind":"主張","at":[["6:53","7:05"],["7:05","7:28"]}],"core":"スペースを占有させない（3:15「…だからこそ、常に膝を]}を…」）"}';
sent.length = 0; cfgs.length = 0; replies = [BROKEN, N(true)];
({ status, d } = await call({}));
const SB = (() => { try { return JSON.parse(d.summary); } catch (_) { return {}; } })();
ck('閉じかっこが1つ足りない1段目でも主張を読み、2段目へ進む', status === 200 && sent.length === 2 && Array.isArray(SB.claims) && SB.claims.length === 2 && /7:28/.test(JSON.stringify(SB.claims[1])), { status, d: d.error || SB.claims });
ck('文字列の中のかっこは触らない（core はそのまま）', SB.core === 'スペースを占有させない（3:15「…だからこそ、常に膝を]}を…」）', SB.core);
ck('1段目は形を指定して頼む（responseSchema・主張の種類は4つだけ）', !!(cfgs[0] && cfgs[0].responseSchema && cfgs[0].responseSchema.properties.claims && /但し書き/.test(JSON.stringify(cfgs[0].responseSchema))) && !(cfgs[1] && cfgs[1].responseSchema), cfgs.map(c => !!c.responseSchema));

console.log('⑨ Claude（Haiku・Sonnet）で作る（v53.230）');
{
  const cl = []; let clStop = 'end_turn', clReplies = [];
  const gf = globalThis.fetch;
  globalThis.fetch = async (url, o) => {
    if (!String(url).includes('api.anthropic.com')) return gf(url, o);
    const body = JSON.parse(o.body); cl.push({ body, headers: o.headers });
    const text = clReplies.shift() || '';
    const ev = [{ type: 'message_start', message: { model: body.model, usage: { input_tokens: 1000 } } },
      { type: 'content_block_delta', delta: { type: 'text_delta', text: text.slice(0, 5) } },
      { type: 'content_block_delta', delta: { type: 'text_delta', text: text.slice(5) } },
      { type: 'message_delta', delta: { stop_reason: clStop }, usage: { output_tokens: 2000 } }];
    return new Response(ev.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  };
  const envC = { GEMINI_API_KEY: 'x', ANTHROPIC_API_KEY: 'k' };
  const callC = async b => { const r = await W.__aiNote(envC, Object.assign({ transcript: '[0:10] knee to shoulder\n[3:15] occupy the space' }, b), '教則', 'ch', 'pl'); return { status: r.status, d: await r.json() }; };
  const NR = JSON.stringify(Object.assign(JSON.parse(N(true)), { title: '見直した' }));
  sent.length = 0; clReplies = [C1, N(true), NR];
  let { status: st, d: dc } = await callC({ model: 'haiku' });
  ck('Haiku: Claude を3回呼び（見直しの段つき） Gemini は呼ばない・モデル名・キー・temperature を送らない・stream', st === 200 && cl.length === 3 && sent.length === 0 && cl.every(c => c.body.model === 'claude-haiku-5-5' && c.headers['x-api-key'] === 'k' && c.body.temperature === undefined && c.body.stream === true && !c.body.fallbacks), { st, n: cl.length, g: sent.length, e: dc.error });
  ck('Haiku: 2段の頼み方は同じ（1段目に字幕・2段目に一覧と形）', /解説はまだ書かないでください/.test(cl[0].body.messages[0].content) && cl[1].body.messages[0].content.includes(JSON.stringify(W.__FORM)), '');
  ck('Haiku: 料金は Haiku の単価で3回ぶん（入力1000・出力2000 ×3）', Math.abs(dc.costUsd - 3 * (1000 * 0.10 + 2000 * 0.50) / 1e6) < 1e-12 && dc.usage.promptTokenCount === 3000 && dc.model === 'claude-haiku-5-5', { c: dc.costUsd, u: dc.usage });
  ck('v53.232: Haiku は考える量 high（output_config.effort・v53.237 で全段 high に戻した）', cl.every(c => c.body.output_config && c.body.output_config.effort === 'high'), cl.map(c => c.body.output_config));
  ck('v53.236: 段ごとのかかった時間と出力トークンを返す（timing）', Array.isArray(dc.timing) && dc.timing.map(x => x.step).join() === '1段目,2段目,見直し' && dc.timing.every(x => typeof x.ms === 'number' && x.out === 2000), dc.timing);
  ck('v53.233: 出力の上限は 128000（考えた分で上限に達して本文が空にならない）', cl.every(c => c.body.max_tokens === 128000), cl.map(c => c.body.max_tokens));
  const rv = cl[2].body.messages[0].content;
  ck('v53.234: 見直しの段に、案・主張の一覧・字幕・点検の項目（食い違い・表・例え・場面の1文・私・文の長さ・取りこぼし）を渡す', /校正係/.test(rv) && rv.includes(N(true).slice(0, 30)) && /膝は外に開いて肩へ寄せる/.test(rv) && /knee to shoulder/.test(rv) && /食い違う説明/.test(rv) && /場面ごとの表/.test(rv) && /読んですぐ場面が浮かぶか/.test(rv) && /例えは0〜2つ/.test(rv) && /本文の時刻はその1文だけ/.test(rv) && /「私」/.test(rv) && /40字/.test(rv) && /from に入っているか/.test(rv), rv.slice(0, 200));
  ck('v53.234: 見直した案を採る（reviewed・生の返事に【見直し】）', dc.reviewed === 1 && JSON.parse(dc.summary).title === '見直した' && /【見直し】/.test(dc.raw2 || ''), { r: dc.reviewed });
  const nb = JSON.parse(dc.summary || '{}');
  ck('Haiku: 返すノートは Gemini のときと同じ形（主張の一覧つき）', Array.isArray(nb.sections) && Array.isArray(nb.claims) && nb.claims.length === 3, nb);
  cl.length = 0; clReplies = [C1, N(true)];
  ({ status: st, d: dc } = await callC({ model: 'sonnet' }));
  ck('v53.234: Sonnet は見直さない（2回だけ）', cl.length === 2 && !dc.reviewed, cl.length);
  ck('Sonnet: claude-sonnet-5-5・断られたときはほかのモデルで答え直す（fallbacks）・Sonnet の単価', st === 200 && cl.every(c => c.body.model === 'claude-sonnet-5-5' && c.body.fallbacks === 'default' && /server-side-fallback/.test(c.headers['anthropic-beta'] || '') && !c.body.output_config) && Math.abs(dc.costUsd - 2 * (1000 * 2 + 2000 * 10) / 1e6) < 1e-12, { st, c: dc.costUsd });
  // v53.238（オーナー「3通りできるようにしろ」）: Haiku 考え少なめ＝全段 medium・見直しあり／Haiku 見直しなし＝全段 high・2回だけ
  cl.length = 0; clReplies = [C1, N(true), NR];
  ({ status: st, d: dc } = await callC({ model: 'haikum' }));
  ck('v53.238: Haiku 考え少なめは全段 effort medium・見直しの段あり・Haiku のモデルと単価', st === 200 && cl.length === 3 && cl.every(c => c.body.model === 'claude-haiku-5-5' && c.body.output_config && c.body.output_config.effort === 'medium') && dc.reviewed === 1 && Math.abs(dc.costUsd - 3 * (1000 * 0.10 + 2000 * 0.50) / 1e6) < 1e-12, cl.map(c => c.body.output_config));
  cl.length = 0; clReplies = [C1, N(true), NR];
  ({ status: st, d: dc } = await callC({ model: 'haikunr' }));
  ck('v53.238: Haiku 見直しなしは全段 effort high・2回だけ（見直さない）', st === 200 && cl.length === 2 && cl.every(c => c.body.output_config && c.body.output_config.effort === 'high') && !dc.reviewed && dc.timing.map(x => x.step).join() === '1段目,2段目', { n: cl.length, t: dc.timing });
  cl.length = 0; clReplies = [C1, N(true), N(false)];
  ({ status: st, d: dc } = await callC({ model: 'haiku' }));
  ck('v53.234: 見直しで主張の取りこぼしが増えたら採らず、前の案のまま', st === 200 && cl.length === 3 && !dc.reviewed && JSON.parse(dc.summary).sections.length === 2 && /【見直し（採らなかった）】/.test(dc.raw2 || ''), { r: dc.reviewed });
  cl.length = 0; clReplies = [C1, N(true), 'こわれた'];
  ({ status: st, d: dc } = await callC({ model: 'haiku' }));
  ck('v53.234: 見直しが読めなければ前の案のまま', st === 200 && !dc.reviewed && JSON.parse(dc.summary).title === 'T', { r: dc.reviewed });
  cl.length = 0; clStop = 'refusal'; clReplies = ['{}'];
  ({ status: st, d: dc } = await callC({ model: 'haiku' }));
  ck('断られたら失敗として返し、2段目を呼ばない', st === 502 && cl.length === 1 && /断られました/.test(dc.error || ''), { st, dc });
  clStop = 'end_turn'; cl.length = 0;
  const rN = await W.__aiNote({ GEMINI_API_KEY: 'x' }, { transcript: '[0:10] x', model: 'haiku' }, 't', '', ''); const dN = await rN.json();
  ck('キーが無ければ Claude を呼ばずに理由を返す', rN.status === 502 && cl.length === 0 && /ANTHROPIC_API_KEY/.test(dN.error || ''), dN);
  globalThis.fetch = gf;
}

console.log('⑧ 場面写真を選ぶ（v53.228）');
sent.length = 0; cfgs.length = 0; bodies.length = 0; replies = [JSON.stringify({ index: 3, reason: '膝と肩が見える' })];
let rs = await W.__shot(env, { images: ['QUJD', 'REVG', 'R0hJ'], name: '膝を肩へ', body: '本文 {{補足}}', steps: ['手順1'] });
let ds = await rs.json();
const pp = bodies[0]?.contents[0].parts || [];
ck('頼む文はオーナーの指定どおり・名前と説明と手順つき', /柔術の技の解説ノート用の写真を選びます。説明の内容が一番はっきり見える1枚の番号を答えてください。講師がカメラに向かって話しているだけのコマ、2人の体が重なって要点が見えないコマ、動きの途中でブレたコマは避けてください。JSON で \{"index": 番号, "reason": "理由"\} だけを返してください。/.test(pp[0]?.text || '') && /膝を肩へ/.test(pp[0].text) && /本文 補足/.test(pp[0].text) && /1\. 手順1/.test(pp[0].text), pp[0]?.text);
ck('写真は番号の札と一緒に画像として渡す・形を指定（index と reason）', pp.length === 7 && pp[1].text === '写真1' && pp[2].inlineData?.mimeType === 'image/jpeg' && pp[2].inlineData.data === 'QUJD' && !!cfgs[0]?.responseSchema?.properties?.index, pp.map(x => x.text || 'img'));
ck('番号を返す', rs.status === 200 && ds.index === 3 && ds.reason === '膝と肩が見える', ds);
replies = [JSON.stringify({ index: 9, reason: 'x' })];
rs = await W.__shot(env, { images: ['QUJD'], name: 'n', body: 'b' }); ds = await rs.json();
ck('候補の外の番号は受け取らない', rs.status === 502 && !ds.index, ds);
rs = await W.__shot(env, { images: [], name: 'n' }); ck('写真が無ければ AI を呼ばない', rs.status === 400);
rs = await W.__shot(env, { images: ['<script>'], name: 'n' }); ck('画像でない文字は送らない', rs.status === 400);

console.log('④ お手本の形');
const S = W.__SAMPLE;
console.log('⑥ 料金の概算（v53.220）: 音声も文字と同じ単価・古い環境変数を読まない');
const cA = W.__cost({ GEMINI_PRICE_IN: '0.30', GEMINI_PRICE_OUT: '2.50', GEMINI_PRICE_AUDIO: '1.00' }, { promptTokenCount: 1e6, candidatesTokenCount: 1e6, promptTokensDetails: [{ modality: 'AUDIO', tokenCount: 4e5 }] });
const exp = Date.now() >= Date.UTC(2027, 0, 1) ? 1.5 + 7.5 : 0.75 + 3.75;
ck('音声40万＋文字60万の入力・出力100万＝ 入力の単価×100万＋出力の単価×100万（音声も同じ単価・環境変数の古い値は使わない）', Math.abs(cA - exp) < 1e-6, { cA, exp });
ck('お手本は見本の5パート・札つき・from つき・AI の補足に印', S.sections.length === 5 && S.sections.every(x => x.name && x.body && x.clips.length && x.from.length) && /\{\{/.test(S.title) && S.table.by === 'ai', S.sections.map(x => x.name));

console.log('⑩ 新しい作り方（v53.249・source:ainote2）: 1回の呼び出しで1つの段だけ・Haiku・段ごとの考える量');
{
  const seen = [];
  globalThis.fetch = async (url, o) => { const b = JSON.parse(o.body); seen.push({ url: String(url), b });
    const ev = [{ type: 'message_start', message: { model: 'claude-haiku-5-5', usage: { input_tokens: 1000 } } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: '{"items":[{"ja":"x","quote":"q","kind":"手順","t":"0:10","e":"0:20"}]}' } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 200 } }];
    return new Response(ev.map(e => 'data: ' + JSON.stringify(e)).join('\n') + '\n', { status: 200 }); };
  const env2 = { ANTHROPIC_API_KEY: 'k' };
  let r = await W.__step2(env2, { step: 'ex', a: '0:00', b: '1:30', text: '[0:10] knee' }); let j = await r.json();
  ck('抜き出し: Haiku を1回・考える量 medium・JSON を読んで返す・料金', seen.length === 1 && seen[0].url.includes('api.anthropic.com') && seen[0].b.model === 'claude-haiku-5-5' && seen[0].b.output_config?.effort === 'medium' && !seen[0].b.thinking && j.json?.items?.length === 1 && Math.abs(j.costUsd - (1000 * 0.1 + 200 * 0.5) / 1e6) < 1e-12, { b: seen[0]?.b?.output_config, j });
  ck('抜き出しの頼み方に担当の区間と字幕が入る', /あなたの担当は 0:00〜1:30 の部分だけ/.test(seen[0].b.messages[0].content) && /\[0:10\] knee/.test(seen[0].b.messages[0].content));
  seen.length = 0; r = await W.__step2(env2, { step: 'ol', cl: '1. x', nSec: 3 }); j = await r.json();
  ck('骨組み: 考えない（thinking disabled）', seen[0].b.thinking?.type === 'disabled' && !seen[0].b.output_config, seen[0].b);
  seen.length = 0; r = await W.__step2(env2, { step: 'zz' });
  ck('知らない段は AI を呼ばずに断る', r.status === 400 && seen.length === 0);
  // 頼み方の文は実験（lab3_q3.mjs）と同じ。実験の道具があれば1文字ずつ比べる
  const lab = '/tmp/claude-0/s/470732673756/scratchpad/lab3_q3.mjs';
  if (fs.existsSync(lab)) {
    const L = fs.readFileSync(lab, 'utf8');
    const body = name => { const m = L.match(new RegExp(name + '[\\s\\S]*?`([\\s\\S]*?)`;')); return m ? m[1] : ''; };
    const p = W.__p2('ex', { a: 'AA', b: 'BB', text: 'TT' });
    const exL = body('const exPrompt').replace('${fmt(a)}', 'AA').replace("${j < cues.length ? fmt(b) : '最後'}", 'BB').replace('${span(a - V.ctxSec, b + V.ctxSec)}', 'TT');
    ck('抜き出しの頼み方は実験と1文字も違わない', p === exL, { p: p.slice(0, 80), exL: exL.slice(0, 80) });
  } else console.log('  - 実験の道具が無いので、頼み方の1文字ずつの比べは飛ばしました');
  // 役（v53.259）: 役の段があり、役を渡したときだけ抜き出し・土台・点検に役の決まりが入る。渡さなければ今までの文のまま
  const RB = { roles: [{ name: 'トップ', desc: 'パスする人' }, { name: 'ボトム', desc: 'ガードの人' }], scenes: [{ t: '0:10', e: '0:40', speaker: 'トップ' }] };
  const rp = W.__p2('role', { text: 'TT' });
  ck('役の段: トップ／ボトム → 攻める人／守る人 → その動画の役目、の順で名付けを頼み、講師が演じている役を場面ごとに返させる', /「トップ」と「ボトム」/.test(rp) && /「攻める人」と「守る人」/.test(rp) && /scenes/.test(rp) && rp.includes('TT'));
  const withR = ['ex', 'wr', 'ck'].map(st => W.__p2(st, Object.assign({ a: 'AA', b: 'BB', text: 'TT', name: 'n', type: '手順', mat: 'M', win: 'W', lines: 'L' }, RB)));
  const noR = ['ex', 'wr', 'ck'].map(st => W.__p2(st, { a: 'AA', b: 'BB', text: 'TT', name: 'n', type: '手順', mat: 'M', win: 'W', lines: 'L' }));
  ck('役を渡すと、抜き出し・土台・点検のどれにも役・場面・「自分／相手を主語に使わない」が入る', withR.every(p => /・トップ：パスする人/.test(p) && /0:10〜0:40 講師＝トップ/.test(p) && /「自分」「相手」「私」「僕」「こちら」を主語に使わない/.test(p)) && /誰が（役の名前）/.test(withR[1]) && /違えば ng/.test(withR[2]));
  ck('役を渡さなければ、役の決まりは入らない（今までの頼み方）', noR.every(p => !/役の名前/.test(p) && !/講師＝/.test(p)) && /誰が（自分／相手）/.test(noR[1]));
  ck('役が1つしか無ければ渡さないのと同じ', !/講師＝/.test(W.__p2('ex', { a: 'AA', text: 'TT', roles: [{ name: 'トップ' }] })));
}
console.log(fail ? `\n✗ ${fail}件 失敗` : '\n✓ 解説ノートのサーバー: すべて通過');
process.exit(fail ? 1 : 0);
