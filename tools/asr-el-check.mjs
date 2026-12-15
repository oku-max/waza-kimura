// 字幕の書き起こしを ElevenLabs で作る経路（v53.247）を、ElevenLabs と AssemblyAI を偽物にして踏む。無料・AI 呼び出しなし。
// node tools/asr-el-check.mjs
// ① 鍵が無ければ今までどおり AssemblyAI だけ（ElevenLabs を呼ばない）
// ② 鍵があれば ElevenLabs（scribe_v3・動画は封筒の URL で渡す・AssemblyAI を呼ばない）。待つ間は空白を流し、最後に JSON
// ③ ElevenLabs が失敗しても AssemblyAI には切り替えない（v53.281）。理由と engine:'elevenlabs'・クレジット切れなら quota を返す
// ④ 状態・字幕・文は el_ の id で書き起こしを取り直して作る。言語は2文字に直す
// ⑤ 字幕は語の時刻そのまま・文の終わりと1秒以上の間で切る・文字数を超えない・1文字ずつ空白で区切らない
// ⑥ engine:'aai' なら AssemblyAI。話されている言語が英語なら AssemblyAI・日本語は ElevenLabs に jpn で渡す（v53.281）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, '_worker' + '.js'), 'utf8');
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'asr-el-')), 'w.mjs');
fs.writeFileSync(tmp, src + '\nexport { handleAsrStart as __start, handleAsrStatus as __status, handleAsrSrt as __srt, handleAsrSentences as __sent };\n');
let fail = 0;
const ck = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('    ', JSON.stringify(info).slice(0, 600)); } };

// 日本語は1文字ずつ・英語は語ごとに時刻が付く（ElevenLabs の実物と同じ形）
const ja = (s, t0, step = 0.1) => [...s].map((c, i) => ({ text: c, start: +(t0 + i * step).toFixed(2), end: +(t0 + (i + 1) * step).toFixed(2), type: 'word' }));
const WORDS = [
  ...ja('クイックレビューを行います。', 0.2),
  { text: ' ', start: 1.6, end: 1.7, type: 'spacing' },
  ...ja('相手がサイドコントロール。', 2.3),
  { text: '(拍手)', start: 3.7, end: 3.9, type: 'audio_event' },
  ...ja('一、二のタイミングで襟を持って、相手のズボンも捉えておきますね。', 4.0),   // 32文字
  ...ja('もう一度', 12.0), // 1秒以上の間の後
  { text: '。', start: 13.6, end: 13.6, type: 'word' }, // 句点だけが間を置いて自分の時刻で来る（2026-12-10 実物）
  ...ja('はい', 13.65),
];
let calls = [], elMode = 'ok', elLang = 'jpn';
globalThis.fetch = async (url, o = {}) => {
  url = String(url); calls.push({ url, o });
  if (url.startsWith('https://api.elevenlabs.io/v1/speech-to-text/transcripts/')) {
    return Response.json({ language_code: elLang, text: 'x', words: WORDS, audio_duration_secs: 13.5, transcription_id: 'abc123' });
  }
  if (url === 'https://api.elevenlabs.io/v1/speech-to-text') {
    if (elMode === 'failkt' && o.body.getAll('keyterms').length) return Response.json({ detail: { message: 'keyterms rejected' } }, { status: 422 });
    // 実物（2026-12-12）: 利用枠が 0 のときの返事
    if (elMode === 'quota') return Response.json({ detail: { type: 'invalid_request', code: 'quota_exceeded', status: 'quota_exceeded', message: 'This request exceeds your quota of 10000. You have 0 credits remaining, while 161 credits are required for this request.' } }, { status: 401 });
    if (elMode === 'fail') return Response.json({ detail: { message: 'Failed to download the file' } }, { status: 400 });
    if (elMode === 'empty') return Response.json({ language_code: 'jpn', text: '', words: [], transcription_id: 'zzz999' });
    return Response.json({ language_code: elLang, text: 'x', words: WORDS, audio_duration_secs: 13.5, transcription_id: 'abc123' });
  }
  if (url.startsWith('https://api.assemblyai.com/v2/transcript')) return Response.json({ id: 'aai-1', status: 'queued' });
  throw new Error('想定外の呼び出し ' + url);
};
const W = await import(pathToFileURL(tmp).href);
const BASE = { URL_SIGNING_KEY: 'k', ASSEMBLYAI_API_KEY: 'a' };
const start = async (env, b = {}) => {
  calls = [];
  const r = await W.__start(new Request('https://wk.example/api/asr-start', { method: 'POST', body: JSON.stringify(Object.assign({ fileId: 'F1', token: 'T', title: '08-Quick2 アームスロー.mp4' }, b)) }), env);
  const raw = await r.text();
  return { status: r.status, raw, d: JSON.parse(raw) };
};
const hosts = () => calls.map(c => new URL(c.url).host);

