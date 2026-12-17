import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const THEME_PATH = path.resolve(
  __dirname,
  '../themes/obsidian-alabaster/obsidian-alabaster.css'
);

test('Obsidian & Alabaster theme CSS exists and is valid', () => {
  const css = fs.readFileSync(THEME_PATH, 'utf8');
  assert.ok(css.trim().length > 0, 'Theme CSS must not be empty');
  assert.equal(/@import\b/i.test(css), false, 'Theme CSS must not use @import');
  assert.equal(/javascript:/i.test(css), false, 'Theme CSS must not use javascript:');

  // Balanced braces check (ignoring comments)
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    assert.ok(depth >= 0, 'Unmatched closing brace in theme CSS');
  }
  assert.equal(depth, 0, 'Unclosed brace in theme CSS');
});

test('Obsidian & Alabaster theme defines required Super Productivity and Material tokens', () => {
  const css = fs.readFileSync(THEME_PATH, 'utf8');
  for (const token of [
    '--bg:',
    '--card-bg:',
    '--text-color:',
    '--c-primary:',
    '--mat-sys-surface:',
    '--mat-sys-primary:',
    '--mdc-switch-selected-track-color:',
    '--mat-switch-selected-track-color:',
    '--mdc-tab-indicator-active-indicator-color:',
    '.mdc-tab-indicator__content--underline',
    'body.isDarkTheme',
  ]) {
    assert.ok(css.includes(token), `Missing expected token/selector: ${token}`);
  }
});
