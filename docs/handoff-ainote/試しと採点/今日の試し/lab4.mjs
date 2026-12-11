// 実験4: 正確さの段（役・抜き出し）＋ 前の読みやすい書き方（段落・表・札）＋ 点検（直す・消す・見出しも）
//   node lab4.mjs <srt> <outdir> [scenes.json]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [srtPath, outDir, scenesPath] = process.argv.slice(2);
const KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = 'claude-haiku-5-5', PRICE = { in: 0.10, out: 0.50 };
const src = fs.readFileSync('/home/user/waza-kimura/_worker' + '.js', 'utf8');
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lab4-')), 'w.mjs');
fs.writeFileSync(tmp, src + '\nexport { _aiNoteJson as J, _aiNote2Prompt as P2, AINOTE_FORM as FORM };\n');
const W = await import(pathToFileURL(tmp).href);
const fmt = s => { s = Math.floor(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const tsec = x => { const p = String(x || '').split(':').map(Number); return p.length === 2 ? p[0] * 60 + p[1] : p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : NaN; };
const cues = fs.readFileSync(srtPath, 'utf8').replace(/\r/g, '').split(/\n\n+/).map(b => {
  const L = b.trim().split('\n'); const i = L.findIndex(l => /-->/.test(l)); if (i < 0) return null;
  const m = L[i].match(/(\d+):(\d+):(\d+)[,.](\d+)/); if (!m) return null;
  return { t: (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]), text: L.slice(i + 1).join(' ').trim() };
}).filter(c => c && c.text);
const squeeze = t => t.replace(/([^\x00-\x7F])\s+(?=[^\x00-\x7F])/g, '$1');
const line = c => `[${fmt(c.t)}] ${squeeze(c.text)}`;
const span = (a, b) => cues.filter(c => c.t >= a && c.t <= b).map(line).join('\n');
const ALL = span(-1, 1e9);
const log = []; let cost = 0, outTok = 0;
async function CG(prompt, effort) {
  const body = { model: MODEL, max_tokens: 64000, stream: true, messages: [{ role: 'user', content: prompt }] };
  if (effort === 'none') body.thinking = { type: 'disabled' }; else if (effort) body.output_config = { effort };
  for (let tr = 0; ; tr++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(body) });
    if (!res.ok) { const d = (await res.text()).slice(0, 300); if ((res.status === 429 || res.status >= 500) && tr < 4) { await new Promise(r => setTimeout(r, 4000 * (tr + 1))); continue; } return { error: 'HTTP ' + res.status + ' ' + d }; }
    let out = '', inT = 0, outT = 0, buf = ''; const dec = new TextDecoder(), rd = res.body.getReader();
    const take = l => { if (!l.startsWith('data:')) return; let j; try { j = JSON.parse(l.slice(5)); } catch (_) { return; } if (j.type === 'message_start') inT = j.message.usage.input_tokens; else if (j.type === 'content_block_delta' && j.delta.type === 'text_delta') out += j.delta.text; else if (j.type === 'message_delta' && j.usage) outT = j.usage.output_tokens; };
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } }
    return { text: out, outT, cost: (inT * PRICE.in + outT * PRICE.out) / 1e6 };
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
// ⓪ 役：映像の結果があればそれ（本番の Drive と同じ）、無ければ字幕から（本番の role 段と同じ頼み方）
let roles, scenes;
if (scenesPath) {
  const sc = JSON.parse(fs.readFileSync(scenesPath, 'utf8'));
  roles = [{ name: 'トップ', desc: '上から攻める・パスする側' }, { name: 'ボトム', desc: '下でガードする側' }];
  scenes = sc.filter(x => x.position === 'top' || x.position === 'bottom').map(x => ({ t: x.t, e: x.e, speaker: x.position === 'top' ? 'トップ' : 'ボトム' }));
} else {
  const R = await ask('役', W.P2('role', { text: ALL }), 'medium');
  roles = (R.roles || []).slice(0, 2); scenes = R.scenes || [];
}
const RB = { roles, scenes };
// ① 抜き出し（本番と同じ頼み方）
const dur = cues[cues.length - 1].t - cues[0].t;
const CH = Math.max(90, Math.ceil(dur / 16));
const chunks = [];
for (let i = 0; i < cues.length;) { const a = cues[i].t; let j = i; while (j < cues.length && cues[j].t < a + CH) j++; chunks.push([i, j]); i = j; }
const exs = await Promise.all(chunks.map(([i, j], k) => { const a = cues[i].t, b = j < cues.length ? cues[j].t : null;
  return ask('抜き出し' + (k + 1), exFix(W.P2('ex', Object.assign({ a: fmt(a), b: b == null ? '' : fmt(b), text: span(a - 180, (b == null ? 1e9 : b) + 180) }, RB))), 'medium'); }));
