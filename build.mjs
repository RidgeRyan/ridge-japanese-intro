// Builds the single-file app: bundles src/main.ts, inlines it and the CSS into src/index.html,
// and writes the result to ./index.html (the file people download and open).
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const js = await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: process.argv.includes('--minify'),
  write: false,
  charset: 'utf8',
  legalComments: 'inline',
});
const css = readFileSync('src/styles.css', 'utf8');
const html = readFileSync('src/index.html', 'utf8')
  .replace('/*__CSS__*/', () => css.trim())
  .replace('/*__JS__*/', () => js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').trim());
writeFileSync('index.html', html);
console.log(`index.html: ${(html.length / 1024).toFixed(0)} KB`);
