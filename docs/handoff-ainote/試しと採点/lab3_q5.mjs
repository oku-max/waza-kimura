// 実験3: 土台（字幕で確かめられることだけ）→ 点検（食い違いは消す）→ プラスアルファ（別枠・確かめて残す）
//   node lab3.mjs <srt> <outdir> [variant=json]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [srtPath, outDir, varJson] = process.argv.slice(2);
const V = Object.assign({ chunkSec: 90, maxChunks: 16, ctxSec: 180, exEffort: 'medium', olEffort: 'none', wrEffort: 'medium', ckEffort: 'medium', extra: true, model: 'claude-haiku-5-5' }, varJson ? JSON.parse(varJson) : {});
const KEY = process.env.ANTHROPIC_API_KEY;
const src = fs.readFileSync('/home/user/waza-kimura/_worker' + '.js', 'utf8');
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lab3-')), 'w.mjs');
fs.writeFileSync(tmp, src + '\nexport { _aiNoteJson as J };\n');
const W = await import(pathToFileURL(tmp).href);
const PRICE = { in: 0.10, out: 0.50 };
const fmt = s => { s = Math.floor(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const tsec = x => { const p = String(x || '').split(':').map(Number); return p.length === 2 ? p[0] * 60 + p[1] : p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : NaN; };
const cues = fs.readFileSync(srtPath, 'utf8').replace(/\r/g, '').split(/\n\n+/).map(b => {
  const L = b.split('\n'); const i = L.findIndex(l => /-->/.test(l)); if (i < 0) return null;
  const m = L[i].match(/(\d+):(\d+):(\d+)[,.](\d+)/); if (!m) return null;
  return { t: (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]), text: L.slice(i + 1).join(' ').trim() };
}).filter(c => c && c.text);
const squeeze = t => t.replace(/([^\x00-\x7F])\s+(?=[^\x00-\x7F])/g, '$1');
const line = c => `[${fmt(c.t)}] ${squeeze(c.text)}`;
const span = (a, b) => cues.filter(c => c.t >= a && c.t <= b).map(line).join('\n');
const log = []; let cost = 0, outTok = 0;
async function CG(prompt, effort) {
  const body = { model: V.model, max_tokens: 64000, stream: true, messages: [{ role: 'user', content: prompt }] };
  if (effort === 'none') body.thinking = { type: 'disabled' }; else if (effort) body.output_config = { effort };
  for (let tr = 0; ; tr++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body) });
    if (!res.ok) { const d = (await res.text()).slice(0, 300); if ((res.status === 429 || res.status >= 500) && tr < 4) { await new Promise(r => setTimeout(r, 4000 * (tr + 1))); continue; } return { error: 'HTTP ' + res.status + ' ' + d }; }
    let out = '', inT = 0, outT = 0, buf = ''; const dec = new TextDecoder(), rd = res.body.getReader();
    const take = l => { if (!l.startsWith('data:')) return; let j; try { j = JSON.parse(l.slice(5)); } catch (_) { return; } if (j.type === 'message_start') inT = j.message.usage.input_tokens; else if (j.type === 'content_block_delta' && j.delta.type === 'text_delta') out += j.delta.text; else if (j.type === 'message_delta' && j.usage) outT = j.usage.output_tokens; };
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } }
    const pin = inT > 100000 ? 0.5 : PRICE.in, pout = inT > 100000 ? 2.5 : PRICE.out;
    return { text: out, outT, cost: (inT * pin + outT * pout) / 1e6 };
  }
}
async function ask(step, prompt, effort) {
  const t0 = Date.now();
  for (let tr = 0; tr < 2; tr++) {
    const r = await CG(prompt, effort);
    cost += r.cost || 0; outTok += r.outT || 0;
    log.push({ step, sec: (Date.now() - t0) / 1000, out: r.outT, err: r.error });
    if (r.error) throw new Error(step + ': ' + r.error);
    const j = W.J(r.text); if (j) return j;
  }
  throw new Error(step + ': JSON が読めない');
}
const T0 = Date.now();
// ⓪ 役：この動画で技をかけ合う2人を、役目の名前で決める。講師が場面ごとにどちらを演じているかも決める
const roleP = `下は柔術の教則動画の字幕です。この動画で技をかけ合う2人を、この動画での役目で名前を付けてください（例：パスする人／ガードの人、攻める人／守る人、上の人／下の人。この動画に合う呼び方で）。
・roles：2つ。name は短く（8字まで）、desc はその役が何をする人か1文。
・scenes：講師が実演・説明している場面ごとに、講師（字幕の I・me・my・私・僕・こっち）がどちらの役として話しているか。t, e は行頭の m:ss をそのまま写す。分からない場面は speaker を "不明" にする。
・字幕で確かめられることだけ。出力は JSON のみ：{"roles":[{"name":"","desc":""}],"scenes":[{"t":"m:ss","e":"m:ss","speaker":""}]}

字幕：
${span(-1, 1e9)}`;
const RO = await ask('役', roleP, V.exEffort);
const roles = (RO && RO.roles || []).filter(r => r && r.name).slice(0, 2);
const scenes = (RO && RO.scenes || []).filter(x => x && x.speaker);
const roleTxt = roles.map(r => `・${r.name}：${r.desc || ''}`).join('\n');
const sceneTxt = scenes.map(x => `${x.t}〜${x.e} 講師＝${x.speaker}`).join('\n');
const ROLE_RULE = `役（この動画で技をかけ合う2人）：
${roleTxt}
講師がどちらの役として話しているか（場面ごと）：
${sceneTxt}
・誰が動くかは、必ず上の役の名前で書く。「自分」「相手」「私」「僕」「こちら」を主語に使わない。
・字幕の I・me・my・私・僕・こっち は、その時刻に講師が演じている役。you・相手・she・he は、その場面の言葉の流れで決める。
・誰の動きか確かめられなければ、その文は書かない。`;
const dur = cues[cues.length - 1].t - cues[0].t;
// ① 抜き出し：字幕で言っていることだけを、1項目ずつ根拠つきで
const CH = Math.max(V.chunkSec, Math.ceil(dur / V.maxChunks));
const chunks = [];
for (let i = 0; i < cues.length;) { const a = cues[i].t; let j = i; while (j < cues.length && cues[j].t < a + CH) j++; chunks.push([i, j]); i = j; }
const exPrompt = ([i, j]) => { const a = cues[i].t, b = j < cues.length ? cues[j].t : 1e9;
  return `下に柔術の教則動画の字幕（担当の部分とその前後）があります。あなたの担当は ${fmt(a)}〜${j < cues.length ? fmt(b) : '最後'} の部分だけです。
その部分で講師が言っていることを、字幕で確かめられる範囲だけで一覧にしてください。解説はまだ書きません。前後は、何の話か・誰の動きか・体のどこの話かをつかむためだけに読む。
いちばん大事な決まり：字幕に書かれていないことを足さない。推測・一般論・あなたの知識で補わない。聞き取れない・意味が取れない所は項目にしない（少なくてよい）。
・1項目＝講師が言った1つのこと（やり方の1手順／原則／理由／条件／失敗例／例外）。
・quote：根拠の講師の言葉を字幕からそのまま写す（短く・語を変えない）。
・ja：quote の意味を日本語1文で。主語（誰が動くか）は下の役の名前で書く。条件・順序・左右・上下・向き・体の部位は字幕のとおり。講師が理由を言っていなければ理由を書かない。英語の語を残さない。日本語の字幕なら音声認識の誤字・言い淀みだけを直す。
・日本語の字幕は音声認識なので誤字が多い。技名・用語の誤字は、文脈で確かに分かるときだけ柔術の正しい用語に直す（分からなければその項目は書かない）。誤字のまま書かない。
・講師が相手役に出した指示（「〜して」「〜してみて」）は自分の手順ではない。相手の動きとして書くか、書かない。
・講師が言い直した・撤回した所は、最後の言い方だけを使う。可能性・例の話（〜することもある）を、決まり・禁止に変えない。
・質疑応答は、質問の場面・条件（どんなときの話か）を同じ項目に入れる。
・kind：手順（やり方・動きの順番）／原則（考え方・概念・なぜ）／失敗（やってはいけないこと・よくある誤り）／但し書き（例外・条件）／雑談（あいさつ・宣伝・技の中身でないもの）。
・t, e：区間。行頭の m:ss をそのまま写す（5〜30秒）。
・出力は JSON のみ：{"items":[{"ja":"","quote":"","kind":"","t":"m:ss","e":"m:ss"}]}

${ROLE_RULE}

字幕：
${span(a - V.ctxSec, b + V.ctxSec)}`; };
const exs = await Promise.all(chunks.map((c, k) => ask('抜き出し' + (k + 1), exPrompt(c), V.exEffort)));
const seen = new Set();
const claims = exs.flatMap(x => (x && x.items) || []).filter(c => c && c.ja && c.kind !== '雑談' && !isNaN(tsec(c.t)))
  .filter(c => { const k = String(c.quote || c.ja).toLowerCase().replace(/[\s、。,.!?「」『』（）()\-—…]/g, '').slice(0, 40); if (seen.has(k)) return false; seen.add(k); return true; })
  .sort((x, y) => tsec(x.t) - tsec(y.t));
