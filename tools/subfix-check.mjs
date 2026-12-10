// 字幕を音で聞き直す（試し・2026-12-10）の検査。AI もクラウドも呼ばない。
//   node --experimental-vm-modules tools/subfix-check.mjs
// ① 字幕の行を時刻つきで読む ② 頼み方が「音で確かめられた所だけ・推測しない・時刻を作らせない」 ③ 画面は字幕（.srt）を書かず .fix.json にだけ保存する
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, '_worker' + '.js'), 'utf8');
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'subfix-')), 'w.mjs');
fs.writeFileSync(tmp, src + '\nexport { _subFixCues, _subFixPrompt };\n');
const W = await import(pathToFileURL(tmp).href);
let bad = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) bad++; };
const srt = '1\n00:00:01,000 --> 00:00:03,000\nデラヒーバー服つけてから\n\n2\n00:01:05,500 --> 00:01:08,000\n足取るように\n';
const c = W._subFixCues(srt);
ok(c.length === 2 && c[0].t === 1 && c[1].t === 65 && c[0].s === 'デラヒーバー服つけてから', '① 字幕の行を時刻つきで読む');
const p = W._subFixPrompt('タイトル: x', c);
ok(/\[0\] 0:01 デラヒーバー服つけてから/.test(p) && /\[1\] 1:05 足取るように/.test(p), '② 行に番号と時刻が付く');
ok(/音声を聞いて正しい言葉が確かめられた所だけ/.test(p) && /推測して埋めない/.test(p), '② 音で確かめた所だけ・推測しない');
ok(!/時刻を(直|変|作)/.test(p.replace(/時刻は字幕のまま/g, '')) && /"fix"/.test(p), '② 時刻を作らせない・直しの一覧だけ返させる');
const vp = fs.readFileSync(path.join(ROOT, 'js/vpanel.js'), 'utf8');
const fn = vp.slice(vp.indexOf('window.vpSubListenFix'), vp.indexOf('window._vpAiKit = {'));
ok(/\.fix\.json/.test(fn) && /_driveUploadText\(token, \{ name, parentId: parent/.test(fn), '③ 直しは .fix.json に保存する');
ok(!/\.srt'|existingId: sub\.id/.test(fn), '③ 字幕のファイルを書き換えない');
console.log(bad ? `\n✗ ${bad} 件` : '\n✓ 字幕の聞き直し: すべて通過'); process.exit(bad ? 1 : 0);
