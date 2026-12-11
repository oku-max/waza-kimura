// 解説ノートの試し5（2026-12-11・オーナー決定: 今日の試し lab4 を土台に、①主語を「講師」「受けの人」に ②点検は消すではなく直す ③範囲全体を1回で書く）
//   node tools/ainote-lab5.mjs <字幕.srt> <出力ディレクトリ> [--tier A|B] [--positions 講師の上下.json] [--name 動画名]
//   A: 全部 Haiku（抜き出し medium・役の点検 medium・書く high・点検 medium）
//   B: 抜き出しと役の点検だけ Sonnet（考える量は既定）、書く・点検は Haiku
//   ANTHROPIC_API_KEY が要る。LAB5_MOCK=1 なら AI を呼ばず偽の返事で流れだけ踏む（料金なし）。
//   出力: <出力>/note.json（ノート・下書き・直した文の一覧・時間・トークン・料金・数えたもの）
//   アプリのデータには何も書かない。頼み方の文（PROMPTS）は、採ると決まったら _worker.js の _aiNote2Prompt にそのまま写す。
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = { tier: 'A', positions: '', name: '' };
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--tier') opt.tier = String(args[++i] || 'A').toUpperCase();
  else if (args[i] === '--positions') opt.positions = args[++i] || '';
  else if (args[i] === '--name') opt.name = args[++i] || '';
  else pos.push(args[i]);
}
const [srtPath, outDir] = pos;
if (!srtPath || !outDir) { console.log('使い方: node tools/ainote-lab5.mjs <字幕.srt> <出力ディレクトリ> [--tier A|B] [--positions 上下.json] [--name 動画名]'); process.exit(1); }
const MOCK = process.env.LAB5_MOCK === '1';
const KEY = process.env.ANTHROPIC_API_KEY;
if (!KEY && !MOCK) { console.log('ANTHROPIC_API_KEY がありません'); process.exit(1); }

// ── モデルと単価（100万トークンあたりのドル。Haiku 5.5 は入力10万トークンまで 0.10/0.50、超えると 0.50/2.50。Sonnet 5.5 は 2/10） ──
const MODELS = {
  haiku: { id: 'claude-haiku-5-5', price: inT => inT > 100000 ? { in: 0.5, out: 2.5 } : { in: 0.10, out: 0.50 } },
  sonnet: { id: 'claude-sonnet-5-5', price: () => ({ in: 2, out: 10 }), fallbacks: true },
};
// 段ごとのモデルと考える量。B は抜き出し（ex）と役の点検（rc）だけ Sonnet（考える量は既定のまま）
const TIERS = {
  A: { ex: ['haiku', 'medium'], rc: ['haiku', 'medium'], wr: ['haiku', 'high'], ck: ['haiku', 'medium'] },
  B: { ex: ['sonnet', ''], rc: ['sonnet', ''], wr: ['haiku', 'high'], ck: ['haiku', 'medium'] },
  // C（2026-12-11 オーナー決定「Haiku 一本で、多少スカスカでも間違いがない方がいい」）: 全部 Haiku。講師が言ったことだけを出典（項目の番号）つきで書き、
  //   点検は文ごとに「その文が引いた項目とその引用」だけで確かめる。抜き出しの点検は主語に加えて「引用と合っているか」も見る。例え・補足（{{ }}）は無し
  C: { ex: ['haiku', 'medium'], rc: ['haiku', 'medium'], wr: ['haiku', 'high'], ck: ['haiku', 'medium'], strict: true },
  // D（2026-12-12 オーナー「嘘が5分あたり1個以下・Haiku だけ・しょぼくていいが嘘は無し」）: C から、嘘の入り口を減らすものだけ変える。
  //   抜き出しは訳さない（講師の言葉を字幕の言語のまま写す）／日本語にするのは書く段の1回だけ／点検は日本語の文を講師の原文と直に比べる／
  //   主語を直すための役の点検は無くす（訳さないので要らない）／書く段の考える量は medium
  D: { ex: ['haiku', 'medium'], rc: null, wr: ['haiku', 'medium'], ck: ['haiku', 'medium'], strict: true, raw: true },
};
const TIER = TIERS[opt.tier];
if (!TIER) { console.log('--tier は A・B・C・D'); process.exit(1); }
const STRICT = !!TIER.strict, RAW = !!TIER.raw;

// ── 字幕 ──
const fmt = s => { s = Math.floor(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const tsec = x => { const p = String(x || '').split(':').map(Number); if (p.some(n => !isFinite(n))) return NaN; return p.length === 2 ? p[0] * 60 + p[1] : p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : NaN; };
// 日本語・中国語の文字の隣の半角の空白だけを取る（音声認識の字幕が語のかけらを空白でつなぐため。アプリの _cjkJoin と同じ考え）
const squeeze = t => String(t).replace(/([^\x00-\x7F])\s+(?=[^\x00-\x7F])/g, '$1');
const cues = fs.readFileSync(srtPath, 'utf8').replace(/\r/g, '').split(/\n\n+/).map(b => {
  const L = b.trim().split('\n'); const i = L.findIndex(l => /-->/.test(l)); if (i < 0) return null;
  const m = L[i].match(/(\d+):(\d+):(\d+)[,.](\d+)/); if (!m) return null;
  return { t: (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]), text: squeeze(L.slice(i + 1).join(' ').trim()) };
}).filter(c => c && c.text);
if (!cues.length) { console.log('字幕を読めませんでした'); process.exit(1); }
const line = c => `[${fmt(c.t)}] ${c.text}`;
const span = (a, b) => cues.filter(c => c.t >= a && c.t <= b).map(line).join('\n');
const ALL = span(-1, 1e9);
const dur = cues[cues.length - 1].t - cues[0].t;

// ── 講師の位置（映像から・あれば）: [{t,e,position}] の上下だけを使う ──
let positions = [];
if (opt.positions) {
  const raw = JSON.parse(fs.readFileSync(opt.positions, 'utf8'));
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw.segments) ? raw.segments : [];
  positions = arr.filter(x => x && (x.position === 'top' || x.position === 'bottom')).map(x => ({ t: tsec(x.t), e: tsec(x.e), p: x.position })).filter(x => !isNaN(x.t) && !isNaN(x.e) && x.e > x.t);
}
const GLOSS = fs.existsSync(new URL('../docs/ainote-trial-2026-12-11/用語カタカナ.txt', import.meta.url)) ? fs.readFileSync(new URL('../docs/ainote-trial-2026-12-11/用語カタカナ.txt', import.meta.url), 'utf8').split('\n').filter(l => l && !l.startsWith('#')).join('\n') : '';
const glossBlock = () => STRICT && GLOSS ? `\n柔術の英語の用語は訳さず、下のカタカナのまま書く（説明を足さない。一覧に無い技・動きの名前も、字幕の呼び方をカタカナにするだけで訳さない）：\n${GLOSS}\n` : '';
const posLine = x => `${fmt(x.t)}〜${fmt(x.e)} 講師が${x.p === 'top' ? '上' : '下'}（受けの人が${x.p === 'top' ? '下' : '上'}）`;