// ①' 役の点検（抜き出しの直後・区切りごと）：誰が動いたかだけを1項目ずつ確かめ、直す／消す
function exFix(s0) { return s0.replace('・講師が相手役に出した指示（「〜して」「〜してみて」）は自分の手順ではない。相手の動きとして書くか、書かない。', '・「〜してください」「〜して」は、誰に向けた言葉かを見る。「受けの人は」「相手は」のように相手を名指ししていれば相手の役の動き。名指しが無ければ、視聴者に向けた言葉＝講師と同じ役の動きとして書く。'); }
const rcP = (items, win) => `下は柔術の教則動画から抜き出した項目です。各項目の「誰が動くか」だけを、字幕と下の表で確かめてください。
各項目について次を書く：
・ins：その時刻に講師が演じている役（下の表から）
・who：字幕でその動作をしているのは「講師」か「相手」か（講師＝I・me・my・私・僕・こっち、または名指しの無い「〜してください」。相手＝you を除く相手・受けの人・彼・she・he・名前で呼ばれた人）
・role：その動作をしている役の名前（who が講師なら ins、相手ならもう一方の役）
・r：項目の文の主語の役が role と同じなら ok。違えば fix（直した文を fix に）。誰の動きか字幕で決められなければ drop。
出力は JSON のみ：{"v":[{"id":1,"ins":"","who":"","role":"","r":"ok|fix|drop","fix":""}]}

${RR}

項目：
${items.map(x => `${x.id}. [${x.t}] ${x.ja}　原文 "${x.quote || ''}"`).join('\n')}

字幕：
${win}`;
const seen = new Set();
const claims = exs.flatMap(x => (x && x.items) || []).filter(c => c && c.ja && c.kind !== '雑談' && !isNaN(tsec(c.t)))
  .filter(c => { const k = String(c.quote || c.ja).toLowerCase().replace(/[\s、。,.!?「」『』（）()\-—…]/g, '').slice(0, 40); if (seen.has(k)) return false; seen.add(k); return true; })
  .sort((x, y) => tsec(x.t) - tsec(y.t));
