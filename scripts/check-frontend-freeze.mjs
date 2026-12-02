#!/usr/bin/env node
// Frontend design freeze guard.
// Fails if index.html changed anywhere OUTSIDE the API-WIRING marker blocks.
// Usage: node scripts/check-frontend-freeze.mjs <base-ref>   (default origin/main)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const base = process.argv[2] || 'origin/main';
const strip = (html) => html
  .replace(/<!-- API-WIRING:HEAD:START[\s\S]*?<!-- API-WIRING:HEAD:END -->/, '<!--HEAD-SLOT-->')
  .replace(/<!-- API-WIRING:START[\s\S]*?<!-- API-WIRING:END -->/, '<!--BODY-SLOT-->');

let before;
try {
  before = execFileSync('git', ['show', `${base}:index.html`], { encoding: 'utf8' });
} catch {
  console.log('No index.html on base ref; skipping freeze check.');
  process.exit(0);
}
const after = readFileSync('index.html', 'utf8');

if (!after.includes('API-WIRING:START') || !after.includes('API-WIRING:HEAD:START')) {
  console.error('FROZEN: API-WIRING markers were removed from index.html.');
  process.exit(1);
}
const a = strip(before).split('\n'), b = strip(after).split('\n');
if (a.join('\n') === b.join('\n')) {
  console.log('OK: index.html design untouched (changes only inside API-WIRING blocks).');
  process.exit(0);
}
let i = 0; while (i < a.length && a[i] === b[i]) i++;
console.error(`FROZEN: index.html changed outside API-WIRING blocks (first difference near line ${i + 1}).`);
console.error(`  base:  ${(a[i] ?? '<end of file>').trim().slice(0, 160)}`);
console.error(`  this:  ${(b[i] ?? '<end of file>').trim().slice(0, 160)}`);
console.error('Frontend design is owned by JM. Revert those lines, or ask JM to make the change.');
process.exit(1);