// ── 頼み方の文（採ると決まったら _worker.js にそのまま写す） ──
// 主語の決まり（変えること1）: 主語は「講師」「受けの人」だけ。映像の上下は主語に使わず、理解のためだけに渡す
function rolesBlock() {
  return `主語（誰が動くか）の決まり：
・この動画の2人は「講師」（説明している人）と「受けの人」（技を受ける相手）。文の主語はこの2つだけで書く。「トップ」「ボトム」「自分」「相手」「私」「僕」「こちら」を主語に使わない。
・字幕の 僕・私・こっち・I・me・my は講師。受け・受けの人・相手・he・she・名前で呼ばれた人は受けの人。
・誰の動きか字幕で確かめられなければ、主語を補わない。${positions.length ? `
講師の位置（映像から・動画の経過時間）：
${positions.map(posLine).join('\n')}
・この位置は主語に使わない。誰が上で誰が下かを理解するためだけに読む。` : ''}`;
}
const FORM = {
  title: '〔講師の核を、話題の名前ではなく主張の一言で。20字まで。「です・ます」で終えない〕',
  lead: '〔核心にある緊張・意外な点を1〜2文。要の語は **語** で囲む〕',
  table: { by: 'ai', cols: ['〔相手の動き・場面〕', '〔とる形〕', '〔なぜそうするか（効く理由）〕'], rows: [['〔場面A〕', '〔…〕', '〔…〕'], ['〔場面B〕', '〔…〕', '〔…〕'], ['〔場面C〕', '〔…〕', '〔…〕']] },
  sections: [
    { name: '〔やることを「〜する」「〜しない」の言い切りで1文（命令形にしない）〕', shot: 'm:ss', body: '〔3〜4文。なぜそうなるか・間違えたらどうなるか。講師が言っていない補足の部分だけ {{ }} で囲む。実演・実戦があれば「〜の場面がまさにこれ」とつなげる〕', clips: [['m:ss', 'm:ss', '〔その区間で何が分かるかを10〜20字で（「説明」「実戦の場面」だけにしない）〕'], ['m:ss', 'm:ss', '〔同じく中身が分かる名前〕']], from: [1, 2] },
  ],
  pitfalls: ['〔やりがちなこと〕 → 〔どうなるか〕'],
  check: [{ q: '〔場面を出して理屈で答えさせる問い〕', a: '〔理由まで書いた答え〕' }],
};
const PROMPTS = {
  // ① 抜き出し（本番 v53.249 の文。変えたのは主語の決まりと、「講師が相手役に出した指示は相手の動き」の行を消したこと）
  ex: b => `下に柔術の教則動画の字幕（担当の部分とその前後）があります。あなたの担当は ${b.a}〜${b.b || '最後'} の部分だけです。
その部分で講師が言っていることを、字幕で確かめられる範囲だけで一覧にしてください。解説はまだ書きません。前後は、何の話か・誰の動きか・体のどこの話かをつかむためだけに読む。
いちばん大事な決まり：字幕に書かれていないことを足さない。推測・一般論・あなたの知識で補わない。聞き取れない・意味が取れない所は項目にしない（少なくてよい）。
・1項目＝講師が言った1つのこと（やり方の1手順／原則／理由／条件／失敗例／例外）。
・quote：根拠の講師の言葉を字幕からそのまま写す（短く・語を変えない）。
・ja：quote の意味を日本語1文で。主語（誰が動くか）は「講師」か「受けの人」で書く（下の決まり）。条件・順序・左右・上下・向き・体の部位は字幕のとおり。講師が理由を言っていなければ理由を書かない。${STRICT ? '英語の語は残さない（柔術の用語は下の一覧のカタカナ）。' : '英語の語を残さない。'}日本語の字幕なら音声認識の誤字・言い淀みだけを直す。
・日本語の字幕は音声認識なので誤字が多い。技名・用語の誤字は、文脈で確かに分かるときだけ柔術の正しい用語に直す（分からなければその項目は書かない）。誤字のまま書かない。
・講師が言い直した・撤回した所は、最後の言い方だけを使う。可能性・例の話（〜することもある）を、決まり・禁止に変えない。
・質疑応答は、質問の場面・条件（どんなときの話か）を同じ項目に入れる。
・kind：手順（やり方・動きの順番）／原則（考え方・概念・なぜ）／失敗（やってはいけないこと・よくある誤り）／但し書き（例外・条件）／雑談（あいさつ・宣伝・技の中身でないもの）。
・t, e：区間。行頭の m:ss をそのまま写す（5〜30秒）。
・出力は JSON のみ：{"items":[{"ja":"","quote":"","kind":"","t":"m:ss","e":"m:ss"}]}

${rolesBlock()}${glossBlock()}
字幕：
${b.text}`,
  // ① 抜き出し（D）: 訳さない・言い換えない。講師の言葉を字幕の言語のまま写す
  exRaw: b => `下に柔術の教則動画の字幕（担当の部分とその前後）があります。あなたの担当は ${b.a}〜${b.b || '最後'} の部分だけです。
その部分で講師が言っていることを、1項目ずつ抜き出してください。訳さない・言い換えない・まとめない。字幕の言語のまま、講師の言葉を写します。前後は、どこからどこまでが1つの話かをつかむためだけに読む。
・1項目＝講師が言った1つのこと（やり方の1手順／原則／理由／条件／失敗例／例外）。
・say：その部分の講師の言葉を、字幕からそのまま写す（1〜2文）。言い淀み（uh・um・you know・えー・あの）と言い直しだけ落とす。語を足さない・入れ替えない・訳さない。
・日本語の字幕は音声認識なので誤字がある。技名・用語の誤字は、文脈で確かに分かるときだけ直す。意味が取れない所は項目にしない（少なくてよい）。
・講師が言い直した・撤回した所は、最後の言い方だけを写す。
・質疑応答は、質問の言葉も同じ項目に入れる。
・kind：手順（やり方・動きの順番）／原則（考え方・概念・なぜ）／失敗（やってはいけないこと・よくある誤り）／但し書き（例外・条件）／雑談（あいさつ・宣伝・技の中身でないもの）。
・t, e：区間。行頭の m:ss をそのまま写す（5〜30秒）。
・出力は JSON のみ：{"items":[{"say":"","kind":"","t":"m:ss","e":"m:ss"}]}

字幕：
${b.text}`,
  // ①' 役の点検（lab4 の段。誰が動いたかだけを見て、合わなければ直す。消すのは決められないときだけ）
  rc: b => STRICT ? `下は柔術の教則動画から抜き出した項目です。各項目について、文（ja）がその引用（原文）と合っているかを、字幕で確かめてください。
各項目について次を書く：
・who：字幕でその動作をしているのは「講師」か「受けの人」か。講師＝I・me・my・私・僕・こっち、または名指しの無い「〜してください」（視聴者に向けた言葉）。受けの人＝you を除く相手・受け・受けの人・彼・she・he・名前で呼ばれた人。動作の無い原則・説明なら「なし」。
・r：文の主語が who と同じで、左右・上下・順序・条件・体の部位・否定も引用のとおりで、引用に無いことが足されていなければ ok。どれかが違えば fix（引用の言い方に合わせて直した文を fix に書く。足された部分は外す）。who が「なし」でも文が引用と合っていれば ok（消さない）。引用からその項目が読み取れないときだけ drop。
出力は JSON のみ：{"v":[{"id":1,"who":"","r":"ok|fix|drop","fix":""}]}

${rolesBlock()}

項目：
${b.items}

字幕：
${b.win}` : `下は柔術の教則動画から抜き出した項目です。各項目の「誰が動くか」だけを、字幕で確かめてください。
各項目について次を書く：
・who：字幕でその動作をしているのは「講師」か「受けの人」か。講師＝I・me・my・私・僕・こっち、または名指しの無い「〜してください」（視聴者に向けた言葉）。受けの人＝you を除く相手・受け・受けの人・彼・she・he・名前で呼ばれた人。字幕で決められなければ「不明」。
・r：項目の文の主語が who と同じなら ok。違えば fix（主語を直した文を fix に書く。ほかの言葉は変えない）。who が不明で、誰の動きか字幕で決められなければ drop。
出力は JSON のみ：{"v":[{"id":1,"who":"","r":"ok|fix|drop","fix":""}]}

${rolesBlock()}

項目：
${b.items}

字幕：
${b.win}`,
  // ② 書く（lab4 の文そのまま。主語の行だけ「講師」「受けの人」に）
  wr: b => `あなたは柔術の指導経験が豊富なコーチです。学ぶ人のための「解説ノート」を書いてください。要約ではありません。道場の先輩が横で解説してくれるような、咀嚼したノートです。

材料は2つだけ：
・講師が言ったことの一覧（${RAW ? '講師の言葉を字幕の言語のまま写したもの。番号つき。日本語にするのはあなたの仕事で、主語・条件・程度（often・usually・might・if／〜が多い・〜こともある などの強さ）を変えずに日本語にする' : '字幕から抜き出し、確かめたもの。番号つき'}）
・字幕（時刻と細部の確認用）

書き方：
・title：章の核を一言で。20字まで。話題の名前ではなく主張にする。「です・ます」で終えない。
・lead：${STRICT ? 'この章の核心を1〜2文。一覧の項目の言い換えだけで書く（「意外な点」のような評価は書かない）。' : 'この章の核心・意外な点を1〜2文。'}要の語は **語** で囲む。
・table：講師が場面（相手の動き・状況）ごとにやり方を変えて話しているときだけ、場面ごとの表にする（列は「場面 → とる形 → なぜ」）。行は講師が話した場面だけ。${STRICT ? '「なぜ」は講師が言った理由だけ。言っていなければその欄は空（""）にする。各行の最後の欄の終わりに、その行のもとにした項目の番号を [3] の形で付ける。' : ''}無ければ null。by は "ai"。
・sections：${RAW ? '最大' + b.nSec + 'パート' : b.nSec + 'パート前後'}。1パート＝1つのまとまった教え（原則、または1つの技の流れ）。並びは理解しやすい順。
  name：そのパートの中身を、学ぶ人がそのまま実行できる言い切りで（「〜する」「〜しない」。命令形・呼びかけは使わない）。**name は、そのパートの body に書いた中身だけを言う**（body に無いことを見出しにしない）。
  body：3〜5文の、つながった文章（箇条書きにしない）。何をするか・なぜそうなるか・間違えるとどうなるか。${STRICT ? '因果（だから・ため・ので）は、一覧の項目に理由が書かれているときだけ。' : '文と文を「だから」「そうすると」「ただし」でつなぐ。'}
${STRICT ? `    使ってよい事実は一覧の項目だけ。各文の終わりに、その文のもとにした項目の番号を [3] や [7,8] の形で付ける。番号を付けられない文（一覧に無いこと）は書かない。
    講師が言っていない理由・前提・例え・対比・評価を足さない。{{ }} も使わない。講師が理由を言っていなければ「なぜ」は書かない。` : `    使ってよい事実は一覧と字幕にあることだけ。講師が言っていない理由・前提・例えを入れるときは、その部分を {{ }} で囲む（一覧にあることは言い換えていても囲まない）。`}
    実演・実戦の場面が材料にあれば「m:ss の場面で〜」を1文入れる（時刻は一覧からそのまま）。
  clips：使った材料の区間から1〜3個をそのまま写す。ラベルは、その区間で何が分かるかが読める10〜20字（「説明」「実戦の場面」だけにしない）。
  from：そのパートで使った一覧の番号を全部。
・一覧の項目（手順・原則・失敗・但し書き）は、どれも必ずどこかのパートの from に入れる。
${STRICT ? `・pitfalls と check は作らない（[] にする）。` : `・pitfalls：「やりがちなこと → どうなるか」2〜4個（一覧の失敗・講師の注意から）。
・check：場面を出して理屈で答えさせる問い2〜3個。答えは理由まで。
・例え話はノート全体で0〜2つ。すぐ場面が浮かぶものだけ。無理に作らない。`}
・日本語・です・ます調・やさしい言葉・1文は40字前後。説明書や論文のような硬い言い回しを避ける。${STRICT ? '柔術の用語は訳さず、下の一覧のカタカナのまま書き、説明を足さない。' : 'カタカナ語には意味の分かる日本語を添える。'}講師の「私」は書かない。
・誰が動くかは「講師」「受けの人」で書く。ただし同じ人の動きが続く文では主語をくり返さない（日本語として自然に省く）。
・時刻は一覧か字幕にある m:ss をそのまま写す。字幕に出てこない技・姿勢・場面を書かない。
・出力は JSON のみ。形は下のとおり（〔 〕は何を書くかの説明。〔 〕ごと中身に置き換える）：
${JSON.stringify(STRICT ? { title: FORM.title, lead: '〔核心を1〜2文。一覧の項目の言い換えだけ。要の語は **語** で囲む〕', table: FORM.table, sections: [Object.assign({}, FORM.sections[0], { body: '〔3〜5文。講師が言ったことだけ。各文の終わりに、もとにした項目の番号を [3] の形で付ける。実演・実戦があれば「m:ss の場面で〜」とつなげる〕' })], pitfalls: [], check: [] } : { title: FORM.title, lead: FORM.lead, table: FORM.table, sections: FORM.sections, pitfalls: FORM.pitfalls, check: FORM.check })}

${rolesBlock()}${glossBlock()}
講師が言ったことの一覧：
${b.cl}

字幕：
${b.text}`,
  // ③ 点検（変えること2: 直す。消すのは直した文を作れないときだけ。「迷ったら drop」は無い。主語は抜き出し・映像の上下と合うかを見る）
  ck: b => STRICT ? `あなたは柔術の解説ノートの事実確認係です。下の「パート」の各項目を、その項目が引いた「材料」（番号つき・講師の言葉の引用つき）だけで確かめてください。字幕は、材料の前後の様子を見るためだけに使います。${RAW ? '\n材料は講師の言葉そのまま（英語の動画なら英語）です。日本語の文が、材料の言葉と同じことを言っているかを1文ずつ比べます。often・usually・might・if（〜が多い・〜こともある・もし〜なら）が落ちて言い切りになっていないか、I・you・he・she が誰かも見ます。' : ''}
各項目について：
・ok：材料の内容と合っている（言い換えは可）。
・fix：主語（講師か受けの人か）・左右・上下・順序・条件・体の部位・程度（断定・強め）が材料と違う、または材料に無いこと（理由・場面・効果・評価）が入っている。from に元の文、why に問題、fix に材料の言い方に合わせて直した文を書く（材料に無い部分は外す）。
・drop：材料から直した文を作れないときだけ。
← が無い項目は、下の材料の全部で確かめる（番号が無いことを理由に drop しない）。
見出し（id が h）：そのパートの本文の中身と合っているか。合わなければ本文に合う見出しを fix に書く（20字まで・言い切り）。
札（id が c で始まる）：ラベルがその区間の材料の中身と合っているか。合わなければ fix。
出力は JSON のみ：{"v":[{"id":"","r":"ok|fix|drop","from":"","why":"","fix":""}]}

${rolesBlock()}

パート（← の後ろが、その文が引いた材料の番号）：
${b.items}

材料：
${b.mat}

字幕（前後の様子）：
${b.win}` : `あなたは柔術の解説ノートの事実確認係です。下の「パート」の各項目を、字幕と「抜き出し（このパートの材料）」で確かめてください。
各項目について：
・ok：字幕の講師の言葉と合っている（言い換えは可）。{{ }} で囲んだ部分は講師の言葉でなくてよいが、字幕と食い違わず、技の説明として正しいこと。
・fix：問題があるが直せる。from に元の文、why に問題、fix に直した文を書く（同じ長さ・同じ書き方。{{ }} の印は残す）。
・drop：字幕と食い違い、直した文を作れないときだけ。
とくに見ること：主語（講師か受けの人か）が、抜き出しの項目と、講師の位置（映像から）と合うか。左右・上下・順序・条件・体の部位・講師が否定したことを肯定していないか。音声認識の誤字のままの語。
見出し（id が h）：そのパートの本文の中身と合っているか、字幕のその場面の話か。合わなければ本文に合う見出しを fix に書く（20字まで・言い切り）。
札（id が c で始まる）：ラベルがその区間の字幕の中身と合っているか。合わなければ fix。
出力は JSON のみ：{"v":[{"id":"","r":"ok|fix|drop","from":"","why":"","fix":""}]}

${rolesBlock()}

パート：
${b.items}

抜き出し（このパートの材料）：
${b.mat}

字幕：
${b.win}`,
};