console.log('① 鍵が無ければ今までどおり AssemblyAI');
let s = await start(BASE);
ck('AssemblyAI だけを呼ぶ', hosts().length === 1 && hosts()[0] === 'api.assemblyai.com', hosts());
ck('返事は今までと同じ形（id・題名の語・説明）', s.status === 200 && s.d.id === 'aai-1' && s.d.engine === 'assemblyai' && s.d.kt > 0 && s.d.prompt === true, s.d);

console.log('② 鍵があれば ElevenLabs');
const EENV = Object.assign({ ELEVENLABS_API_KEY: 'e' }, BASE);
s = await start(EENV);
ck('ElevenLabs だけを呼ぶ', hosts().length === 1 && hosts()[0] === 'api.elevenlabs.io', hosts());
const fd = calls[0].o.body;
ck('scribe_v3・動画は封筒の URL（/api/asr-src?t=）・音の印なし・語ごとの時刻', fd.get('model_id') === 'scribe_v3' && /^https:\/\/wk\.example\/api\/asr-src\?t=/.test(fd.get('cloud_storage_url')) && fd.get('tag_audio_events') === 'false' && fd.get('timestamps_granularity') === 'word' && fd.get('no_verbatim') === 'true' && !fd.get('file'), [...fd.keys()]);
ck('Drive の鍵（token）を URL に生のまま出さない', !String(fd.get('cloud_storage_url')).includes('T&') && !/token=/.test(fd.get('cloud_storage_url')));
ck('言語を指定しなければ language_code を送らない（向こうが判定）', !fd.has('language_code'));
ck('鍵は xi-api-key で送る', calls[0].o.headers['xi-api-key'] === 'e');
ck('返事: el_ の id・終わっている・言語は2文字', s.status === 200 && s.d.id === 'el_abc123' && s.d.status === 'completed' && s.d.engine === 'elevenlabs' && s.d.lang === 'ja', s.d);
ck('JSON として読める（前の空白は読み飛ばせる）', JSON.parse('   ' + s.raw).id === 'el_abc123');

console.log('③ 失敗しても AssemblyAI には切り替えない（v53.281）');
elMode = 'fail'; s = await start(EENV);
ck('ElevenLabs だけを呼ぶ（AssemblyAI を呼ばない）', JSON.stringify(hosts()) === JSON.stringify(['api.elevenlabs.io']), hosts());
ck('id なし・理由と engine:elevenlabs を返す・クレジット切れの印は付けない', !s.d.id && /Failed to download/.test(s.d.detail) && s.d.engine === 'elevenlabs' && !s.d.quota && !s.d.elFailed, s.d);
elMode = 'empty'; s = await start(EENV);
ck('空の書き起こしも失敗として返す（AssemblyAI へ行かない）・利用枠切れの印は付けない', !s.d.id && /空/.test(s.d.error || '') && !hosts().includes('api.assemblyai.com') && !s.d.quota, s.d);
elMode = 'quota'; s = await start(EENV, { elTerms: ['ラッソー', 'デラヒーバ'] });
ck('利用枠切れ（実物の返事）: AssemblyAI を呼ばず、quota の印と理由を返す', !s.d.id && s.d.quota === true && s.d.engine === 'elevenlabs' && /0 credits/.test(s.d.detail) && !hosts().includes('api.assemblyai.com'), s.d);
ck('利用枠切れ: 語を外して ElevenLabs に頼み直さない（1回だけ呼ぶ）', JSON.stringify(hosts()) === JSON.stringify(['api.elevenlabs.io']), hosts());
elMode = 'ok';

