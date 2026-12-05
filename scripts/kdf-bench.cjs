// PBKDF2 timing in a real browser. NOTE: CDP CPU throttling slows JavaScript but NOT
// WebCrypto (it runs natively off the main thread), so throttled rows are not a
// phone measurement. For a real low-end device, run the page.evaluate body in
// Chrome on that device (remote debugging), or use Playwright's _android API.
// Usage: npm run build && npm start, then: node scripts/kdf-bench.cjs
const { chromium, devices } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['Moto G4'] });
  const page = await ctx.newPage();
  await page.goto('http://localhost:8787/');
  const cdp = await ctx.newCDPSession(page);
  const results = [];
  for (const rate of [1, 4, 6]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const r = await page.evaluate(async () => {
      const enc = new TextEncoder();
      const key = await crypto.subtle.importKey('raw', enc.encode('Tangerine-Kettle-49-Orbit'), 'PBKDF2', false, ['deriveBits']);
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const time = async (it) => { const t = performance.now(); await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: it }, key, 256); return performance.now() - t; };
      await time(10000);
      const out = {};
      for (const it of [600000, 1000000, 2000000]) { const xs = []; for (let i = 0; i < 3; i++) xs.push(await time(it)); xs.sort((a,b)=>a-b); out[it] = Math.round(xs[1]); }
      // A pure-JS workload, to show whether throttling reached the page at all.
      const t = performance.now(); let h = 0; for (let i = 0; i < 3e7; i++) h = (h * 31 + i) | 0; out.jsLoop = Math.round(performance.now() - t);
      return out;
    });
    results.push({ throttle: `${rate}x`, ...r });
  }
  console.table(results);
  console.log('hardwareConcurrency', await page.evaluate(() => navigator.hardwareConcurrency), 'host cores', require('os').cpus().length, require('os').cpus()[0].model);
  await browser.close();
})();
