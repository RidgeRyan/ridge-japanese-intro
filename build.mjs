// Builds both sites. For each one it bundles src/main.ts, puts the script, the CSS and any data files into
// src/index.html, and writes the result to kana/index.html or kanji/index.html (the files people open).
import { build } from 'esbuild';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

/** id of the element that holds the data in the page → data file */
const DATA_FILES = { kanjiData: 'kanji.json', strokeData: 'strokes.json', dictionaryData: 'dictionary.json' };

for (const site of ['kana', 'kanji']) {
  const bundle = await build({
    entryPoints: [`${site}/src/main.ts`],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    minify: process.argv.includes('--minify'),
    write: false,
    charset: 'utf8',
    legalComments: 'inline',
  });
  const script = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').trim();
  const styles = readFileSync(`${site}/src/styles.css`, 'utf8').trim();
  const data = Object.entries(DATA_FILES)
    .filter(([, file]) => existsSync(`${site}/data/${file}`))
    .map(([id, file]) => {
      const json = readFileSync(`${site}/data/${file}`, 'utf8').trim().replaceAll('<', '\\u003c');
      return `<script type="application/json" id="${id}">\n${json}\n</script>\n`;
    })
    .join('');
  const page = readFileSync(`${site}/src/index.html`, 'utf8')
    .replace('/*__CSS__*/', () => styles)
    .replace('<script>\n/*__JS__*/', () => `${data}<script>\n${script}`);
  writeFileSync(`${site}/index.html`, page);
  console.log(`${site}/index.html: ${(page.length / 1024).toFixed(0)} KB`);
}
