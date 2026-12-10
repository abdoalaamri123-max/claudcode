// Builds one self-contained, offline HTML file: dist/mpd_simulator.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const res = await build({ entryPoints: ['src/js/main.js'], bundle: true, format: 'iife', minify: true, write: false, target: ['es2020'], legalComments: 'none' });
const js = res.outputFiles[0].text.split('</script').join('<\\/script');
const css = readFileSync('src/css/app.css', 'utf8');
let html = readFileSync('src/index.html', 'utf8');
html = html.split('/*__CSS__*/').join(css).split('/*__JS__*/').join(js);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/mpd_simulator.html', html);
writeFileSync('dist/index.html', html);
console.log(`dist/mpd_simulator.html ${(html.length / 1024).toFixed(0)} KB`);
