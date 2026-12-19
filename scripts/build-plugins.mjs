#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const PLUGINS_DIR = path.join(ROOT, 'plugins');
const DIST_PLUGINS = path.join(ROOT, 'dist', 'plugins');

function validateManifest(manifest, dirName) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object') {
    throw new Error(`${dirName}/manifest.json must be a JSON object.`);
  }
  if (manifest.manifestVersion !== 1) errors.push('manifestVersion must be 1');
  if (typeof manifest.id !== 'string' || !manifest.id.trim()) errors.push('id must be a non-empty string');
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) errors.push('name must be a non-empty string');
  if (typeof manifest.version !== 'string' || !manifest.version.trim()) errors.push('version must be a non-empty string');
  if (typeof manifest.minSupVersion !== 'string' || !manifest.minSupVersion.trim()) errors.push('minSupVersion must be a non-empty string');
  if (manifest.iFrame !== true) errors.push('iFrame must be true');
  if (!Array.isArray(manifest.hooks) || !manifest.hooks.includes('dayChange')) errors.push('hooks must include "dayChange"');

  if (errors.length > 0) {
    throw new Error(`Invalid ${dirName}/manifest.json:\n- ${errors.join('\n- ')}`);
  }
}

function stripExports(source) {
  return source.replace(/^export\s+(?=(?:const|let|var|function|async\s+function)\b)/gm, '');
}

function buildPlugin(pluginDir) {
  const dirName = path.basename(pluginDir);
  const manifestPath = path.join(pluginDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return;

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  validateManifest(manifest, dirName);

  const shamsiInline = stripExports(
    fs.readFileSync(path.join(pluginDir, 'shamsi.js'), 'utf8')
  ).trim();
  const timeblocksPath = path.join(pluginDir, 'timeblocks.js');
  const hasTimeblocks = fs.existsSync(timeblocksPath);
  const timeblocksInline = hasTimeblocks
    ? stripExports(fs.readFileSync(timeblocksPath, 'utf8')).trim()
    : '';
  const stylesCss = fs.readFileSync(path.join(pluginDir, 'styles.css'), 'utf8').trim();
  const pluginTemplate = fs.readFileSync(path.join(pluginDir, 'plugin.js'), 'utf8');
  const indexTemplate = fs.readFileSync(path.join(pluginDir, 'index.html'), 'utf8');

  if (!pluginTemplate.includes('/* __SHAMSI_LIB__ */')) {
    throw new Error(`${dirName}/plugin.js is missing /* __SHAMSI_LIB__ */ placeholder`);
  }
  if (!indexTemplate.includes('/* __STYLES_CSS__ */') || !indexTemplate.includes('/* __SHAMSI_LIB__ */')) {
    throw new Error(`${dirName}/index.html is missing required inline placeholders`);
  }
  if (hasTimeblocks && !indexTemplate.includes('/* __TIMEBLOCKS_LIB__ */')) {
    throw new Error(`${dirName}/index.html is missing /* __TIMEBLOCKS_LIB__ */ placeholder`);
  }

  const builtPlugin = pluginTemplate.replace('/* __SHAMSI_LIB__ */', () => shamsiInline);
  const builtIndex = indexTemplate
    .replace('/* __STYLES_CSS__ */', () => stylesCss)
    .replace('/* __SHAMSI_LIB__ */', () => shamsiInline)
    .replace('/* __TIMEBLOCKS_LIB__ */', () => timeblocksInline);

  const outDir = path.join(DIST_PLUGINS, manifest.id);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(outDir, 'plugin.js'), builtPlugin, 'utf8');
  fs.writeFileSync(path.join(outDir, 'index.html'), builtIndex, 'utf8');

  // Syntax check bundled plugin.js and inline index.html script
  execFileSync(process.execPath, ['--check', path.join(outDir, 'plugin.js')], { stdio: 'inherit' });
  const scriptMatch = /<script>([\s\S]*?)<\/script>/.exec(builtIndex);
  if (!scriptMatch) throw new Error(`${dirName}/index.html has no inline <script>`);
  new Function(scriptMatch[1]);

  const zipPath = path.join(DIST_PLUGINS, `${manifest.id}.zip`);
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

  execFileSync(
    'zip',
    [
      '-q',
      '-j',
      zipPath,
      path.join(outDir, 'manifest.json'),
      path.join(outDir, 'plugin.js'),
      path.join(outDir, 'index.html'),
    ],
    { stdio: 'inherit' }
  );

  const stat = fs.statSync(zipPath);
  console.log(`Built dist/plugins/${manifest.id}.zip (${stat.size} bytes)`);
}

function main() {
  if (!fs.existsSync(PLUGINS_DIR)) return;
  for (const entry of fs.readdirSync(PLUGINS_DIR, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      buildPlugin(path.join(PLUGINS_DIR, entry.name));
    }
  }
}

main();