// ── JSON を読む（_worker.js の _aiNoteJson と同じ: かっこの対応だけ直して読み直す） ──
function jsonBalance(t) {
  const st = []; let out = '', inS = false, esc = false;
  for (const ch of t) {
    if (inS) { out += ch; if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inS = false; continue; }
    if (ch === '"') { inS = true; out += ch; continue; }
    if (ch === '{' || ch === '[') { st.push(ch); out += ch; continue; }
    if (ch === '}' || ch === ']') { const want = ch === '}' ? '{' : '['; if (!st.includes(want)) continue; while (st.length && st[st.length - 1] !== want) out += st.pop() === '{' ? '}' : ']'; st.pop(); out += ch; continue; }
    out += ch;
  }
  while (st.length) out += st.pop() === '{' ? '}' : ']';
  return out;
}
function aiJson(s) {
  const t = String(s || '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t); } catch (_) {}
  const m = t.match(/[\[{][\s\S]*[\]}]/); if (m) { try { return JSON.parse(m[0]); } catch (_) {} }
  try { return JSON.parse(jsonBalance(m ? m[0] : t)); } catch (_) {}
  return null;
}

// ── Claude を呼ぶ（stream で受ける・混んでいるときだけ待って頼み直す） ──
const log = []; let cost = 0, outTok = 0, inTok = 0;
async function CG(prompt, mk, effort) {
  const M = MODELS[mk];
  if (MOCK) { if (process.env.LAB5_SHOW) console.error('\n────── 頼み方 ──────\n' + prompt.slice(0, 2600)); return mock(prompt, M.id); }
  const body = { model: M.id, max_tokens: 128000, stream: true, messages: [{ role: 'user', content: prompt }] };
  if (effort) body.output_config = { effort };
  const headers = { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' };
  if (M.fallbacks) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
  for (let tr = 0; ; tr++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body) });
    if (!res.ok) { const d = (await res.text()).slice(0, 300); if ((res.status === 429 || res.status >= 500) && tr < 4) { await new Promise(r => setTimeout(r, 4000 * (tr + 1))); continue; } return { error: 'HTTP ' + res.status + ' ' + d }; }
    let out = '', inT = 0, outT = 0, buf = '', used = M.id; const dec = new TextDecoder(), rd = res.body.getReader();
    const take = l => { if (!l.startsWith('data:')) return; let j; try { j = JSON.parse(l.slice(5)); } catch (_) { return; }
      if (j.type === 'message_start') { inT = j.message.usage.input_tokens; used = j.message.model || used; } else if (j.type === 'content_block_delta' && j.delta.type === 'text_delta') out += j.delta.text; else if (j.type === 'message_delta' && j.usage) outT = j.usage.output_tokens; };
    for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } }
    const pr = M.price(inT);
    return { text: out, inT, outT, used, cost: (inT * pr.in + outT * pr.out) / 1e6 };
  }
}
async function ask(step, label, prompt) {
  const [mk, effort] = TIER[step];
  const t0 = Date.now();
  for (let tr = 0; tr < 2; tr++) {
    const r = await CG(prompt, mk, effort);
    cost += r.cost || 0; outTok += r.outT || 0; inTok += r.inT || 0;
    log.push({ step: label, model: r.used || MODELS[mk].id, effort: effort || '既定', sec: Math.round((Date.now() - t0) / 10) / 100, in: r.inT || 0, out: r.outT || 0, cost: r.cost || 0, err: r.error || '' });
    if (r.error) throw new Error(label + ': ' + r.error);
    const j = aiJson(r.text); if (j) return j;
    try { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, `raw-${label}-${tr + 1}.txt`), `[出力 ${r.outT} トークン]\n` + String(r.text || '')); } catch (_) {}
  }
  throw new Error(label + ': JSON が読めない（返事は raw-' + label + '-*.txt に残した）');
}

