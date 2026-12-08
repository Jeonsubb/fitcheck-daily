// Renders tile thumbnails with headless Chrome (WebGL via SwiftShader).
// usage: node tools/build-icons.mjs [path-to-chrome]
// needs: npm i -D playwright-core (or a global install)
import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';
import os from 'os';
const { chromium } = await import('playwright-core');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-icons-'));
await build({ entryPoints: ['.harness/icons.ts'], bundle: true, format: 'iife', outfile: path.join(tmp, 'icons.js'), logLevel: 'warning' });
fs.writeFileSync(path.join(tmp, 'icons.html'), '<!doctype html><body style="margin:0"><div id="h" style="width:440px;height:760px"></div><script src="icons.js"></script></body>');
const br = await chromium.launch({ executablePath: process.argv[2] || undefined, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
const pg = await br.newPage();
pg.on('pageerror', (e) => console.error(e.message));
await pg.goto('file://' + path.join(tmp, 'icons.html'));
await pg.waitForFunction(() => window.build);
const r = await pg.evaluate(() => window.build());
fs.writeFileSync('public/icons.webp', Buffer.from(r.url.split(',')[1], 'base64'));
fs.writeFileSync('src/shared/icons.json', JSON.stringify({ cols: r.cols, cell: r.cell, w: r.w, h: r.h, at: r.map }) + '\n');
console.log('icons', Object.keys(r.map).length, fs.statSync('public/icons.webp').size, 'bytes');
// character thumbnails for the Who panel
const sp = await pg.evaluate(() => window.buildSpecies());
fs.writeFileSync('public/species.webp', Buffer.from(sp.url.split(',')[1], 'base64'));
console.log('species', sp.n);
await br.close();