const tEx = (Date.now() - T0) / 1000;
// ② 骨組み：パートに分け、各パートが手順か原則かを決める
const cl = claims.map((c, i) => `${i + 1}. （${c.kind}）${c.ja}　${c.t}–${c.e}`).join('\n');
const nSec = Math.max(2, Math.min(12, Math.round(dur / 120)));
const olPrompt = `下は柔術の教則動画で講師が言ったことの一覧（時刻順）です。これを、話題の切れ目でパートに区切ってください。内容は書かず、区切り方だけを決めます。
・sections：時刻順に${nSec}パート前後。各パートは start（そのパートの最初の項目の番号）から、次のパートの start の手前まで。最初のパートの start は 1。
  話題が変わる所（別の技・別の場面・別の原則に移る所）で区切る。
  type：そのパートが主に「手順」（技のやり方を順に見せる）か「原則」（考え方・なぜを説明する）か。
  name：パートの見出し。その範囲の項目に書かれている言葉で短く（20字まで）。
・title：動画全体の題。一覧の言葉で20字まで。
・出力は JSON のみ：{"title":"","sections":[{"start":1,"name":"","type":"手順"}]}

一覧：
${cl}`;
let ol;
for (let tr = 0; tr < 2; tr++) { ol = await ask('骨組み', olPrompt, V.olEffort); if (ol && Array.isArray(ol.sections) && ol.sections.length) break; }
{ const st = [...new Map(ol.sections.map(x => [Number(x.start), x])).values()].filter(x => x.start >= 1 && x.start <= claims.length).sort((a, b) => a.start - b.start);
  if (!st.length || st[0].start !== 1) st.unshift({ start: 1, name: (st[0] && st[0].name) || '', type: (st[0] && st[0].type) || '原則' });
  ol.sections = st.map((x, k) => { const end = k + 1 < st.length ? st[k + 1].start - 1 : claims.length; const from = []; for (let n = x.start; n <= end; n++) from.push(n); return { name: x.name, type: x.type === '手順' ? '手順' : '原則', from }; }).filter(x => x.from.length); }