// ── ⓪ 範囲（この試しは動画全体）→ ① 抜き出し（区切って同時に） ──
const T0 = Date.now();
const CH = Math.max(90, Math.ceil(dur / 16));
const chunks = [];
for (let i = 0; i < cues.length;) { const a = cues[i].t; let j = i; while (j < cues.length && cues[j].t < a + CH) j++; chunks.push([i, j]); i = j; }
const exs = await Promise.all(chunks.map(([i, j], k) => { const a = cues[i].t, b = j < cues.length ? cues[j].t : null;
  return ask('ex', '抜き出し' + (k + 1), PROMPTS[RAW ? 'exRaw' : 'ex']({ a: fmt(a), b: b == null ? '' : fmt(b), text: span(a - 180, (b == null ? 1e9 : b) + 180) })); }));
const seen = new Set();
let claims = exs.flatMap(x => (x && Array.isArray(x.items) ? x.items : [])).map(c => RAW && c ? { ja: String(c.say || '').trim(), quote: '', kind: c.kind, t: c.t, e: c.e } : c).filter(c => c && c.ja && c.kind !== '雑談' && !isNaN(tsec(c.t)))
  .filter(c => { const k = String(c.quote || c.ja).toLowerCase().replace(/[\s、。,.!?「」『』（）()\-—…]/g, '').slice(0, 40); if (seen.has(k)) return false; seen.add(k); return true; })
  .sort((x, y) => tsec(x.t) - tsec(y.t));
