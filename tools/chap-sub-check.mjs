#!/usr/bin/env node
// ═══ 自動チャプターからの字幕生成の呼び方チェック（v53.086 で v53.024 より前の形に戻した） ═══
// 使い方: node tools/chap-sub-check.mjs
//
// なぜ要るか:
//   vpGenSubtitle の第2引数 preset は「一括処理(bulk)の契約」で、
//   確認ダイアログを出さない／既存があれば飛ばす／既存の別言語から翻訳で
//   済ませる、という一括専用の挙動を持つ。
//   自動チャプターから字幕を作る時にこれを渡したところ、
//   「言語を聞かないだけ」のつもりが、ボタンを押した時とまったく違う結果に
//   なり、そこから連鎖して字幕そのものを壊した。
//   自動チャプター側は「ボタンを押すのと同じこと」だけをする薄い入口に徹する。
// 何を守るか:
//   1. vpGenChapters からの呼び出しは引数なし（preset を渡さない）
//   2. 字幕生成の本体には手を入れていない
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src  = fs.readFileSync(path.join(ROOT, 'js/vpanel.js'), 'utf8');
let ng = 0;
const ok   = (m) => console.log('  ✓', m);
const fail = (m) => { ng++; console.log('  ✗', m); };

const grab = (name) => {
  const i = src.search(new RegExp(`(?:window\\.)?${name}\\s*=\\s*(?:async )?function\\(|(?:async )?function ${name}\\(`));
  if (i < 0) return null;
  let d = 0;
  for (let k = src.indexOf('{', i); k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (!d) return src.slice(i, k + 1); }
  }
  return null;
};

// ── 1. 自動チャプターからの呼び出しは引数なし ──
const chap = grab('vpGenChapters');
if (!chap) fail('vpGenChapters が見つからない');
else {
  const calls = [...chap.matchAll(/vpGenSubtitle\s*\(([^)]*)\)/g)].map(m => m[1].trim());
  if (!calls.length) fail('vpGenChapters から vpGenSubtitle を呼んでいない（経路が変わったらこの検査を見直す）');
  else for (const args of calls) {
    args === 'id'
      ? ok('vpGenChapters → vpGenSubtitle(id)（ボタンを押したのと同じ処理）')
      : fail(`vpGenChapters → vpGenSubtitle(${args}) : preset を渡している。`
           + '一括処理用の挙動に差し替わり、押した時と違う結果になる');
  }
}

// ── 1.3 聞くことは全部先、長い処理は全部あと ──
// 以前は「元／細かさ」を聞く前に字幕を作っていた。すると
//   源を選ぶ → 数分待つ → やっと細かさを聞かれる
// となり、待たされた先でまた操作を求められる。
// しかも細かさでキャンセルすると、作った字幕の料金だけ払って何も残らない。
{
  const body = grab('vpGenChapters');
  if (!body) fail('vpGenChapters が見つからない');
  else {
    const iSrc   = body.indexOf('_askChapterSource(');
    const iGrain = body.indexOf('_chapGrainDialog(');
    const iGen   = body.indexOf('vpGenSubtitle(');
    [['元を選ぶ', iSrc], ['細かさを選ぶ', iGrain], ['字幕を作る', iGen]]
      .every(([, i]) => i >= 0)
      ? (iSrc < iGrain && iGrain < iGen
          ? ok('聞くこと（元→細かさ）を全部終えてから字幕を作る')
          : fail('字幕の生成が、細かさを聞く前に走る（待たせた先でまた操作を求めることになる）'))
      : fail('vpGenChapters の中に必要な呼び出しが見当たらない');
  }
}

