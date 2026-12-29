import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const read = path => readFileSync(new URL('../' + path, import.meta.url));
const style = JSON.parse(read('data/aesthetic.json'));
const manifest = JSON.parse(read('godot/assets/manifest.json'));

test('Sunlit Ink recipes include guild motifs and the text restriction', () => {
  assert.deepEqual(read('data/aesthetic.json'), read('godot/data/aesthetic.json'));
  assert.equal(manifest.styleId, style.id);
  assert.equal(manifest.style, style.name);
  for (const kind of Object.keys(style.promptRecipes)) {
    const prompt = execFileSync(process.execPath, ['scripts/art-prompt.mjs', kind, 'Test subject'], { encoding: 'utf8' });
    assert.ok(prompt.includes('Test subject') && prompt.includes(style.signature));
    assert.ok(prompt.includes(style.promptRecipes[kind]));
    assert.match(prompt, /zero text/i);
  }
});

test('all game art has a recipe and accurate dimensions, and the shopkeeper uses palette colors', () => {
  const files = readdirSync(new URL('../godot/assets/', import.meta.url))
    .filter(name => /\.(png|svg)$/i.test(name)).map(name => 'godot/assets/' + name);
  assert.deepEqual(manifest.assets.map(asset => asset.path).sort(), files.sort());
  for (const asset of manifest.assets) {
    assert.ok(Object.hasOwn(style.promptRecipes, asset.recipe));
    assert.equal(asset.zeroText, true);
    const bytes = read(asset.path);
    if (asset.path.endsWith('.png')) {
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [asset.width, asset.height]);
    } else {
      const svg = bytes.toString();
      assert.ok(svg.includes(`width="${asset.width}" height="${asset.height}"`));
      assert.doesNotMatch(svg, /<text\b/i);
      for (const color of svg.match(/#[a-f0-9]{6}/gi)) {
        assert.ok(Object.values(style.palette).includes(color), color);
      }
    }
  }
});