if (!claims.length) throw new Error('講師が言ったことを字幕から抜き出せませんでした');
const nClaims0 = claims.length;
// ①' 役の点検（区切りごとに同時に）: 誰が動いたかだけを確かめ、直す／決められなければ消す
const rcLog = [];
if (TIER.rc) {
  const groups = chunks.map(([i, j]) => { const a = cues[i].t, b = j < cues.length ? cues[j].t : 1e9; return claims.map((c, n) => ({ n, c })).filter(({ c }) => tsec(c.t) >= a && tsec(c.t) < b); }).filter(g => g.length);
  const vs = await Promise.all(groups.map((g, k) => { const ts = g.map(({ c }) => tsec(c.t));
    return ask('rc', '役の点検' + (k + 1), PROMPTS.rc({ items: g.map(({ n, c }) => `${n + 1}. [${c.t}] ${c.ja}　原文 "${c.quote || ''}"`).join('\n'), win: span(Math.min(...ts) - 60, Math.max(...ts) + 60) })).catch(e => ({ v: [], err: e.message })); }));
  const drop = new Set();
  vs.forEach(v => (v && Array.isArray(v.v) ? v.v : []).forEach(x => { const c = claims[Number(x.id) - 1]; if (!c) return;
    if (x.r === 'fix' && x.fix) { rcLog.push({ id: x.id, who: x.who, from: c.ja, to: x.fix }); c.ja = String(x.fix); }
    else if (x.r === 'drop') { rcLog.push({ id: x.id, who: x.who, from: c.ja, to: '（消した）' }); drop.add(c); } }));
  claims = claims.filter(c => !drop.has(c));
}
const cl = claims.map((c, i) => `${i + 1}. （${c.kind}）${c.ja}　${c.t}–${c.e}${c.quote ? `　原文 "${c.quote}"` : ''}`).join('\n');
const tEx = (Date.now() - T0) / 1000;

