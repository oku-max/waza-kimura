// 音声認識の日本語の字幕の「語のかけらの間の半角の空白」を、読むときと作るときに取ること（v53.242）。
// AssemblyAI の SRT は「ショ ル ダ ーブ リ ッ ジ」のように返す。英語・韓国語の空白と時刻の行は触らない。
import fs from 'fs';
const src = fs.readFileSync(new URL('../js/vpanel.js', import.meta.url), 'utf8');
let ok = 0, ng = 0;
const t = (name, c) => { if (c) { ok++; console.log('  ✓', name); } else { ng++; console.log('  ✗', name); } };
const a = src.indexOf('const _CJK = '), b = src.indexOf('window._cjkJoin');
t('① 空白を取る関数がある', a > 0 && b > a);
const _cjkJoin = new Function(src.slice(a, b) + ';return _cjkJoin;')();
const eq = (s, w) => _cjkJoin(s) === w;
t('② 日本語のかけらをつなぐ', eq('ショ ル ダ ーブ リ ッ ジ を します。 はい、 次', 'ショルダーブリッジをします。はい、次'));
t('③ 数字・英字と日本語の間も取る', eq('パート 1 を L 字 の', 'パート1をL字の'));
t('④ 英語の語どうしの空白は残す', eq('Lachlan Giles の half guard', 'Lachlan Gilesのhalf guard') && eq('hello world', 'hello world'));
t('⑤ 韓国語は触らない', eq('안녕 하세요 반가워요', '안녕 하세요 반가워요'));
t('⑥ 時刻の行は触らない', eq('1\n00:00:00,670 --> 00:00:04,680\nこの レッスン\n', '1\n00:00:00,670 --> 00:00:04,680\nこのレッスン\n'));
const dec = src.slice(src.indexOf('function _gdSubDecode'), a);
t('⑦ Drive の字幕を読むところ（_gdSubDecode）で必ず通す', (dec.match(/return _cjkJoin\(/g) || []).length === 3 && !/return utf8;|return sjis;/.test(dec));
t('⑧ 音声認識で作った字幕を保存する前に通す', /const srt\s*=\s*_cjkJoin\(await srtRes\.text\(\)\)/.test(src));
console.log(ng ? `✗ ${ng}件失敗` : `すべて通過（${ok}件）`); process.exit(ng ? 1 : 0);
