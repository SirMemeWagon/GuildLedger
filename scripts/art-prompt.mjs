import { readFileSync } from 'node:fs';

const style = JSON.parse(readFileSync(new URL('../data/aesthetic.json', import.meta.url)));
const [, , kind, ...subject] = process.argv;
if (!Object.hasOwn(style.promptRecipes, kind) || !subject.join(' ').trim()) {
  console.error('Usage: node scripts/art-prompt.mjs <environment|character|iconOrEmblem> "<subject>"');
  process.exit(1);
}
console.log([subject.join(' '), style.signature, style.promptRecipes[kind]].join(' — '));