// ── ② 書く（範囲全体を1回で） ──
const nSec = Math.max(2, Math.min(7, Math.round(dur / 70)));
const draft = await ask('wr', '書く', PROMPTS.wr({ nSec, cl, text: ALL }));
const tWr = (Date.now() - T0) / 1000;

// ── ③ 点検（パートごとに同時に）: 見出し・本文の1文ずつ・札を「そのまま／直す／消す」 ──
const sents = t => String(t || '').match(/[^。！？]+[。！？]?/g)?.map(s => s.trim()).filter(Boolean) || [];
const secsIn = Array.isArray(draft.sections) ? draft.sections : [];
const fromOf = s => (Array.isArray(s.from) ? s.from : []).map(Number).filter(n => claims[n - 1]);
const matOf = s => { const ids = fromOf(s); return (ids.length ? ids : claims.map((_, i) => i + 1)).map(n => `${n}. （${claims[n - 1].kind}）${claims[n - 1].ja}　${claims[n - 1].t}–${claims[n - 1].e}`).join('\n'); };
const winOf = s => { const ts = fromOf(s).flatMap(n => [tsec(claims[n - 1].t), tsec(claims[n - 1].e)]).concat((s.clips || []).flatMap(c => [tsec(c[0]), tsec(c[1])])).filter(x => !isNaN(x));
  return ts.length ? span(Math.min(...ts) - 30, Math.max(...ts) + 30) : ALL; };
// 判定を1項目に当てる: ok／判定なし＝そのまま、fix（直した文あり）＝置き換え、drop＝消す、fix で直した文が無い＝そのまま
function applyV(m, id, text, changes) {
  const r = m.get(id);
  if (!r || r.r === 'ok') return text;
  if (r.r === 'fix') { if (r.fix && String(r.fix).trim()) { changes.push({ id, from: text, why: r.why || '', to: String(r.fix).trim() }); return String(r.fix).trim(); } changes.push({ id, from: text, why: (r.why || '') + '（直した文が無いのでそのまま）', to: text }); return text; }
  if (r.r === 'drop') { changes.push({ id, from: text, why: r.why || '', to: '（消した）' }); return ''; }
  return text;
}
// 出典の番号（C: 文の終わりの [3] や [7,8]）を文から取り出す。無い文は src が空（A・B は全部空）
const numsOf = str => [...String(str).matchAll(/\d+/g)].map(x => +x[0]).filter(n => claims[n - 1]);
function splitSrc(t) {
  const parts = String(t || '').match(/[^。！？]+[。！？]?/g) || [];
  const res = [];
  for (let p of parts) {
    p = p.trim();
    const lead = p.match(/^((?:\s*\[[\d,、\s]+\])+)\s*([\s\S]*)$/);
    if (lead && res.length) { res[res.length - 1].src.push(...numsOf(lead[1])); p = lead[2].trim(); }
    if (!p) continue;
    const tail = p.match(/^([\s\S]*?)((?:\s*\[[\d,、\s]+\])+)\s*([。！？]?)$/);
    if (tail) res.push({ text: (tail[1].trim() + tail[3]).trim(), src: numsOf(tail[2]) }); else res.push({ text: p, src: [] });
  }
  return res.filter(x => x.text);
}
const stripSrc = t => { const r = splitSrc(t); return { text: r.map(x => x.text).join(''), src: [...new Set(r.flatMap(x => x.src))] }; };
const matLines = ids => ids.map(n => `${n}. （${claims[n - 1].kind}）${claims[n - 1].ja}　${claims[n - 1].t}–${claims[n - 1].e}${claims[n - 1].quote ? `　原文 "${claims[n - 1].quote}"` : ''}`).join('\n');
// 表・よくある失敗・理解チェックもまとめて点検（同じ決まり: 直す・直せなければ消す）
const rowsIn = (draft.table && Array.isArray(draft.table.rows) ? draft.table.rows : []).map(r => (Array.isArray(r) ? r : (r && r.c) || []).map(c => stripSrc(String(c == null ? '' : c))));
const rows0 = rowsIn.map(r => r.map(c => c.text));
const rowSrc = rowsIn.map(r => [...new Set(r.flatMap(c => c.src))]);
const pit0 = STRICT ? [] : (Array.isArray(draft.pitfalls) ? draft.pitfalls : []).map(p => stripSrc(p));
const chk0 = STRICT ? [] : (Array.isArray(draft.check) ? draft.check : []).map(q => ({ q: stripSrc(q && q.q).text, a: stripSrc(q && q.a) }));
const extra = [...rows0.map((r, i) => ({ id: 't' + (i + 1), text: r.join(' ／ ') + (STRICT && rowSrc[i].length ? ` ← ${rowSrc[i].join(',')}` : '') })),
  ...pit0.map((p, i) => ({ id: 'p' + (i + 1), text: p.text + (STRICT && p.src.length ? ` ← ${p.src.join(',')}` : '') })),
  ...chk0.map((q, i) => ({ id: 'q' + (i + 1), text: `問い：${q.q}　答え：${q.a.text}` + (STRICT && q.a.src.length ? ` ← ${q.a.src.join(',')}` : '') }))];
