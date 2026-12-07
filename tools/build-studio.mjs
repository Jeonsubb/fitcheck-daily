// Builds the Fit Check Studio into ONE self-contained HTML file: studio/index.html
// usage: node tools/build-studio.mjs          (build once)
//        node tools/build-studio.mjs --watch  (rebuild on change, serve on :5310)
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';

const watch = process.argv.includes('--watch');
const out = 'studio/index.html';
mkdirSync('studio', { recursive: true });

const write = (js) => {
  const css = readFileSync('src/client/studio/studio.css', 'utf8');
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fit Check Studio</title><style>${css}</style></head>
<body><div id="root"></div><script>${js.replace(/<\/script/g, '<\\/script')}</script></body></html>`;
  writeFileSync(out, html);
  console.log(`studio → ${out} (${Math.round(html.length / 1024)} KB)`);
};

const opts = {
  entryPoints: ['src/client/studio/studio.tsx'],
  bundle: true,
  format: 'iife',
  minify: true,
  write: false,
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
  plugins: [{ name: 'out', setup(b) { b.onEnd((r) => r.outputFiles && write(r.outputFiles[0].text)); } }],
};

if (watch) {
  const ctx = await esbuild.context(opts);
  await ctx.watch();
  createServer((_, res) => { res.setHeader('content-type', 'text/html'); res.end(readFileSync(out)); }).listen(5310);
  console.log('Studio at http://localhost:5310 (watching)');
} else {
  await esbuild.build(opts);
}
