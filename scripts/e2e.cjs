/**
 * End-to-end check of protocol v2 in a real browser (Playwright + Chromium).
 *   npm run build && node scripts/e2e.cjs
 * Covers: no plaintext on the server, Secret Key on new devices, wrong-SK
 * rejection, rollback and relabel detection, recovery rotating SK and RK.
 * Writes screenshots and the final database to $E2E_OUT (default: a temp dir).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync, spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const S = (process.env.E2E_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'wellstack-e2e-'))) + '/';
fs.mkdirSync(S + 'shots', { recursive: true });
const DB = S + 'db.json';
const out = S + 'shots/';
const PW = 'Tangerine-Kettle-49-Orbit';
let server;
const start = () => new Promise((res) => {
  server = spawn('node', ['server/dist/index.js'], { cwd: ROOT, env: { ...process.env, PORT: '8787', DATA_FILE: DB, NODE_ENV: 'production', DECOY_SECRET: 'c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0MTI=', LINK_TOKEN_KEY: 'bGlua3Rva2Vua2V5bGlua3Rva2Vua2V5bGlua3Rva2U=' } });
  server.stdout.on('data', (d) => d.toString().includes('listening') && res());
  server.stderr.on('data', (d) => process.stderr.write('[server] ' + d));
  server.on('exit', (code) => code && (console.error('server exited with', code), process.exit(1)));
});
const stop = () => new Promise((res) => { server.on('exit', res); server.kill(); });
const log = (...a) => console.log('•', ...a);

async function unlock(page, user, pw, sk) {
  await page.getByLabel('Username').fill(user);
  await page.getByLabel('Password').fill(pw);
  if (sk !== undefined) await page.getByRole('textbox', { name: /^Secret Key/ }).fill(sk);
  await page.getByRole('button', { name: 'Unlock' }).click();
}

async function lockVault(page) {
  await page.getByRole('button', { name: /^You:/ }).or(page.getByRole('button', { name: /^You$/ })).first().click();
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
}

(async () => {
  try { execSync('pkill -f "server/dist/index.js"'); } catch {}
  fs.rmSync(DB, { force: true });
  await start();
  const browser = await chromium.launch();
  const errors = [];
  const dev1 = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 });
  const page = await dev1.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  // Register on device 1
  await page.goto('http://localhost:8787/');
  await page.getByRole('button', { name: 'Find my money' }).click();
  await page.getByLabel('Username').fill('demo');
  await page.getByLabel('New password').fill(PW);
  await page.getByLabel('Confirm password').fill(PW);
  await page.getByRole('button', { name: 'Create vault' }).click();
  await page.getByText('Save your Emergency Kit').waitFor({ timeout: 20000 });
  await page.screenshot({ path: out + 'v2-emergency-kit.png' });
  const keys = await page.locator('.recovery-key').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('code')].map((c) => c.textContent).join('-')));
  const [secretKey, recoveryKey] = keys;
  log('secret key format ok:', /^S1-(\w{4}-){7}\w{4}$/.test(secretKey), '| recovery key ok:', /^(\w{4}-){7}\w{4}$/.test(recoveryKey));
  await page.getByLabel(/I have stored/).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Explore with sample numbers instead' }).click();
  await page.locator('.ow[data-save="saved"]').waitFor({ state: 'attached', timeout: 15000 });
  const snapshotV2 = fs.readFileSync(DB, 'utf8'); // vault v2 (after loading sample)
  // make two more edits => v3, v4
  await page.getByRole('button', { name: /^You:/ }).click();
  await page.getByRole('button', { name: /Your numbers/ }).click();
  await page.getByLabel('Monthly take-home pay').fill('3850');
  await page.waitForTimeout(300);
  await page.locator('.ow[data-save="saved"]').waitFor({ state: 'attached', timeout: 15000 });
  await page.getByLabel('Monthly take-home pay').fill('3950');
  await page.waitForTimeout(300);
  await page.locator('.ow[data-save="saved"]').waitFor({ state: 'attached', timeout: 15000 });
  let db = JSON.parse(fs.readFileSync(DB, 'utf8'));
  log('server vault version now', db.users[0].vault.version);
  log('plaintext on server?', /Rent|Groceries|Visa card|Student loan|Gym membership|3950|Tangerine|S1-/.test(fs.readFileSync(DB, 'utf8')));
  log('localStorage keys on device:', await page.evaluate(() => Object.keys(localStorage)));

  // Account linking: connect a sandbox institution; balances arrive sealed to this device.
  await page.getByRole('button', { name: /^You$/ }).click();
  await page.getByRole('button', { name: /All accounts/ }).click();
  await page.getByRole('button', { name: 'Connect an account' }).click();
  await page.getByRole('button', { name: /Sandbox Brokerage/ }).click();
  await page.getByText(/2 accounts · updated/).waitFor({ timeout: 20000 });
  await page.locator('.ow[data-save="saved"]').waitFor({ state: 'attached', timeout: 15000 });
  const linked = fs.readFileSync(DB, 'utf8');
  const u = JSON.parse(linked).users[0];
  log('link stored, token encrypted:', u.links.length === 1 && !linked.includes('sandbox-access-'), '| sealed blobs left after device opened them:', (u.sealed || []).length);
  log('synced balances in plaintext on server?', /Roth IRA|uninvested|2850|620/.test(linked));
  await page.screenshot({ path: out + 'owed-accounts.png', fullPage: true });

  // Transactions: off by default; turned on for a bank, reduced on the device, never in plaintext.
  await page.getByRole('button', { name: 'Connect an account' }).click();
  await page.getByRole('button', { name: /Sandbox Bank/ }).click();
  await page.getByRole('switch', { name: /subscriptions and fees/ }).waitFor({ timeout: 20000 });
  log('transactions off by default:', (await page.getByRole('switch').getAttribute('aria-checked')) === 'false');
  await page.getByRole('switch').click();
  await page.getByText(/Reading Sandbox Bank transactions/).waitFor({ timeout: 20000 });
  await page.locator('.ow[data-save="saved"]').waitFor({ state: 'attached', timeout: 15000 });
  const withTx = fs.readFileSync(DB, 'utf8');
  log('transactions sealed and consumed:', (JSON.parse(withTx).users[0].sealed || []).length === 0);
  log('merchants or fees in plaintext on server?', /Video streaming|Meal kit|Overdraft|Grocery store|Payroll/.test(withTx));
  await page.getByRole('navigation').getByRole('button', { name: 'Found' }).click();
  log('recurring charges found on device:', await page.getByRole('button', { name: /recurring charge|charged you after you cancelled/ }).count() > 0);

  // Forgotten money: record a find and claim it; names and amounts stay inside the vault.
  await page.getByRole('navigation').getByRole('button', { name: 'Found' }).click();
  await page.getByRole('button', { name: /Look for money in your name/ }).click();
  await page.getByLabel('Add a state').selectOption('OH');
  await page.getByRole('button', { name: 'Add', exact: true }).first().click();
  await page.getByRole('button', { name: 'Found money' }).click();
  await page.getByLabel('Total it showed, in dollars').fill('212.40');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: "I've claimed it" }).click();
  await page.getByText('Claimed $212 from Ohio').waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);
  await page.locator('.ow[data-save="saved"]').waitFor({ state: 'attached', timeout: 15000 });
  const afterForgotten = fs.readFileSync(DB, 'utf8');
  log('forgotten money in plaintext on server?', /Ohio|212\.4|F7:/.test(afterForgotten));

  // Pay stub: read on the device (pasted text here; PDFs use the same parser); only the numbers
  // the user accepts go into the vault, encrypted.
  await page.getByRole('navigation').getByRole('button', { name: 'Found' }).click();
  await page.getByRole('button', { name: /Read a pay stub/ }).click();
  await page.getByRole('button', { name: 'Paste the text instead' }).click();
  await page.getByLabel('Pay stub text').fill('Northwind Logistics Inc\nPay frequency: Biweekly\nGross Pay 2,384.62 54,846.26\n401K 71.54 1,645.42\nNet Pay 1,795.25 41,290.75');
  await page.getByRole('button', { name: 'Read it' }).click();
  await page.getByText("Here's what we read").waitFor({ timeout: 10000 });
  log('pay stub yearly pay read:', await page.getByLabel('Yearly pay before tax').inputValue());
  await page.getByRole('button', { name: 'Looks right, use these' }).click();
  await page.waitForTimeout(300);
  await page.locator('.ow[data-save="saved"]').waitFor({ state: 'attached', timeout: 15000 });
  log('pay stub in plaintext on server?', /Northwind|2,384\.62|1795\.25|1,795\.25/.test(fs.readFileSync(DB, 'utf8')));

  // Changing jobs: the old and new employer, an FSA balance at stake; all of it stays in the vault.
  await page.getByRole('navigation').getByRole('button', { name: 'Found' }).click();
  await page.getByRole('button', { name: /^You:/ }).click();
  await page.getByRole('button', { name: /Changing jobs/ }).click();
  await page.getByRole('button', { name: "I'm changing jobs" }).click();
  await page.getByRole('textbox', { name: 'Employer' }).first().fill('Northwind Logistics');
  await page.getByRole('textbox', { name: 'Last day' }).fill('2099-01-15');
  await page.getByLabel(/Health FSA left/).fill('640');
  await page.getByLabel(/401\(k\) balance there/).click();
  await page.getByRole('button', { name: /Use your \$640 FSA before you leave/ }).waitFor({ timeout: 10000 });
  await page.screenshot({ path: out + 'owed-jobchange.png', fullPage: true });
  await page.getByRole('button', { name: /Use your \$640 FSA/ }).click();
  await page.getByRole('button', { name: "I've spent it" }).click();
  await page.getByText('Used your FSA before leaving').waitFor({ timeout: 10000 });
  await page.waitForTimeout(300);
  await page.locator('.ow[data-save="saved"]').waitFor({ state: 'attached', timeout: 15000 });
  const afterJob = fs.readFileSync(DB, 'utf8');
  log('job change in plaintext on server?', /Northwind|F15|2099-01-15/.test(afterJob));
  db = JSON.parse(afterJob); // the genuine latest state, for the attacks below

  await page.getByRole('navigation').getByRole('button', { name: 'Found' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out + 'v2-overview.png', fullPage: true });
  await page.getByRole('button', { name: /^You:/ }).click();
  await page.getByRole('button', { name: /Retirement planner/ }).click();
  await page.locator('.chart svg').first().hover();
  await page.screenshot({ path: out + 'v2-retirement.png', fullPage: true });

  // Same device: lock + unlock with password only
  await lockVault(page);
  await page.getByLabel('Username').fill('demo');
  log('Secret Key field shown on remembered device?', await page.getByRole('textbox', { name: /^Secret Key/ }).count() > 0);
  await unlock(page, 'demo', PW);
  await page.getByText("Found for you in").waitFor({ timeout: 20000 });
  log('remembered device unlock: ok');

  // Device 2 (fresh browser profile): needs Secret Key
  const dev2 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const p2 = await dev2.newPage();
  await p2.goto('http://localhost:8787/');
  await p2.getByRole('button', { name: 'I already have an account' }).click();
  await p2.getByLabel('Username').fill('demo');
  log('Secret Key field shown on new device?', await p2.getByRole('textbox', { name: /^Secret Key/ }).count() > 0);
  await p2.screenshot({ path: out + 'v2-new-device.png' });
  const wrongSk = 'S1-' + 'A'.repeat(32).match(/.{4}/g).join('-');
  await unlock(p2, 'demo', PW, wrongSk);
  await p2.getByRole('alert').waitFor();
  log('new device, right password + WRONG Secret Key ->', (await p2.getByRole('alert').textContent()).trim());
  await unlock(p2, 'demo', PW, secretKey);
  await p2.getByText("Found for you in").waitFor({ timeout: 20000 });
  log('new device, password + Secret Key: ok');
  await lockVault(p2);

  // Rollback attack: malicious server serves the older v2 vault (with its true label)
  await lockVault(page);
  await stop();
  fs.writeFileSync(DB, snapshotV2);
  await start();
  await unlock(page, 'demo', PW);
  await page.getByRole('alert').waitFor({ timeout: 20000 });
  log('ROLLBACK (old vault, old label) ->', (await page.getByRole('alert').textContent()).trim());
  // Relabel attack: old ciphertext presented as the current version number
  await stop();
  const old = JSON.parse(snapshotV2);
  const cur = structuredClone(db); // latest state (copy: db must stay genuine)
  cur.users[0].vault.blob = old.users[0].vault.blob; // v2 blob under the latest label
  fs.writeFileSync(DB, JSON.stringify(cur));
  await start();
  await unlock(page, 'demo', PW);
  await page.getByRole('alert').waitFor({ timeout: 20000 });
  log('RELABEL (old vault, new label) ->', (await page.getByRole('alert').textContent()).trim());
  // restore the genuine state
  await stop();
  fs.writeFileSync(DB, JSON.stringify(db));
  await start();

  // Recovery on a third device: recovery key only, rotates both keys
  const dev3 = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const p3 = await dev3.newPage();
  await p3.goto('http://localhost:8787/');
  await p3.getByRole('button', { name: 'I already have an account' }).click();
  await p3.getByRole('button', { name: 'Forgot password?' }).click();
  await p3.getByLabel('Username').fill('demo');
  await p3.getByLabel('Recovery key').fill(recoveryKey.toLowerCase());
  await p3.getByLabel('New password').fill('Granite-Lantern-77-Violet');
  await p3.getByLabel('Confirm password').fill('Granite-Lantern-77-Violet');
  await p3.getByRole('button', { name: 'Reset password' }).click();
  await p3.getByText('Save your Emergency Kit').or(p3.getByRole('alert')).first().waitFor({ timeout: 30000 });
  if (await p3.getByRole('alert').count()) { log('RECOVERY ERROR:', await p3.getByRole('alert').textContent()); await p3.screenshot({ path: out + 'v2-recovery-error.png' }); }
  await p3.getByText('Save your Emergency Kit').waitFor({ timeout: 20000 });
  const keys3 = await p3.locator('.recovery-key').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('code')].map((c) => c.textContent).join('-')));
  log('recovery rotated Secret Key:', keys3[0] !== secretKey, '| rotated recovery key:', keys3[1] !== recoveryKey);
  await p3.getByLabel(/I have stored/).check();
  await p3.getByRole('button', { name: 'Continue' }).click();
  log('after recovery, take-home pay field preserved:', await p3.getByText(/Found for you in/).count() > 0);
  // Old Secret Key on device 1 no longer works with the new password
  await unlock(page, 'demo', 'Granite-Lantern-77-Violet');
  await page.getByRole('alert').waitFor({ timeout: 20000 });
  log('device 1 with stale Secret Key after recovery ->', (await page.getByRole('alert').textContent()).trim());
  // The message asks for the new Secret Key: this device must offer a way to type one.
  await page.getByRole('button', { name: /use a different one/ }).click();
  await unlock(page, 'demo', 'Granite-Lantern-77-Violet', keys3[0]);
  await page.getByText(/Found for you in/).waitFor({ timeout: 30000 });
  log('device 1 unlocks after entering the new Secret Key via override link: ok');
  await lockVault(page);
  await page.getByLabel('Username').fill('demo');
  const storedSk = await page.evaluate(() => localStorage.getItem('wellstack.sk.demo'));
  log('device 1 now remembers the NEW Secret Key:', storedSk === keys3[0], '| field hidden:', (await page.getByRole('textbox', { name: /^Secret Key/ }).count()) === 0);

  log('page errors:', errors.filter((e) => !/401|Failed to load resource/.test(e)));
  fs.copyFileSync(DB, S + 'db-after-e2e.json');
  await browser.close();
  await stop();
})().catch(async (e) => { console.error(e); try { await stop(); } catch {} process.exit(1); });