const extraLog = [];
let rows = rows0, pitfalls = pit0.map(p => p.text), check = chk0.map(q => ({ q: q.q, a: q.a.text }));
const extraP = (async () => { if (!extra.length) return;
  const citedX = [...new Set([...rowSrc.flat(), ...pit0.flatMap(p => p.src), ...chk0.flatMap(q => q.a.src)])];
  const matX = STRICT ? matLines(citedX.length ? citedX : claims.map((_, i) => i + 1)) : cl;
  let ex2 = { v: [] }; try { ex2 = await ask('ck', '点検（表・失敗・問い）', PROMPTS.ck({ items: extra.map(x => `${x.id}: ${x.text}`).join('\n'), mat: matX, win: ALL })); } catch (e) { ex2 = { v: [], err: e.message }; }
  const m2 = new Map((Array.isArray(ex2.v) ? ex2.v : []).map(x => [x && x.id, x]));
  rows = rows0.map((r, i) => { const t = applyV(m2, 't' + (i + 1), r.join(' ／ '), extraLog); if (!t) return null; const parts = t.split(' ／ '); return parts.length === r.length ? parts : r; }).filter(Boolean);
  pitfalls = pitfalls.map((p, i) => stripSrc(applyV(m2, 'p' + (i + 1), p, extraLog)).text).filter(Boolean);
  check = check.map((q, i) => { const t = applyV(m2, 'q' + (i + 1), `問い：${q.q}　答え：${q.a}`, extraLog); if (!t) return null; const mm = t.match(/^問い：([\s\S]*?)　答え：([\s\S]*)$/); return mm ? { q: mm[1].trim(), a: stripSrc(mm[2]).text } : q; }).filter(Boolean);
})();
let noSrc = 0;
const checkedP = Promise.all(secsIn.map(async (s, k) => {
  const bodyS = splitSrc(s.body);
  if (STRICT) noSrc += bodyS.filter(x => !x.src.length).length;
  const cited = [...new Set(bodyS.flatMap(x => x.src))];
  const ids = STRICT ? (cited.length ? cited : fromOf(s)) : fromOf(s);
  const items = [{ id: 'h', text: String(s.name || '') }, ...bodyS.map((x, i) => ({ id: 'b' + (i + 1), text: x.text + (STRICT ? ` ← ${x.src.length ? x.src.join(',') : (ids.length ? ids.join(',') : '')}` : '') })), ...(Array.isArray(s.clips) ? s.clips : []).map((c, i) => ({ id: 'c' + (i + 1), text: `${c[0]}–${c[1]} ${c[2] || ''}` }))];
  const mat = STRICT ? matLines(ids.length ? ids : claims.map((_, i) => i + 1)) : matOf(s);
  let v; try { v = await ask('ck', '点検' + (k + 1), PROMPTS.ck({ items: items.map(x => `${x.id}: ${x.text}`).join('\n'), mat, win: winOf(Object.assign({}, s, { from: ids.length ? ids : fromOf(s) })) })); } catch (e) { v = { v: [], err: e.message }; }
  const m = new Map((Array.isArray(v && v.v) ? v.v : []).map(x => [x && x.id, x]));
  const changes = [];
  const out = { name: String(s.name || ''), body: '', clips: [], from: [...new Set([...fromOf(s), ...cited])], changes, ckErr: v && v.err ? v.err : '' };
  out.name = applyV(m, 'h', out.name, changes) || String(s.name || '');
  out.body = bodyS.map((x, i) => stripSrc(applyV(m, 'b' + (i + 1), x.text, changes)).text).filter(Boolean).join('');
  out.clips = (Array.isArray(s.clips) ? s.clips : []).map((c, i) => { const t = applyV(m, 'c' + (i + 1), `${c[0]}–${c[1]} ${c[2] || ''}`, changes); if (!t) return null; return [c[0], c[1], t.replace(/^\S+–\S+\s*/, '')]; }).filter(Boolean);
  return out;
}));
const checked = await checkedP;
await extraP;
const tCk = (Date.now() - T0) / 1000;

// ── 1文だけになったパートは隣にまとめる（前のパートへ・先頭なら次へ）。本文が空になったパートは消す ──
let secs = checked.filter(s => s.body);
const emptyDropped = checked.length - secs.length;
const singleBefore = secs.filter(s => sents(s.body).length <= 1).length;
const merged = [];
for (let i = 0; i < secs.length && secs.length > 1;) {
  const s = secs[i];
  if (sents(s.body).length > 1) { i++; continue; }
  const to = i > 0 ? secs[i - 1] : secs[1];
  if (i > 0) { to.body += s.body; to.clips = to.clips.concat(s.clips); to.from = to.from.concat(s.from); to.changes = to.changes.concat(s.changes); }
  else { to.body = s.body + to.body; to.clips = s.clips.concat(to.clips); to.from = s.from.concat(to.from); to.changes = s.changes.concat(to.changes); }
  merged.push({ name: s.name, into: to.name });
  secs.splice(i, 1);
  if (i > 0) i--;
}
const singleAfter = secs.filter(s => sents(s.body).length <= 1).length;

// ── 「この場面」の行: 映像の上下とパートの区間から、プログラムが作る（主語には使わない） ──
const sceneOf = s => {
  if (!positions.length) return [];
  const ts = s.from.flatMap(n => [tsec(claims[n - 1].t), tsec(claims[n - 1].e)]).concat(s.clips.flatMap(c => [tsec(c[0]), tsec(c[1])])).filter(x => !isNaN(x));
  if (!ts.length) return [];
  const a = Math.min(...ts), b = Math.max(...ts);
  const hit = positions.filter(p => Math.min(p.e, b) - Math.max(p.t, a) >= 3);
  const out = [];
  hit.forEach(p => { const last = out[out.length - 1]; if (last && last.p === p.p) { last.e = p.e; return; } out.push({ t: p.t, e: p.e, p: p.p }); });
  return out.map(x => `この場面：講師が${x.p === 'top' ? '上' : '下'}、受けの人が${x.p === 'top' ? '下' : '上'}（${fmt(x.t)}–${fmt(x.e)}）`);
};
const sections = secs.map(s => ({ name: s.name, body: s.body, clips: s.clips, from: s.from, scene: sceneOf(s), changes: s.changes, ckErr: s.ckErr }));

