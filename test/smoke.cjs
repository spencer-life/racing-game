// Offline Chromium smoke, including a real WebGL 2 garage and grid. Control
// rAF explicitly to exercise keyboard input without depending on wall time.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 960, height: 600 },
      deviceScaleFactor: 0.5,
      offline: true,
    });
    const errors = [],
      requests = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('request', (req) => {
      if (/^https?:/.test(req.url())) requests.push(req.url());
    });
    page.setDefaultTimeout(120000);
    await page.addInitScript(() => {
      const queue = [];
      let time = 0;
      Object.defineProperty(navigator, 'getGamepads', {
        value: () => {
          throw new DOMException('blocked', 'SecurityError');
        },
      });
      window.requestAnimationFrame = (callback) => queue.push(callback);
      window.advanceFrames = (n, step = 120) => {
        time = Math.max(time, performance.now());
        for (let i = 0; i < n; i++) {
          time += step;
          for (const cb of queue.splice(0)) cb(time);
        }
      };
      localStorage.setItem('apex-hour.v1.prefs', JSON.stringify({ low: true, assist: 2, laps: 1 }));
    });
    const click = (selector) => page.evaluate((sel) => document.querySelector(sel).click(), selector);
    const step = (n) => page.evaluate((n) => window.advanceFrames(n), n);
    const get = (selector) => page.locator(selector).textContent();
    const ready = (sel) =>
      page.waitForFunction((s) => !document.querySelector(s).hidden, sel, { polling: 100 });
    await page.goto(pathToFileURL(resolve('dist/Apex-Hour.html')).href);
    await ready('#garage');
    assert.equal(await get('#model'), '911 GT3 Cup');
    for (const [width, height] of [
      [390, 844],
      [844, 390],
      [1280, 720],
      [1920, 1080],
      [960, 600],
    ]) {
      await page.setViewportSize({ width, height });
      const ok = await page.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        return (
          box('footer').bottom === innerHeight &&
          box('footer').top > box('header').bottom &&
          ['#audio', '#layout', '#event', '#start', '#settings', '#inspect', '#prev', '#next'].every((s) => {
            const b = box(s),
              el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
            return el && el.closest(s);
          })
        );
      });
      assert.ok(ok, 'Unreachable controls at ' + width + '×' + height);
    }
    console.log('Garage and layout checks passed');
    await click('#next');
    assert.equal(await get('#model'), 'AMR24');
    await click('#paints button:nth-child(2)');
    assert.equal(await page.locator('#paints button:nth-child(2)').getAttribute('aria-pressed'), 'true');
    await click('#inspect');
    await click('[data-shot="1"]');
    await step(1);
    await click('[data-shot="4"]');
    const downloadEvent = page.waitForEvent('download');
    await click('#savePhoto');
    const photo = await downloadEvent;
    assert.equal(photo.suggestedFilename(), 'Apex-Hour-Lineup.png');
    const bytes = require('node:fs').readFileSync(await photo.path());
    assert.equal(bytes.toString('ascii', 1, 4), 'PNG');
    assert.ok(bytes.length > 20000, 'Expected nonempty rendered image');
    await photo.delete();
    console.log('Two-car photo exported');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#garage').isVisible(), true);
    await click('#settings');
    await click('[data-act="mph"]');
    await click('[data-act="manual"]');
    await click('[data-act="ok"]');
    await click('#layout');
    await click('[data-act="1"]');
    assert.equal(await get('#course'), 'McDowell Sprint');
    await click('#event');
    await click('[data-act="trial"]');
    assert.equal(await get('#session'), 'Time trial');
    await click('#start');
    await step(2);
    await ready('#hud');
    await step(1);
    console.log('Loaded grid offline');
    await page.keyboard.down('w');
    await step(41);
    assert.ok(Number(await get('#speed')) > 5, 'No acceleration');
    await click('#upshift');
    await step(1);
    assert.equal(await get('#gear'), '2');
    await click('#downshift');
    await step(1);
    assert.equal(await get('#gear'), '1');
    await page.keyboard.press('c');
    await step(1);
    await page.keyboard.press('c');
    await step(1);
    await page.keyboard.up('w');
    await page.keyboard.press('p');
    assert.equal(await get('#inner h2'), 'Paused');
    await click('[data-act="watch"]');
    await step(1);
    await click('#play');
    const replayExport = page.waitForEvent('download');
    await click('#saveReplay');
    const frame = await replayExport;
    assert.equal(frame.suggestedFilename(), 'Apex-Hour-AMR24.png');
    await frame.delete();
    await click('#reCam');
    await step(1);
    await click('#exitReplay');
    assert.equal(await get('#inner h2'), 'Paused');
    await click('[data-act="resume"]');
    await page.keyboard.press('r');
    await step(2);
    assert.equal(await get('#speed'), '0');
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#panel').isVisible());
    assert.equal(await page.evaluate(() => document.activeElement.dataset.act), 'resume');
    await click('[data-act="quit"]');
    await ready('#garage');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('apex-hour.v1.prefs')));
    assert.deepEqual(
      [saved.car, saved.paints[1], saved.trial, saved.layout, saved.mph],
      [1, 1, true, 1, false],
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log('PASS · WebGL, keyboard, replay, pause, recovery, return, preferences, no external requests');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
