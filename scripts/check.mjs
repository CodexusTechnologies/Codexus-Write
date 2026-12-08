// Quick health check: every script parses and every file the app references exists.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;

for (const dir of ['src/js', 'desktop']) {
  for (const f of readdirSync(join(root, dir)).filter((x) => x.endsWith('.js'))) {
    try { new vm.Script(readFileSync(join(root, dir, f), 'utf8'), { filename: f }); }
    catch (e) { failed++; console.error('Syntax error in', dir + '/' + f, e.message); }
  }
}
const html = readFileSync(join(root, 'src/index.html'), 'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) {
  if (!existsSync(join(root, 'src', m[1]))) { failed++; console.error('Missing file referenced by index.html:', m[1]); }
}
if (failed) { console.error(failed + ' problem(s) found'); process.exit(1); }
console.log('All checks passed');
