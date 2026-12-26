/* Run with Playwright Core and Chrome against an isolated, fixture-enabled preview. */
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.env.STUDIO_URL || 'http://localhost:15173/customizer';
(async () => {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: process.env.SOFTWARE_GL ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : [],
  });
  try {
    const page = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 } });
    const errors = [];
    let api = 0;
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (req) => {
      if (req.url().includes('/api/')) api++;
    });
    await page.addInitScript(() => {
      const original = WebGL2RenderingContext.prototype.drawElements;
      window.metrics = { frames: 0, draws: 0, first: null };
      let counted = false;
      WebGL2RenderingContext.prototype.drawElements = function (...args) {
        const m = window.metrics;
        m.draws++;
        if (!counted) {
          counted = true;
          if (!m.first) m.first = performance.now();
          m.frames++;
          queueMicrotask(() => {
            counted = false;
          });
        }
        return original.apply(this, args);
      };
    });
    await page.goto(url);
    await page.waitForFunction(() => window.metrics.frames > 0);
    const wait = (ms) => page.waitForTimeout(ms);
    const tap = (selector) => page.locator(selector).first().tap();
    const step = (i) => tap('.ns nav button:nth-child(' + i + ')');
    await step(2);
    await wait(1800);
    await tap('.ns-sheet .ns-pick');
    await tap('.ns-sheet .ns-handle');
    await tap('.ns-sheet [aria-label="Increase thickness"]');
    await tap('.ns-sheet .ns-wide');
    await tap('.ns-sheet .ns-handle');
    await tap('.ns-inspect');
    await wait(600);
    await tap('.ns-tools .ns-tabs button:nth-child(3)');
    await step(3);
    await tap('.ns-sheet .ns-tabs button:nth-child(3)');
    await step(4);
    assert.equal(await page.evaluate(() => document.body.scrollWidth > innerWidth), false);
    await page.setViewportSize({ width: 1366, height: 850 });
    await step(2);
    await wait(5000);
    const stats = () => page.evaluate(() => ({ ...window.metrics, time: performance.now() }));
    const before = await stats();
    await wait(1000);
    const idle = await stats();
    const requests = api;
    await page.locator('[aria-label="Orbit"]').click();
    const start = await stats();
    await wait(6000);
    const end = await stats();
    await page.locator('[aria-label="Reset"]').click();
    const frames = end.frames - start.frames;
    console.log(
      JSON.stringify({
        firstDrawMs: Math.round(before.first),
        idleDraws: idle.draws - before.draws,
        orbitFrames: frames,
        elapsedMs: Math.round(end.time - start.time),
        fps: +((frames * 1000) / (end.time - start.time)).toFixed(1),
        drawsPerFrame: +((end.draws - start.draws) / frames).toFixed(1),
        cameraApiRequests: api - requests,
        errors,
      }),
    );
    assert.ok(frames > 0);
    assert.equal(api, requests);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