const tOl = (Date.now() - T0) / 1000;
// ③ 土台：パートごとに、項目だけから文を書く（1文ごとに根拠の番号）
const mat = ids => ids.map(n => { const c = claims[n - 1]; return `${n}. （${c.kind}）${c.ja}　${c.t}–${c.e}　原文 "${c.quote || ''}"`; }).join('\n');
const win = ids => { const ts = ids.flatMap(n => [tsec(claims[n - 1].t), tsec(claims[n - 1].e)]).filter(x => !isNaN(x)); return span(Math.min(...ts) - 20, Math.max(...ts) + 20); };
const wrPrompt = (s, k) => `柔術の教則動画の解説ノートの1パートを書きます。このパート：「${s.name}」（${s.type === '手順' ? '手順のパート' : '原則のパート'}）。
材料（講師が言ったこと）だけを使って書く。材料に無いこと（理由・順序・タイミング・体の使い方・場面・例え）を足さない。分かりやすくするための補足もここでは書かない。
材料どうしが食い違うときや、材料だけでは意味が通らないときは、その文を書かない（少なくてよい）。
${s.type === '手順'
  ? '・steps：やり方を、講師が見せた順番で1手ずつ。誰が（役の名前）・左右・上下・向きは材料のとおり（材料で分からなければ書かない）。\n・points：手順以外で講師が言った要点・理由・失敗・例外（あれば）。'
  : '・points：講師が言った原則・理由・条件・失敗・例外を1文ずつ。理由は講師が言ったものだけ。\n・steps：講師がやり方の順番を見せていれば、その順で（無ければ空）。'}
・各文に src（根拠の材料の番号）を付ける。1文は短く、日本語・です・ます調・やさしい言葉。英語の語を残さない。講師の「私」は書かない。誰が動くかは役の名前で書く（自分・相手・私・僕を使わない）。
・出力は JSON のみ：{"steps":[{"text":"","src":[1]}],"points":[{"text":"","src":[1]}]}

${ROLE_RULE}

材料：
${mat(s.from)}

字幕（材料の前後。何の話か・誰の動きかの確認用）：
${win(s.from)}`;
const drafts = await Promise.all(ol.sections.map((s, k) => ask('土台' + (k + 1), wrPrompt(s, k), V.wrEffort)));
// ④ 点検：1文ずつ字幕と突き合わせ、食い違う・確かめられない文は消す
const ckPrompt = (s, d) => { const all = [...(d.steps || []).map((x, i) => ({ id: 's' + (i + 1), ...x })), ...(d.points || []).map((x, i) => ({ id: 'p' + (i + 1), ...x }))];
  return { all, prompt: `あなたは柔術の解説ノートの事実確認係です。下の各文が、字幕の講師の言葉で確かめられるかを1文ずつ判定してください。
ok：字幕で講師がそう言っている（言い換えは可）。
ng：字幕と食い違う（主語・自分と相手・左右・上下・順序・条件・体の部位の取り違え、講師が否定したことを肯定）か、字幕で確かめられないこと（講師が言っていない理由・順序・場面・一般論）が入っている。
音声認識の誤字のまま書かれた語・意味の通らない語も ng。
誰が動くか：各文の動作をしている役が、字幕のその場面で実際にその動作をしている人と同じか、1文ずつ確かめる（講師がどちらの役で話しているかは下の表）。違えば ng。
迷ったら ng。出力は JSON のみ：{"v":[{"id":"s1","ok":true,"why":""}]}

${ROLE_RULE}

文：
${all.map(x => `${x.id}: ${x.text}`).join('\n')}

字幕：
${win(s.from)}` }; };
const checked = await Promise.all(ol.sections.map(async (s, k) => {
  const d = drafts[k] || {}; const { all, prompt } = ckPrompt(s, d);
  if (!all.length) return { steps: [], points: [], dropped: [] };
  let v; try { v = await ask('点検' + (k + 1), prompt, V.ckEffort); } catch (e) { v = { v: [] }; }
  const okMap = new Map((v.v || []).map(x => [x.id, x]));
  const keep = x => okMap.has(x.id) && okMap.get(x.id).ok === true;
  return { steps: all.filter(x => x.id[0] === 's' && keep(x)).map(({ text, src }) => ({ text, src })), points: all.filter(x => x.id[0] === 'p' && keep(x)).map(({ text, src }) => ({ text, src })),
    dropped: all.filter(x => !keep(x)).map(x => ({ text: x.text, why: (okMap.get(x.id) || {}).why || '判定なし' })) };
}));
// ⑤ プラスアルファ：点検を通った土台にだけ、言い換え・例えを別枠で。意味を変えていないか確かめて残す
let extras = ol.sections.map(() => null);
if (V.extra) {
  extras = await Promise.all(ol.sections.map(async (s, k) => {
    const c = checked[k]; const base = [...c.steps.map((x, i) => `${i + 1}. ${x.text}`), ...c.points.map(x => '・' + x.text)].join('\n');
    if (!base) return null;
    let ex; try { ex = await ask('補足' + (k + 1), `下は柔術の解説ノートの1パート「${s.name}」の本文です（事実確認済み）。読む人の理解を助ける補足を1つだけ考えてください。
・身近な動作に置き換えた例え、または別の言い方での言い換え。読んですぐ場面が浮かぶものだけ。
・本文に無い事実（理由・順序・体の使い方・効果）を足さない。本文の意味を変えない・強めない。
・良い補足が無ければ {"text":""} を返す（無理に作らない）。
・日本語・です・ます調・2文まで。出力は JSON のみ：{"text":""}

本文：
${base}`, V.wrEffort); } catch (e) { return null; }
    if (!ex || !ex.text) return null;
    let ck; try { ck = await ask('補足点検' + (k + 1), `次の「補足」は、「本文」の意味を変えたり、本文に無い事実（理由・順序・体の使い方・効果）を足したりしていますか。誤解を招く例えも ng。迷ったら ng。
出力は JSON のみ：{"ok":true,"why":""}
本文：
${base}
補足：
${ex.text}`, V.ckEffort); } catch (e) { return null; }
    return ck && ck.ok === true ? ex.text : null;
  }));
}
const tot = c => c.steps.length + c.points.length;
const mixP = Math.round(100 * ol.sections.reduce((a, s, k) => a + (s.type === '手順' ? tot(checked[k]) : 0), 0) / Math.max(1, ol.sections.reduce((a, s, k) => a + tot(checked[k]), 0)));
const note = { title: ol.title, mix: `手順${Math.round(mixP / 10)}割・原則${10 - Math.round(mixP / 10)}割`,
  roles, scenes,
  sections: ol.sections.map((s, k) => ({ name: s.name, type: s.type, from: s.from, steps: checked[k].steps, points: checked[k].points, extra: extras[k] || '', dropped: checked[k].dropped })).filter(s => s.steps.length || s.points.length),
  claims };
const wall = (Date.now() - T0) / 1000;
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'note.json'), JSON.stringify({ note, log, cost, outTok, wall, V }, null, 1));
const nd = checked.reduce((a, c) => a + c.dropped.length, 0), nk = checked.reduce((a, c) => a + tot(c), 0);
console.log(`${fmt(wall)}（抜き出し ${fmt(tEx)}・骨組みまで ${fmt(tOl)}）出力 ${outTok}・$${cost.toFixed(4)}・区切り ${chunks.length}・教え ${claims.length}・残した文 ${nk}・消した文 ${nd}・補足 ${extras.filter(Boolean).length}・${note.mix}`);
