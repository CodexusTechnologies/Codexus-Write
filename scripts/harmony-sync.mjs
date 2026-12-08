// Copy the shared Codexus Write interface (src/) into the HarmonyOS project resources.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'harmonyos', 'entry', 'src', 'main', 'resources', 'rawfile', 'app');
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(join(root, 'src'), target, { recursive: true, filter: (p) => !p.endsWith('sw.js') });
console.log('HarmonyOS web assets updated in', target);
