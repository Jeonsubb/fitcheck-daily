// node .harness/play/build-play.mjs → play/fitcheck-play.html (one file, no server)
import * as esbuild from 'esbuild';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
const r = await esbuild.build({
  entryPoints: ['.harness/play/play.ts'],
  bundle: true,
  format: 'esm',
  minify: true,
  write: false,
  outdir: 'play-out',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  alias: { '@devvit/web/client': './.harness/play/devvit-client.ts' },
  loader: { '.webp': 'dataurl', '.css': 'empty' },
  logLevel: 'warning',
});
let js = '';
// CSS comes from the Vite build (Tailwind processed): run `npm run build` first
let css = readdirSync('dist/client').filter((f) => f.endsWith('.css')).map((f) => readFileSync('dist/client/' + f, 'utf8')).join('\n');
for (const f of r.outputFiles) if (f.path.endsWith('.js')) js += f.text;
const icons = 'data:image/webp;base64,' + readFileSync('public/icons.webp').toString('base64');
js = js.split('url(/icons.webp)').join(`url(${icons})`);
const species = 'data:image/webp;base64,' + readFileSync('public/species.webp').toString('base64');
js = js.split('url(/species.webp)').join(`url(${species})`);
// the sprites are named in the stylesheet: inline them there once
css = css.split('url(/icons.webp)').join(`url(${icons})`).split('url(/species.webp)').join(`url(${species})`);
const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>Fit Check · play test</title><meta name="claude:search" content="A dress-up game play test. You get a theme and 180 seconds to style a chibi 3D character with clothes, hair, makeup and accessories, then post the outfit to a runway where it is ranked by upvotes against other players' fits. Hand-drawn ink lines on paper texture."><style>html,body,#root{height:100%;margin:0}${css}</style></head>
<body><div id="root"><div style="font:14px Courier New,monospace;padding:40px 20px;text-align:center;color:#7a6d60">Dressing the other players…</div></div><script type="module">${js.replace(/<\/script/g, '<\\/script')}</script></body></html>`;
mkdirSync('play', { recursive: true });
writeFileSync('play/fitcheck-play.html', html);
console.log(`play/fitcheck-play.html (${Math.round(html.length / 1024)} KB)`);