console.log('④ 状態・字幕・文');
const get = async (fn, q) => { calls = []; const r = await fn(new Request('https://wk.example/api/x?' + q), EENV); return { status: r.status, text: await r.text() }; };
let g = await get(W.__status, 'id=el_abc123');
let st = JSON.parse(g.text);
ck('状態: completed・秒・言語 ja・モデル', st.status === 'completed' && st.sec === 13.5 && st.lang === 'ja' && st.model === 'scribe_v3', st);
ck('取り直しは transcripts/{id}', calls.length === 1 && calls[0].url.endsWith('/speech-to-text/transcripts/abc123'), calls.map(c => c.url));
elLang = 'eng'; st = JSON.parse((await get(W.__status, 'id=el_abc123')).text); elLang = 'jpn';
ck('eng → en', st.lang === 'en', st);
g = await get(W.__status, 'id=aai-1');
ck('el_ でない id は今までどおり AssemblyAI', calls.length === 1 && calls[0].url.includes('assemblyai'), calls.map(c => c.url));
g = await get(W.__status, 'id=el_../../x');
ck('形のおかしい el_ の id は ElevenLabs に送らない', !calls.some(c => c.url.includes('elevenlabs')), calls.map(c => c.url));

console.log('⑤ 字幕の区切り');
g = await get(W.__srt, 'id=el_abc123&chars=20');
const cues = g.text.trim().split(/\n\n+/).map(b => { const l = b.split('\n'); const m = l[1].match(/(\d+):(\d+):(\d+),(\d+) --> (\d+):(\d+):(\d+),(\d+)/); const t = (h, mi, se, ms) => +h * 3600 + +mi * 60 + +se + +ms / 1000; return { n: l[0], s: t(m[1], m[2], m[3], m[4]), e: t(m[5], m[6], m[7], m[8]), text: l.slice(2).join('\n') }; });
ck('SRT の形（番号・時刻・本文）', g.status === 200 && cues.length >= 5 && cues.every((c, i) => c.n === String(i + 1)), g.text.slice(0, 300));
ck('文の終わりで切る', cues[0].text === 'クイックレビューを行います。' && cues[1].text === '相手がサイドコントロール。', cues.slice(0, 2));
ck('時刻は語の時刻そのまま（最初の文字の start ～ 最後の文字の end）', Math.abs(cues[0].s - 0.2) < 0.001 && Math.abs(cues[0].e - 1.6) < 0.001 && Math.abs(cues[1].s - 2.3) < 0.001, cues.slice(0, 2));
ck('文字数（20）を超えない・読点で切る', cues.every(c => c.text.length <= 20) && cues.some(c => /持って、$/.test(c.text)), cues.map(c => c.text));
ck('1文字ずつ空白で区切らない・音の印（拍手）を入れない', cues.every(c => !/[ァ-ン] [ァ-ン]/.test(c.text) && !/拍手/.test(c.text)), cues.map(c => c.text));
ck('1秒以上の間で切る', cues[cues.length - 2].text.startsWith('もう一度') && Math.abs(cues[cues.length - 2].s - 12) < 0.001, cues.slice(-2));
ck('間を置いて来た「。」だけの行を作らず、前の文にくっつける（v53.248）', cues.every(c => !/^[。、]+$/.test(c.text)) && cues[cues.length - 2].text === 'もう一度。', cues.map(c => c.text));
ck('句点の無い最後の語も落とさない', cues[cues.length - 1].text === 'はい', cues.slice(-1));
ck('時刻が前へ戻らない・重ならない', cues.every((c, i) => c.e > c.s && (i === 0 || c.s >= cues[i - 1].e - 1e-9)), cues);
g = await get(W.__sent, 'id=el_abc123');
const sents = JSON.parse(g.text).sentences;
ck('文は句点で区切り、文字数では切らない', sents.length === 5 && sents[2].text === '一、二のタイミングで襟を持って、相手のズボンも捉えておきますね。' && sents[3].text === 'もう一度。' && sents[4].text === 'はい', sents);