const RR = (() => { const s = W.P2('ex', Object.assign({ a: '0:00', b: '', text: '' }, RB)); const i = s.indexOf('役（この動画で'); return i < 0 ? '' : s.slice(i, s.indexOf('\n\n字幕：', i)).trim(); })();
const rcLog = [];
if (RR) {
  const groups = chunks.map(([i, j]) => { const a = cues[i].t, b = j < cues.length ? cues[j].t : 1e9; return claims.map((c, n) => ({ n, c })).filter(({ c }) => tsec(c.t) >= a && tsec(c.t) < b); }).filter(g => g.length);
  const vs = await Promise.all(groups.map((g, k) => { const ts = g.map(({ c }) => tsec(c.t)); return ask('役の点検' + (k + 1), rcP(g.map(({ n, c }) => ({ id: n + 1, t: c.t, ja: c.ja, quote: c.quote })), span(Math.min(...ts) - 60, Math.max(...ts) + 60)), 'medium').catch(() => ({ v: [] })); }));
  const drop = new Set();
  vs.flatMap(v => v.v || []).forEach(x => { const c = claims[Number(x.id) - 1]; if (!c) return; if (x.r === 'fix' && x.fix) { rcLog.push({ id: x.id, from: c.ja, to: x.fix, ins: x.ins, who: x.who }); c.ja = x.fix; } else if (x.r === 'drop') { rcLog.push({ id: x.id, from: c.ja, to: '（消した）', ins: x.ins, who: x.who }); drop.add(c); } });
  for (let n = claims.length - 1; n >= 0; n--) if (drop.has(claims[n])) claims.splice(n, 1);
}
const cl = claims.map((c, i) => `${i + 1}. （${c.kind}）${c.ja}　${c.t}–${c.e}　原文 "${c.quote || ''}"`).join('\n');
// ② 書く：前の作り方の形（段落・場面の表・中身の分かる札）で、ノート全体を1回で
const nSec = Math.max(2, Math.min(7, Math.round(dur / 70)));
const wrP = `あなたは柔術の指導経験が豊富なコーチです。学ぶ人のための「解説ノート」を書いてください。要約ではありません。道場の先輩が横で解説してくれるような、咀嚼したノートです。

材料は2つだけ：
・講師が言ったことの一覧（字幕から抜き出し、確かめたもの。番号つき）
・字幕（時刻と細部の確認用）

書き方：
・title：章の核を一言で。20字まで。話題の名前ではなく主張にする。「です・ます」で終えない。
・lead：この章の核心・意外な点を1〜2文。要の語は **語** で囲む。
・table：講師が場面（相手の動き・状況）ごとにやり方を変えて話しているときだけ、場面ごとの表にする（列は「場面 → とる形 → なぜ」）。行は講師が話した場面だけ。無ければ null。by は "ai"。
・sections：${nSec}パート前後。1パート＝1つのまとまった教え（原則、または1つの技の流れ）。並びは理解しやすい順。
  name：そのパートの中身を、学ぶ人がそのまま実行できる言い切りで（「〜する」「〜しない」。命令形・呼びかけは使わない）。**name は、そのパートの body に書いた中身だけを言う**（body に無いことを見出しにしない）。
  body：3〜5文の、つながった文章（箇条書きにしない）。何をするか・なぜそうなるか・間違えるとどうなるか。文と文を「だから」「そうすると」「ただし」でつなぐ。
    使ってよい事実は一覧と字幕にあることだけ。講師が言っていない理由・前提・例えを入れるときは、その部分を {{ }} で囲む（一覧にあることは言い換えていても囲まない）。
    実演・実戦の場面が材料にあれば「m:ss の場面で〜」を1文入れる（時刻は一覧からそのまま）。
  clips：使った材料の区間から1〜3個をそのまま写す。ラベルは、その区間で何が分かるかが読める10〜20字（「説明」「実戦の場面」だけにしない）。
  from：そのパートで使った一覧の番号を全部。
・一覧の項目（手順・原則・失敗・但し書き）は、どれも必ずどこかのパートの from に入れる。
・pitfalls：「やりがちなこと → どうなるか」2〜4個（一覧の失敗・講師の注意から）。
・check：場面を出して理屈で答えさせる問い2〜3個。答えは理由まで。
・例え話はノート全体で0〜2つ。すぐ場面が浮かぶものだけ。無理に作らない。
・日本語・です・ます調・やさしい言葉・1文は40字前後。説明書や論文のような硬い言い回しを避ける。カタカナ語には意味の分かる日本語を添える。講師の「私」は書かない。
${RR ? '・誰が動くかは下の役の名前で書く。ただし同じ人の動きが続く文では主語をくり返さない（日本語として自然に省く）。\n' : ''}・時刻は一覧か字幕にある m:ss をそのまま写す。字幕に出てこない技・姿勢・場面を書かない。
・出力は JSON のみ。形は下のとおり（〔 〕は何を書くかの説明。〔 〕ごと中身に置き換える）：
${JSON.stringify({ title: W.FORM.title, lead: W.FORM.lead, table: W.FORM.table, sections: W.FORM.sections, pitfalls: W.FORM.pitfalls, check: W.FORM.check })}
${RR ? '\n' + RR + '\n' : ''}
講師が言ったことの一覧：
${cl}

字幕：
${ALL}`;
const draft = await ask('書く', wrP, 'high');
// ③ 点検：パートごとに、見出し・本文の1文ずつ・札を字幕と突き合わせて「そのまま／直す／消す」
const sents = t => String(t || '').match(/[^。！？]+[。！？]?/g)?.map(s => s.trim()).filter(Boolean) || [];
const winOf = s => { const ids = (s.from || []).filter(n => claims[n - 1]); const ts = ids.flatMap(n => [tsec(claims[n - 1].t), tsec(claims[n - 1].e)]).concat((s.clips || []).flatMap(c => [tsec(c[0]), tsec(c[1])])).filter(x => !isNaN(x));
  return ts.length ? span(Math.min(...ts) - 30, Math.max(...ts) + 30) : ALL; };
