const { buildSync } = require('esbuild');
const fs = require('node:fs');
const read = (path) => fs.readFileSync(path, 'utf8');
const out = buildSync({
  entryPoints: ['src/game.mjs'],
  bundle: true,
  minify: true,
  write: false,
  target: 'es2022',
  legalComments: 'inline',
}).outputFiles[0].text;
const assets = ['@fontsource-variable/manrope', '@fontsource/barlow-condensed', 'three'];
const notices = assets.map((d) => read('node_modules/' + d + '/LICENSE')).join('\n\n');
const css = read('src/style.css').replace(
  /url\(['"](@fontsource[^'"]+\.woff2)['"]\)/g,
  (_, path) =>
    'url(data:font/woff2;base64,' + fs.readFileSync('node_modules/' + path).toString('base64') + ')',
);
const html = read('src/shell.html')
  .replace('/*STYLE*/', () => css)
  .replace('/*GAME*/', () => out.replace(/<\/script/gi, '<\\/script'))
  .replace('NOTICES', () => notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;'));
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/Apex-Hour.html', html);
console.log('Built standalone game in dist/Apex-Hour.html (' + Buffer.byteLength(html) + ' bytes)');