// ── 1.4 字幕が無くても「字幕から検出」を押せる（v53.086 で戻した。v53.024 で押せなくしていた＝オーナー「前はそれできてたはず」）──
{
  const src2 = grab('_askChapterSource') || '';
  /\{ v: 'sub', label: '字幕から検出', sub: hasSubs[\s\S]{0,200}先に字幕を作ってから検出します/.test(src2) && !/v: 'sub'[^}]*disabled: true/.test(src2)
    ? ok('作り方の画面: 字幕が無くても「字幕から検出」を押せる（先に字幕を作ってから検出する）')
    : fail('作り方の画面: 字幕が無いと「字幕から検出」を押せない');
}
// ── 1.45 字幕の言語を共通の窓に出すのは、窓の持ち主が答えを待っているときだけ（v53.086）──
// 窓が開いているだけで窓に出すと、チャプター作成中に AI のメニューから字幕生成を押したとき、言語の選択がチャプターの窓に入る
{
  const src3 = grab('_askSubtitleLang') || '';
  /if \(_flowWin\.el && _flowWin\.onAsked\)/.test(src3)
    ? ok('字幕の言語は、窓の持ち主が待っているとき（onAsked）だけ窓の中に出す')
    : fail('字幕の言語を、窓が開いているだけで窓の中に出している（ほかの作業の窓を乗っ取る）');
}

// ── 1.5 AI のメニューは薄い入口（v53.024）──
// 実行は、今までのボタンを押したのと同じ関数を、動画の id だけで呼ぶ（preset を渡さない）
{
  const ai = fs.readFileSync(path.join(ROOT, 'js/vp-ai.js'), 'utf8');
  [['vpGenSubtitle', /window\.vpGenSubtitle\?\.\(vid\)/], ['vpGenChapters', /window\.vpGenChapters\?\.\(vid\)/], ['vpSumRangeOpen', /window\.vpSumRangeOpen\?\.\(vid\)/]]
    .forEach(([fn, re]) => re.test(ai) ? ok(`AI → ${fn}(id)（ボタンを押したのと同じ処理）`) : fail(`AI から ${fn} を id だけで呼んでいない`));
}

// ── 2. 依存は一方向であること ──
// 字幕生成の本体を過去のコミットと比較する検査も考えたが、字幕側の正当な修正
// （書式の正規化など）でも落ちてしまい、意味のある信号にならない。
// 守るべきは「チャプターが字幕を呼ぶ。字幕はチャプターを知らない」という向きなので、
// 字幕側にチャプターの都合が入り込んでいないかを見る。
for (const fn of ['vpGenSubtitle', '_vpGenSubtitleBody', '_ytGenSubtitle', '_asrGenerateAndSave', '_translateSrtText', '_askSubtitleLang']) {
  const body = grab(fn);
  if (!body) { fail(`${fn} が見つからない`); continue; }
  const hits = ['vpGenChapters', 'chapOpts', '_chapGrain', 'ブックマーク']
    .filter(w => body.includes(w));
  hits.length
    ? fail(`${fn} にブックマークの都合が入り込んでいる（${hits.join(', ')}）。依存は一方向に保つ`)
    : ok(`${fn} はブックマークを知らない`);
}


// ── 既存のブックマークをどうするか（v52.944・オーナー
//    「すでにブックマークが入ってる時は、上書きか追加を選べるように」）──
// ここは消す操作なので、既定は必ず「追加」（消さない方）であること、
// 消すときは何件消えるか（手で作った分を含めて）を画面に出すことを見張る。
/let _chapMode = 'add';/.test(src)
  ? ok('既定は「追加する」（既存のブックマークを消さない）')
  : fail('既定が消す方になっている');
/if \(sel\.replaceAll\)\s+v\.bookmarks = \[\];\n\s*else if \(sel\.replaceAuto\)/.test(src)
  ? ok('消すのは選ばれたときだけ（追加では1件も消さない）')
  : fail('ブックマークを勝手に消している');
/all:\s+`いまの\$\{bmCount\}件を全部消してから入れます（手で作った\$\{handCount\}件も消えます）`/.test(src)
  ? ok('全部入れ替えは、消える件数を手で作った分まで出す')
  : fail('何件消えるか画面に出していない');
/replaceAll: !!preset\.replaceAll/.test(src)
  ? ok('一括処理では preset が明示したときだけ入れ替える')
  : fail('一括処理が勝手に入れ替える');

console.log(ng ? `\n✗ 失敗 ${ng}件` : '\n✓ 自動ブックマークは字幕生成を「押したのと同じ」に呼んでいる／AI は押したのと同じに呼ぶ');
process.exit(ng ? 1 : 0);