const ckP = (s, items) => `あなたは柔術の解説ノートの事実確認係です。下の「パート」の各項目を、字幕で確かめてください。
各項目について：
・ok：字幕の講師の言葉と合っている（言い換えは可）。{{ }} で囲んだ部分は講師の言葉でなくてよいが、字幕と食い違わず、技の説明として正しいこと。
・fix：直せば合う。fix に直した文を書く（同じ長さ・同じ書き方。{{ }} の印は残す）。
・drop：字幕と食い違い直せない、または字幕で確かめられない（講師が言っていないことが {{ }} 無しで書かれている）。
とくに見ること：誰の動きか（役の取り違え）・左右・上下・順序・条件・体の部位・講師が否定したことを肯定していないか。音声認識の誤字のままの語。
見出し（id が h）：そのパートの本文の中身と合っているか、字幕のその場面の話か。合わなければ本文に合う見出しを fix に書く（20字まで・言い切り）。
札（id が c で始まる）：ラベルがその区間の字幕の中身と合っているか。合わなければ fix。
迷ったら drop。出力は JSON のみ：{"v":[{"id":"","r":"ok|fix|drop","fix":"","why":""}]}
${RR ? '\n' + RR + '\n' : ''}
パート：
${items.map(x => `${x.id}: ${x.text}`).join('\n')}

字幕：
${winOf(s)}`;
const secs = Array.isArray(draft.sections) ? draft.sections : [];
const checked = await Promise.all(secs.map(async (s, k) => {
  const items = [{ id: 'h', text: s.name }, ...sents(s.body).map((t, i) => ({ id: 'b' + (i + 1), text: t })), ...(s.clips || []).map((c, i) => ({ id: 'c' + (i + 1), text: `${c[0]}–${c[1]} ${c[2]}` }))];
  let v; try { v = await ask('点検' + (k + 1), ckP(s, items), 'medium'); } catch (e) { v = { v: [] }; }
  const m = new Map((v.v || []).map(x => [x.id, x]));
  const res = id => m.get(id) || { r: 'drop', why: '判定なし' };
  const changes = [];
  const out = Object.assign({}, s);
  const h = res('h'); if (h.r === 'fix' && h.fix) { changes.push({ id: 'h', from: s.name, to: h.fix, why: h.why }); out.name = h.fix; }
  const body = sents(s.body).map((t, i) => { const r = res('b' + (i + 1)); if (r.r === 'ok') return t; if (r.r === 'fix' && r.fix) { changes.push({ id: 'b' + (i + 1), from: t, to: r.fix, why: r.why }); return r.fix; } changes.push({ id: 'b' + (i + 1), from: t, to: '（消した）', why: r.why }); return ''; }).filter(Boolean);
  out.body = body.join('');
  out.clips = (s.clips || []).map((c, i) => { const r = res('c' + (i + 1)); if (r.r === 'ok') return c; if (r.r === 'fix' && r.fix) { const lb = r.fix.replace(/^\S+–\S+\s*/, ''); changes.push({ id: 'c' + (i + 1), from: c[2], to: lb, why: r.why }); return [c[0], c[1], lb]; } changes.push({ id: 'c' + (i + 1), from: c[2], to: '（消した）', why: r.why }); return null; }).filter(Boolean);
  out.changes = changes;
  return out;
}));
// 表・よくある失敗・理解チェックもまとめて点検
const extra = [...((draft.table && draft.table.rows) || []).map((r, i) => ({ id: 't' + (i + 1), text: (Array.isArray(r) ? r : (r && r.c) || []).join(' ／ ') })),
  ...(draft.pitfalls || []).map((p, i) => ({ id: 'p' + (i + 1), text: p })), ...(draft.check || []).map((q, i) => ({ id: 'q' + (i + 1), text: `問い：${q.q}　答え：${q.a}` }))];
let ex2 = { v: [] }; if (extra.length) try { ex2 = await ask('点検（表など）', ckP({ from: claims.map((_, i) => i + 1) }, extra), 'medium'); } catch (e) {}
const m2 = new Map((ex2.v || []).map(x => [x.id, x]));
const keep2 = id => { const r = m2.get(id); return r && r.r === 'ok'; };
const note = { title: draft.title, lead: draft.lead,
  table: draft.table && draft.table.rows ? Object.assign({}, draft.table, { rows: draft.table.rows.filter((_, i) => keep2('t' + (i + 1))) }) : null,
  sections: checked.filter(s => s.body), pitfalls: (draft.pitfalls || []).filter((_, i) => keep2('p' + (i + 1))), check: (draft.check || []).filter((_, i) => keep2('q' + (i + 1))),
  rcLog, extraDropped: extra.filter(x => !keep2(x.id)).map(x => ({ text: x.text, why: (m2.get(x.id) || {}).why || '判定なし' })), roles, scenes, claims };
const wall = (Date.now() - T0) / 1000;
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'note.json'), JSON.stringify({ note, draft, log, cost, outTok, wall }, null, 1));
console.log(`${fmt(wall)} 出力 ${outTok}・$${cost.toFixed(4)}・項目 ${claims.length}・パート ${note.sections.length}`);
