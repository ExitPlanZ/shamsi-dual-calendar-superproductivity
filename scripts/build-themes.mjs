#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const THEMES_DIR = path.join(ROOT, 'themes');
const DIST_THEMES = path.join(ROOT, 'dist', 'themes');

function validateCss(css, fileName) {
  if (!css.trim()) {
    throw new Error(`${fileName} is empty.`);
  }
  if (/@import\b/i.test(css)) {
    throw new Error(`${fileName} must not contain @import rules.`);
  }
  if (/javascript:/i.test(css)) {
    throw new Error(`${fileName} must not contain javascript: URLs.`);
  }

  // Strip comments and check balanced braces
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth < 0) throw new Error(`${fileName} has an unmatched closing brace '}'.`);
    }
  }
  if (depth !== 0) {
    throw new Error(`${fileName} has ${depth} unclosed '{' brace(s).`);
  }
}

function main() {
  if (!fs.existsSync(THEMES_DIR)) return;
  fs.mkdirSync(DIST_THEMES, { recursive: true });

  for (const entry of fs.readdirSync(THEMES_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const themeDir = path.join(THEMES_DIR, entry.name);
    for (const file of fs.readdirSync(themeDir)) {
      if (!file.endsWith('.css')) continue;
      const srcPath = path.join(themeDir, file);
      const css = fs.readFileSync(srcPath, 'utf8');
      validateCss(css, `${entry.name}/${file}`);
      const destPath = path.join(DIST_THEMES, file);
      fs.writeFileSync(destPath, css, 'utf8');
      console.log(`Built dist/themes/${file} (${Buffer.byteLength(css, 'utf8')} bytes)`);
    }
  }
}

main();
