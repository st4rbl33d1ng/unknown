import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const ALLOWED_HEX = new Set([
  '#000000',
  '#0a0a0a',
  '#1f1f1f',
  '#e8e8e8',
  '#8a8a8a',
  '#4a4a4a',
  '#e9dfbd',
]);

function walk(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) results.push(...walk(full));
    else results.push(full);
  }
  return results;
}

const webSrcFiles = walk('web/src');
const styleFiles = webSrcFiles.filter(
  (file) => file.endsWith('.css') || file.endsWith('.astro'),
);

test('web/package.json uses only JetBrains Mono fontsource dependency', () => {
  const pkg = JSON.parse(readFileSync('web/package.json', 'utf8'));
  const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
  const fontDeps = Object.keys(allDeps).filter((name) =>
    name.startsWith('@fontsource/'),
  );
  assert.deepEqual(fontDeps, ['@fontsource/jetbrains-mono']);
});

test('all web styles and favicon use only the R2 palette colors', () => {
  const filesToCheck = [...styleFiles, 'web/public/favicon.svg'];
  const violations = [];
  for (const file of filesToCheck) {
    const content = readFileSync(file, 'utf8');
    const hexMatches = content.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
    for (const hex of hexMatches) {
      const normalized = hex.toLowerCase();
      if (!ALLOWED_HEX.has(normalized)) {
        violations.push(`${file}: disallowed hex ${hex}`);
      }
    }
    if (/\brgba?\s*\(/i.test(content) || /\bhsla?\s*\(/i.test(content)) {
      violations.push(`${file}: disallowed rgb()/hsl() color function`);
    }
  }
  assert.deepEqual(violations, []);
});

test('no Y2K fonts, classes, or visual artifacts remain in web/src', () => {
  const forbidden = [
    /vt323/i,
    /special\s*elite/i,
    /\.bevel\b/i,
    /\bclass="[^"]*\bbevel\b/i,
    /\.marquee\b/i,
    /\.odometer\b/i,
    /@keyframes\s+drift\b/i,
    /grayscale\s*\(/i,
  ];
  const violations = [];
  for (const file of webSrcFiles) {
    const content = readFileSync(file, 'utf8');
    for (const pattern of forbidden) {
      if (pattern.test(content)) {
        violations.push(`${file}: matched ${pattern}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});