console.log('⑥ 指定');
s = await start(EENV, { engine: 'aai' });
ck("engine:'aai' なら AssemblyAI", hosts().length === 1 && hosts()[0] === 'api.assemblyai.com', hosts());
s = await start(EENV, { langCode: 'en' });
ck('話されている言語が英語なら AssemblyAI だけ（言語は en）', JSON.stringify(hosts()) === JSON.stringify(['api.assemblyai.com']) && JSON.parse(calls[0].o.body).language_code === 'en' && s.d.id === 'aai-1', hosts());
s = await start(EENV, { langCode: 'ja' });
ck('日本語なら ElevenLabs に jpn で渡す', JSON.stringify(hosts()) === JSON.stringify(['api.elevenlabs.io']) && calls[0].o.body.get('language_code') === 'jpn' && s.d.id === 'el_abc123', hosts());

console.log('⑦ 技の名前（keyterms・v53.256）');
elMode = 'ok';
const KT = ['デラヒーバ', 'ラッソーガード', 'デラヒーバ', '', 'x'.repeat(51)];
s = await start(EENV, { elTerms: KT });
ck('keyterms で1語ずつ渡す（空・重なり・50文字超えは外す）', JSON.stringify(calls[0].o.body.getAll('keyterms')) === JSON.stringify(['デラヒーバ', 'ラッソーガード']) && s.d.kt === 2, calls[0].o.body.getAll('keyterms'));
s = await start(EENV, { elTerms: KT, plain: true });
ck('plain:true なら付けない', calls[0].o.body.getAll('keyterms').length === 0);
s = await start(EENV);
ck('渡されなければ付けない（今までと同じ）', calls[0].o.body.getAll('keyterms').length === 0);
elMode = 'failkt'; s = await start(EENV, { elTerms: KT });
ck('付けて断られたら、付けずに ElevenLabs へ1回だけ頼み直す（AssemblyAI へは行かない）', JSON.stringify(hosts()) === JSON.stringify(['api.elevenlabs.io', 'api.elevenlabs.io']) && calls[1].o.body.getAll('keyterms').length === 0 && s.d.id === 'el_abc123', hosts());
s = await start(EENV, { elTerms: KT, langCode: 'en' });
const aaiBody = JSON.parse(calls.find(c => c.url.includes('assemblyai')).o.body);
ck('AssemblyAI には技の名前の一覧を渡さない（題名の語だけ）', !(aaiBody.keyterms_prompt || []).includes('ラッソーガード'), aaiBody.keyterms_prompt);
elMode = 'ok';
const vp = fs.readFileSync(path.join(ROOT, 'js/vpanel.js'), 'utf8');
ck('画面は検索辞書の日本語の呼び名を elTerms で渡す・話されている言語が英語なら渡さない（英語は英語の呼び名を terms で・v53.299）', /const _isEnSrc = srcLang \? srcLang === 'en' : subLang === 'en'/.test(vp) && /elTerms: _isEnSrc \? \[\] : _elKeytermsOf\(\), terms: _isEnSrc \? _enKeytermsOf\(\) : \[\]/.test(vp) && /window\.SEARCH_DICT/.test(vp.slice(vp.indexOf('const _elKeytermsOf'), vp.indexOf('const _elKeytermsOf') + 400)));

console.log(fail ? `\n✗ ${fail}件` : '\n✓ 全部通りました');
process.exit(fail ? 1 : 0);
