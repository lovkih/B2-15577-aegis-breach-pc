// Anti-shell guard for starter_template: verifies that an unimplemented starter
// MUST fail core gameplay completeness checks (expected exit code 1 on raw starter).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'src');

function readAllTsFiles(dir) {
  let combined = '';
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      combined += readAllTsFiles(full);
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      combined += `\n/* ${path.relative(root, full)} */\n` + fs.readFileSync(full, 'utf8');
    }
  }
  return combined;
}

const allSrc = readAllTsFiles(srcDir);

const requiredImplementations = [
  { name: 'Shield Wall destruction logic', pattern: /shieldWallsBroken\s*\+\+|shield_wall.*hp\s*-=/i },
  { name: 'Fuel Barrel chain detonation', pattern: /chainDetonations\s*\+\+|fuelBarrelChainDelay/i },
  { name: 'Sniper 0.9s laser telegraph + LOS', pattern: /telegraphSec|hasLineOfSight/i },
  { name: 'Dual-phase Boss transition', pattern: /bossPhase2Triggered\s*=\s*true/i },
];

const missing = requiredImplementations.filter((item) => !item.pattern.test(allSrc));
if (missing.length > 0) {
  console.log(`[ANTI-SHELL] Expected starter incompleteness detected (${missing.length}/${requiredImplementations.length} core features unimplemented):`);
  for (const m of missing) console.log(`  - MISSING: ${m.name}`);
  process.exit(1);
}
console.log('[ANTI-SHELL] All core combat systems detected.');
process.exit(0);
