// AssemblyAI の頼み方を変えて同じ音声を書き起こし、結果を残す（字幕の精度の比べ用・アプリでは使わない）。
// 使い方: ASSEMBLYAI_API_KEY=… OUT=… node tools/asr-lab/aai.mjs <音声> <名前> <設定名> ['{"追加の指定":…}']
// 鍵はリポジトリ・ログに出さない。upload は「authorization: <鍵>」（Bearer を付けない）。
import fs from 'node:fs';
const KEY = process.env.ASSEMBLYAI_API_KEY;
const OUT = process.env.OUT || './asr-out/';
const AAI = 'https://api.assemblyai.com/v2';
const [file, name, cfg, extra = '{}'] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const H = KEY ? { authorization: KEY } : {}; // 鍵が無ければプロキシが付ける

// 同じ音声は1回だけ送る
const upCache = OUT + name + '.upload.json';
let url;
if (/^https?:/.test(file)) url = file; // 公開の URL を直接読ませる（upload を通らない）
else if (fs.existsSync(upCache)) url = JSON.parse(fs.readFileSync(upCache, 'utf8')).upload_url;
else {
  const r = await fetch(AAI + '/upload', { method: 'POST', headers: H, body: fs.readFileSync(file) });
  const j = await r.json(); if (!r.ok) { console.log('upload', r.status, JSON.stringify(j).slice(0, 300)); process.exit(1); }
  fs.writeFileSync(upCache, JSON.stringify(j)); url = j.upload_url;
}
const payload = { audio_url: url, ...JSON.parse(extra) };
const t0 = Date.now();
let r = await fetch(AAI + '/transcript', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: JSON.stringify(payload) });
let j = await r.json();
if (!r.ok) { console.log(name, cfg, 'start', r.status, JSON.stringify(j).slice(0, 400)); process.exit(1); }
while (j.status !== 'completed' && j.status !== 'error') {
  await new Promise(s => setTimeout(s, 2500));
  j = await (await fetch(AAI + '/transcript/' + j.id, { headers: H })).json();
}
fs.writeFileSync(OUT + `${name}.${cfg}.json`, JSON.stringify(j, null, 1));
if (j.status === 'error') { console.log(name, cfg, 'ERROR', j.error); process.exit(1); }
fs.writeFileSync(OUT + `${name}.${cfg}.txt`, j.text || '');
console.log(name, cfg, `${Math.round((Date.now() - t0) / 1000)}s`, j.speech_model_used || j.speech_model, j.language_code, `${(j.text || '').length}字`);
