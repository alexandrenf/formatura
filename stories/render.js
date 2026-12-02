#!/usr/bin/env node
/*
 * Frame-accurate renderer for the Instagram Stories invitations.
 *
 * Usage (from repo root, with a static server on :PORT serving the repo):
 *   node stories/render.js <name> [--port 8200] [--fps 30] [--stills-only] [--from 0 --to 15]
 *
 * Reads  stories/<name>.html  and writes
 *   stories/out/<name>.mp4         1080x1920, H.264 High, yuv420p, 30 fps, faststart (Instagram-ready)
 *   stories/out/<name>.png         still at STORY.still seconds (static story)
 *   stories/out/<name>-poster.jpg  same still, JPEG (preview poster)
 *
 * Contract every story page must follow (see stories/README.md):
 *   window.STORY = {
 *     width: 1080, height: 1920,
 *     duration: <seconds>,               // total length
 *     still: <seconds>,                  // best moment for the static PNG (everything readable)
 *     ready: Promise,                    // resolves when fonts, images, textures are loaded
 *     seek(t) { ... }                    // render EXACTLY time t (seconds), synchronously,
 *   }                                    // with no dependence on wall-clock time or rAF.
 *   Pages loaded with ?render must not run their own rAF loop.
 */
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const name = args[0];
if (!name) { console.error('usage: node stories/render.js <name> [--port N] [--fps N] [--stills-only]'); process.exit(1); }
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const port = +opt('port', 8200), fps = +opt('fps', 30);
const stillsOnly = args.includes('--stills-only');
const outDir = path.join(__dirname, 'out');
fs.mkdirSync(outDir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/GPU stall/i.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('requestfailed', r => errors.push('requestfailed: ' + r.url()));

  await page.goto(`http://localhost:${port}/stories/${name}.html?render`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.STORY && window.STORY.ready, null, { timeout: 30000 });
  await page.evaluate(() => window.STORY.ready);
  await page.evaluate(() => document.fonts && document.fonts.ready);
  const { duration, still } = await page.evaluate(() => ({ duration: STORY.duration, still: STORY.still }));
  const seek = t => page.evaluate(t => { STORY.seek(t); }, t);

  // Static story + poster
  await seek(still); await page.waitForTimeout(50);
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  await page.screenshot({ path: path.join(outDir, `${name}-poster.jpg`), type: 'jpeg', quality: 88 });
  console.log(`[${name}] still @${still}s -> out/${name}.png`);
  if (stillsOnly) { report(); await browser.close(); return; }

  const from = +opt('from', 0), to = +opt('to', duration);
  const frames = Math.round((to - from) * fps);
  const mp4 = path.join(outDir, `${name}.mp4`);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p',
    '-r', String(fps), '-movflags', '+faststart', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now();
  for (let f = 0; f < frames; f++) {
    await seek(from + f / fps);
    const buf = await page.screenshot({ type: 'png' });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (f % 30 === 0) process.stdout.write(`\r[${name}] frame ${f}/${frames}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  console.log(`\n[${name}] -> out/${name}.mp4 (${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB)`);
  report();
  await browser.close();

  function report() { if (errors.length) console.log(`[${name}] ERRORS:\n  ` + [...new Set(errors)].slice(0, 10).join('\n  ')); }
})();
