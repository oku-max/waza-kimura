#!/usr/bin/env node
// ═══ 自動チャプター: 件数を選び、動画全体にまんべんなく区切ること（v52.965〜966）═══
// 使い方: node tools/chap-cap-check.mjs
//
// なぜ要るか:
//   v52.965（オーナー「53分ある動画なのに、39分とか途中で止まっちゃってん」）: 件数の上限で、早い順に残して後ろを捨てていた。
//   v52.966（オーナー「多すぎる。ユーザーに決めさせろ」「頭から決めていくんじゃなくて、全体を見てまんべんなく」
//            「細かい／粗いは分かりにくいから数字にしろ。10、20、30」「最後の方が尻切れトンボにならないように」）:
//   選ぶのは件数（10・20・30）。AIには全体を見渡してその件数でまんべんなく、と頼む。
//   多く返ってきたら _chapThin が、いちばん詰まっている所から外して件数に合わせる（頭から切らない）。
//   それでも最後が動画の8割より手前なら、確認画面に知らせる。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vp = fs.readFileSync(path.join(ROOT, 'js/vpanel.js'), 'utf8');
const wk = fs.readFileSync(path.join(ROOT, '_worker.js'), 'utf8');
let ng = 0;
const ck = (m, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + m + (!ok && d !== undefined ? '  → ' + JSON.stringify(d).slice(0, 300) : '')); if (!ok) ng++; };
const grab = (src, name) => {
  const i = src.search(new RegExp(`(?:export )?(?:async )?function ${name}\\(`));
  if (i < 0) throw new Error(name + ' が見つからない');
  let d = 0;
  for (let k = src.indexOf('{', i); k < src.length; k++) {
    if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) return src.slice(i, k + 1); }
  }
  return '';
};
const constLine = (src, name) => (src.match(new RegExp(`^const ${name}\\s*=.*$`, 'm')) || [''])[0];
const block = (start) => vp.slice(vp.indexOf(start), vp.indexOf('};', vp.indexOf(start)) + 2);
const env = [constLine(vp, 'CHAP_MIN_SEC'), constLine(vp, 'CHAP_MAX_COUNT'), constLine(vp, 'CHAP_LABEL_MAX'),
  block('const CHAP_GRAINS = {'), block('const CHAP_DESCS = {'), constLine(vp, 'CHAP_DESC_KEYS'), constLine(vp, 'CHAP_GRAIN_KEYS'), constLine(vp, 'CHAP_GRAIN_OLD'), constLine(vp, 'CHAP_COUNT_MIN'),
  ...['_chapDescClean', '_chapCountOf', '_chapCountHint', '_chapGrainKey', '_chapGrain', '_chapMinSec', '_chapThin', '_chapSec', '_normalizeChapters'].map(n => grab(vp, n))].join('\n');
const M = new Function(env + '\nreturn { CHAP_DESCS, CHAP_DESC_KEYS, _chapDescClean, CHAP_GRAINS, CHAP_GRAIN_KEYS, _chapCountOf, _chapCountHint, _chapGrainKey, _chapGrain, _chapMinSec, _chapThin, _normalizeChapters };')();
const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const D53 = 53 * 60 + 12;

console.log('── ① 選ぶのは件数（10〜60）──');
ck('選べるのは 5件・10件〜60件（10件刻み）', JSON.stringify(M.CHAP_GRAIN_KEYS.map(k => M.CHAP_GRAINS[k].label)) === '["5件","10件","20件","30件","40件","50件","60件"]');
ck('サーバーは1〜100件まで受け取る', /Math\.max\(1, Math\.min\(100, Math\.round\(Number\(o\.count\)\)\)\)/.test(wk));
console.log('── ①-2 自分で入れる件数（v52.979・オーナー決定 mock-chap-count.html の A・1〜100）──');
ck('1〜100 の整数だけ件数として読む（全角数字も）', M._chapCountOf('15') === 15 && M._chapCountOf('１５') === 15 && M._chapCountOf(' 1 ') === 1 && M._chapCountOf('100') === 100
  && M._chapCountOf('0') === null && M._chapCountOf('101') === null && M._chapCountOf('1.5') === null && M._chapCountOf('-3') === null && M._chapCountOf('abc') === null && M._chapCountOf('') === null);
