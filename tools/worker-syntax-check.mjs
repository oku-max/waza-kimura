// サーバーのファイルが文法として読めること（デプロイして初めて壊れていると分かる、を防ぐ。v53.199）。
// node --experimental-vm-modules tools/worker-syntax-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, '_worker' + '.js'), 'utf8');
try {
  new vm.SourceTextModule(src);
  console.log('✓ サーバーのファイル: 文法エラーなし');
} catch (e) {
  console.log('✗ サーバーのファイル: ' + (e && e.message));
  process.exit(1);
}