const wall = (Date.now() - T0) / 1000;
const note = { title: String(draft.title || ''), lead: String(draft.lead || ''),
  table: rows.length && draft.table ? { by: 'ai', cols: draft.table.cols || [], rows } : null,
  sections, pitfalls, check,
  roles: [{ name: '講師', desc: '説明している人' }, { name: '受けの人', desc: '技を受ける相手' }], roleSrc: positions.length ? 'video' : '',
  claims: claims.map(c => ({ text: c.ja, k: c.kind, t: c.t, e: c.e, quote: c.quote || '' })) };
const stats = { tier: opt.tier, sec: Math.round(wall), cost, inTok, outTok, nChunks: chunks.length, nClaims0, nClaims: claims.length,
  rcFixed: rcLog.filter(x => x.to !== '（消した）').length, rcDropped: rcLog.filter(x => x.to === '（消した）').length,
  ckFixed: sections.flatMap(s => s.changes).concat(extraLog).filter(x => x.to !== '（消した）' && x.to !== x.from).length,
  ckDropped: sections.flatMap(s => s.changes).concat(extraLog).filter(x => x.to === '（消した）').length,
  secDraft: secsIn.length, secEmpty: emptyDropped, noSrc, singleBefore, singleAfter, merged: merged.length, secFinal: sections.length,
  steps: [{ step: '抜き出し・役の点検', sec: Math.round(tEx) }, { step: '書く', sec: Math.round(tWr - tEx) }, { step: '点検', sec: Math.round(tCk - tWr) }] };
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'note.json'), JSON.stringify({ name: opt.name || path.basename(srtPath).replace(/\.[a-z]{2}\.srt$|\.srt$/i, ''), tier: opt.tier, models: TIER, note, draft, rcLog, extraLog, merged, log, stats, positions }, null, 1));
console.log(`${opt.tier}: ${fmt(wall)}・入力 ${inTok}・出力 ${outTok}・$${cost.toFixed(4)}・項目 ${nClaims0}→${claims.length}（役の点検で直し ${stats.rcFixed}・消し ${stats.rcDropped}）・パート ${secsIn.length}→${sections.length}（1文のパート ${singleBefore}→${singleAfter}・まとめ ${merged.length}）・点検で直し ${stats.ckFixed}・消し ${stats.ckDropped}`);

// ── 偽の返事（LAB5_MOCK=1）: 流れと数え方だけを踏む ──
function mock(prompt, model) {
  const J = o => ({ text: JSON.stringify(o), inT: 1000, outT: 200, used: model, cost: 0 });
  if (prompt.startsWith('下に柔術の教則動画の字幕')) { const a = prompt.match(/担当は (\S+)〜/)[1]; const s = tsec(a);
    return J({ items: [{ say: 'トップは右足を前に出します。', ja: 'トップは右足を前に出します。', quote: 'q1', kind: '手順', t: fmt(s), e: fmt(s + 10) }, { say: '講師は左足を差し込みます。', ja: '講師は左足を差し込みます。', quote: 'q2', kind: '手順', t: fmt(s + 10), e: fmt(s + 20) }, { say: 'こんにちは', ja: 'こんにちは', quote: 'hi', kind: '雑談', t: fmt(s), e: fmt(s) }] }); }
  if (prompt.startsWith('下は柔術の教則動画から抜き出した項目')) { const ids = [...prompt.matchAll(/^(\d+)\. \[/gm)].map(m => +m[1]);
    return J({ v: ids.map(id => (id % 2 ? { id, who: '受けの人', r: 'fix', fix: '受けの人は右足を前に出します。' } : { id, who: '講師', r: 'ok', fix: '' })) }); }
  if (prompt.startsWith('あなたは柔術の指導経験が豊富なコーチ')) { const n = +prompt.match(/sections：(?:最大)?(\d+)パート/)[1];
    return J({ title: '題', lead: '導入', table: { by: 'ai', cols: ['場面', '形', 'なぜ'], rows: [['A', 'B', 'C'], ['D', 'E', 'F']] },
      sections: Array.from({ length: n }, (_, i) => ({ name: '見出し' + (i + 1), body: i === 1 ? '一文だけです。' + (/番号を付けられない文/.test(prompt) ? ' [1]' : '') : /番号を付けられない文/.test(prompt) ? 'トップは右足を前に出します。[1] 講師は左足を差し込みます。[2]そうすると崩れます[1,2]。' : 'トップは右足を前に出します。講師は左足を差し込みます。そうすると崩れます。', clips: [['0:00', '0:10', '札' + (i + 1)]], from: [1, 2] })),
      pitfalls: ['やりがち → こうなる [2]', 'もう1つ → こうなる'], check: [{ q: '問い1', a: '答え1 [1]' }] }); }
  if (prompt.startsWith('あなたは柔術の解説ノートの事実確認係')) {
    if (/^t1:/m.test(prompt)) return J({ v: [{ id: 't1', r: 'ok' }, { id: 't2', r: 'drop', why: '字幕に無い' }, { id: 'p2', r: 'fix', from: 'もう1つ → こうなる', why: 'x', fix: '直した失敗 → こうなる' }, { id: 'q1', r: 'fix', from: '', why: 'y', fix: '問い：直した問い　答え：直した答え' }] });
    return J({ v: [{ id: 'h', r: 'fix', from: '見出し', why: '中身と合わない', fix: '直した見出し' }, { id: 'b1', r: 'fix', from: 'トップは右足を前に出します。', why: '主語', fix: '受けの人は右足を前に出します。' }, { id: 'b2', r: 'ok' }, { id: 'c1', r: 'ok' }] });
  }
  return J({});
}