ck('入れた件数でそのまま作る（一覧に無い 15・1・100 も）', M._chapGrain('15').count === 15 && M._chapGrain('1').count === 1 && M._chapGrain('100').count === 100 && M._chapGrainKey('15') === '15');
ck('範囲外は既定の20件に戻す（黙って100件や0件で頼まない）', M._chapGrainKey('150') === '20' && M._chapGrainKey('0') === '20');
ck('一覧の件数は今までどおり（20 は一覧の20件）', M._chapGrain('20') === M.CHAP_GRAINS['20']);
ck('入れた件数の平均の長さを出す・範囲外は知らせる', M._chapCountHint('15', 54 * 60).text === '動画全体にまんべんなく（平均 約3分ごと）' && M._chapCountHint('150', 600).bad && !M._chapCountHint('', 600).bad);
ck('1件で頼むときに「2〜3件」と言わない', /Math\.max\(1, count - 2\)/.test(wk));
console.log('── ①-3 補足（説明）は中身を書く（v52.980・オーナー「〇〇ガードの基礎の下に〇〇ガードの基礎について説明します、は意味がない」）──');
ck('補足は題名の言い直し・予告（〜について説明します）にせず、語られている中身を言い切りで書くよう頼む', /title の言い直しにしない/.test(wk) && /について説明します/.test(wk) && /中身そのものを言い切りで書く/.test(wk));
ck('補足は60文字程度まで・中身が読み取れなければ空にする', /60文字程度まで/.test(wk) && /推測で書かずに空/.test(wk));
ck('補足の前の頼み方（「そのブックマークの内容を1文で」だけ）に戻っていない', !/【summary】そのブックマークの内容を1文で。省略可。/.test(wk));
console.log('── ①-4 説明の分量（v53.199・オーナー決定「分量は3段階。目安がわかるようにサンプル説明をつける」）──');
{
  // サーバーの頼み方（_worker.js）を切り出して、分量ごとに実際の文を作る
  const W = new Function([wk.slice(wk.indexOf('function _descKey'), wk.indexOf('// くわしい説明は返しが長い')),
    'return { _descKey, _descRule, _descJson };'].join('\n'))();
  const R = k => W._descRule(k, 'summary');
  ck('選べるのは なし／短く／ふつう／くわしく', JSON.stringify(M.CHAP_DESC_KEYS.map(k => M.CHAP_DESCS[k].label)) === '["なし","短く","ふつう","くわしく"]');
  ck('短く・ふつう・くわしく に見本があり、だんだん長い（目安が分かる）',
    M.CHAP_DESCS.short.sample.length > 10 && M.CHAP_DESCS.mid.sample.length > M.CHAP_DESCS.short.sample.length * 1.5 && M.CHAP_DESCS.long.sample.length > M.CHAP_DESCS.mid.sample.length
    && /\n・/.test(M.CHAP_DESCS.long.sample) && !M.CHAP_DESCS.none.sample);
  ck('見本は受け取る上限（max）に収まる', ['short', 'mid', 'long'].every(k => M.CHAP_DESCS[k].sample.length <= M.CHAP_DESCS[k].max));
  ck('画面とサーバーが同じ4つの名前', M.CHAP_DESC_KEYS.every(k => W._descKey(k) === k));
  ck('分量が来ていない・知らない名前は short（今までと同じ頼み方）', W._descKey() === 'short' && W._descKey('xx') === 'short' && R() === R('short') && /1〜2文・60文字程度まで/.test(R()));
  ck('なし: 説明を書かせない', /すべて空/.test(R('none')) && !/良い例/.test(R('none')));
  ck('ふつう: 2〜3文・120文字程度', /2〜3文・120文字程度/.test(R('mid')));
  ck('くわしく: 要点＋「・」の箇条書き3〜5個・水増ししない', /箇条書きを3〜5個/.test(R('long')) && /250〜350文字/.test(R('long')) && /水増ししない/.test(R('long')));
  ck('どの分量でも、題名の言い直し・予告にしない／読み取れなければ空', ['short', 'mid', 'long'].every(k => /title の言い直しにしない/.test(R(k)) && /推測で書かずに空/.test(R(k))));
  ck('自動ブックマークの頼み方に分量の決まりが入る', /\$\{sumRule\}/.test(wk) && /const sumRule = _descRule\(o\.desc, 'summary'\)/.test(wk));
  ck('AIへ選んだ分量（desc）を渡す', /titleLen: grain\.titleLen, desc: descKey \}/.test(vp));
  // 受け取った説明の整え方
  ck('なし: AI が何か返しても説明は空', M._chapDescClean('なにか', 'none') === '');
  ck('短く: 空白を詰めて200文字まで（今までどおり）', M._chapDescClean('  a   b  ', 'short') === 'a b' && M._chapDescClean('あ'.repeat(300), 'short').length === 200 && M._chapDescClean('x', undefined) === 'x');
  ck('くわしく: 箇条書きの改行を残す（文字の \\n で来ても改行にする）', M._chapDescClean('要点。\n・一つ目\n\n・二つ目', 'long') === '要点。\n・一つ目\n・二つ目' && M._chapDescClean('要点。\\n・一つ目', 'long') === '要点。\n・一つ目');
  const n = M._normalizeChapters([{ start: '0:00', title: 'a', summary: '要点。\n・一' }, { start: '5:00', title: 'b', summary: 'x' }], { duration: 600, minSec: 10, maxCount: 20, desc: 'long' });
  ck('検出の結果に分量どおりの説明が入る', n[0].note === '要点。\n・一' && n[1].note === 'x', n);
  const n0 = M._normalizeChapters([{ start: '0:00', title: 'a', summary: 'x' }], { duration: 600, minSec: 10, maxCount: 20, desc: 'none' });
  ck('なし なら説明は入らない', n0[0].note === '', n0);
}
ck('既定は20件', M._chapGrainKey() === '20' && M._chapGrainKey('xx') === '20');
ck('前の版の呼び方（細かめ・ふつう・大きめ）は近い件数に読む', M._chapGrainKey('fine') === '30' && M._chapGrainKey('normal') === '20' && M._chapGrainKey('coarse') === '10');
ck('画面に 細かめ／ふつう／大きめ・「最大◯個」が残っていない', !/'細かめ'|'大きめ'|短めに区切る|ほどよく区切る|この動画なら最大/.test(vp));
ck('AIへは選んだ件数（count）を渡す', /const freeOpts = \{ count: grain\.count,/.test(vp));

console.log('── ② 多く返ってきても、頭から切らない（全体にまんべんなく減らす）──');
// 前半30分に50件・後半23分に10件（前半に偏った返し）→ 20件に
const items = [];
for (let i = 0; i < 50; i++) items.push({ start: fmt(i * 36), title: 'a' + i });
for (let i = 0; i < 10; i++) items.push({ start: fmt(1800 + i * 135), title: 'b' + i });
const g20 = M._chapGrain('20');
const kept = M._normalizeChapters(items, { duration: D53, minSec: M._chapMinSec(g20, D53), maxCount: g20.count });
const late = kept.filter(c => c.time >= 1800).length;
ck(`20件になる（${kept.length}件）`, kept.length === 20, kept.length);
ck(`最後まで残る（最後 ${fmt(kept.at(-1).time)}）`, kept.at(-1).time >= 50 * 60, kept.at(-1).time);
ck(`後半23分にも区切りが残る（${late}件）`, late >= 6, late);
const gaps = kept.map((c, i) => (i + 1 < kept.length ? kept[i + 1].time : D53) - c.time);
ck(`いちばん長い区切りが平均の3倍を超えない（最大 ${fmt(Math.max(...gaps))}・平均 ${fmt(Math.floor(D53 / 20))}）`, Math.max(...gaps) <= 3 * D53 / 20, gaps);
ck('先頭（0:00）は残す', kept[0].time === 0);
ck('少ないときは減らさない（12件 → 12件）', M._chapThin(kept.slice(0, 12), 20, D53).length === 12);

console.log('── ③ サーバー（_worker.js）──');
ck('件数（count）を受け取り、全体を見渡してまんべんなく配分するよう頼む', /const count = Number\(o\.count\) > 0/.test(wk)
   && /最初から最後までを見渡し、話の量に合わせて\$\{count\}件を全体にまんべんなく配分/.test(wk) && /後半を少なくしたり省いたりしない/.test(wk));
ck('前の版（count が無い）からの呼び出しは今までどおり', /: `- チャプターは最大\$\{maxCount\}件まで/.test(wk));
ck('動画（字幕）の最後まで区切る・返しの枠 32768', /動画（字幕）の最後まで区切る。途中で打ち切らない/.test(wk) && /mode === 'chapters'\) return \{ json: true, maxOutputTokens: 32768/.test(wk));

console.log('── ④ それでも途中で止まったら、黙って出さない ──');
ck('最後のブックマークが動画の8割より手前なら、確認画面に知らせる', /lastT < duration \* 0\.8 && !warn\) warn = `最後のブックマークが/.test(vp));
const i18n = fs.readFileSync(path.join(ROOT, 'js/i18n.js'), 'utf8');
ck('新しい文言は英語表示でも訳される', ['"ブックマークの数"', '"件数を変えて検出し直せます"', '"件数"', '"動画全体にまんべんなく"', '動画全体にまんべんなく（平均 約', '最後の(?:チャプター|ブックマーク)が ('].every(k => i18n.includes(k)));

console.log(ng ? `\n✗ ${ng}件の問題` : '\n✓ 自動ブックマーク: 件数を選び、動画全体にまんべんなく');
process.exit(ng ? 1 : 0);
