// Sync canonical JSON data files from data/ -> godot/data/ and verify parity.
// Usage:
//   node scripts/sync-godot-data.mjs          # copy files and verify SHA-256 parity
//   node scripts/sync-godot-data.mjs --check  # verify parity without writing

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC_DIR = join(ROOT, 'data');
const DST_DIR = join(ROOT, 'godot', 'data');

export const SYNC_FILES = [
  'extended-cast.json',
  'town.json',
  'town-history.json',
  'cast.json',
  'goods.json',
  'economy.json',
  'audit-cycle-1.json',
  'aesthetic.json',
  'business-tracks.json',
  'bodyguards.json',
  'legacy.json',
  'magic.json',
  'lore-snippets.json',
];

function sha256(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

const checkOnly = process.argv.includes('--check');

if (!checkOnly) {
  mkdirSync(DST_DIR, { recursive: true });
}

let mismatches = 0;
for (const name of SYNC_FILES) {
  const src = join(SRC_DIR, name);
  const dst = join(DST_DIR, name);

  if (!existsSync(src)) {
    console.error(`MISSING SOURCE: data/${name}`);
    mismatches += 1;
    continue;
  }

  if (!checkOnly) {
    copyFileSync(src, dst);
  }

  if (!existsSync(dst)) {
    console.error(`MISSING TARGET: godot/data/${name}`);
    mismatches += 1;
    continue;
  }

  const srcHash = sha256(src);
  const dstHash = sha256(dst);
  if (srcHash !== dstHash) {
    console.error(`DRIFT: ${name} (data=${srcHash.slice(0, 12)} godot=${dstHash.slice(0, 12)})`);
    mismatches += 1;
  } else {
    console.log(`${checkOnly ? 'OK' : 'SYNCED'} ${name} (${srcHash.slice(0, 12)})`);
  }
}

if (mismatches > 0) {
  console.error(`\nParity check failed: ${mismatches} issue(s).`);
  process.exit(1);
}

console.log(`\nGodot data parity verified (${SYNC_FILES.length}/${SYNC_FILES.length} files match).`);
