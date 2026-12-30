// Drives the real site in a browser against a fresh local database: npm test
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = 8799, BASE = `http://localhost:${PORT}`, state = mkdtempSync(join(tmpdir(), 'acrew-'));
execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'a-crew', '--local', '--persist-to', state], { stdio: 'ignore' });
const server = spawn('npx', ['wrangler', 'dev', '--port', PORT, '--inspector-port', PORT + 100, '--persist-to', state, '--var', 'RECOVERY_CODE:TEST-CODE-1234'], { stdio: 'pipe', detached: true });
let log = ''; server.stdout.on('data', d => log += d); server.stderr.on('data', d => log += d);
const browser = await chromium.launch();
let n = 0;
const step = async (name, fn) => { await fn(); console.log(`ok ${++n} - ${name}`); };

try {
  for (let i = 0; ; i++) { try { if ((await fetch(BASE + '/api/version')).ok) break; } catch {} if (i > 60) throw new Error('server did not start'); await new Promise(r => setTimeout(r, 500)); }
  const errors = [];
  const watch = pg => { pg.on('pageerror', e => errors.push(String(e))); pg.on('console', m => m.type() === 'error' && !/status of 4\d\d/.test(m.text()) && errors.push(m.text())); return pg; };
  const pub = watch(await browser.newPage({ viewport: { width: 1360, height: 900 } })); pub.setDefaultTimeout(8000);
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const adm = watch(await ctx.newPage()); adm.setDefaultTimeout(8000);
  const api = (method, path, body, page = adm) => page.evaluate(async ([m, p, b]) => {
    const r = await fetch('/api/' + p, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, ...(await r.json()) };
  }, [method, path, body]);
  const toast = t => adm.locator('#toast.show', { hasText: t }).waitFor();
  const dlg = () => adm.locator('dialog[open]');
  const button = (name, scope = adm) => scope.getByRole('button', { name, exact: true });
  const open = async () => { await pub.goto(BASE + '/'); await pub.locator('.board').first().waitFor(); };
  const cardOf = async name => (await pub.locator('.card', { hasText: name }).locator('dd').allInnerTexts()).map(Number);     // [goals, wins]
  const order = i => pub.locator('.board').nth(i).locator('.who').allInnerTexts();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP8z4APMOGVHbHSAEEsAROxCnMTAAAAAElFTkSuQmCC', 'base64');

  await step('empty public site works', async () => {
    await pub.goto(BASE); await pub.getByText('No players yet').waitFor();
    assert.equal(await pub.locator('h1').innerText(), 'A CREW');
  });
  await step('visitors cannot change anything', async () => {
    for (const [m, p] of [['POST', 'players'], ['PUT', 'players/1'], ['PUT', 'players/1/stats'], ['DELETE', 'players/1'], ['GET', 'admins'], ['POST', 'admins'], ['DELETE', 'admins/1'], ['PUT', 'password']])
      assert.equal((await api(m, p, m === 'GET' || m === 'DELETE' ? null : {}, pub)).status, 401, `${m} ${p}`);
    assert.equal((await fetch(BASE + '/api/login', { method: 'POST', headers: { origin: 'https://evil.example' }, body: '{}' })).status, 403);
  });
  await step('first admin is created with the recovery code only', async () => {
    await adm.goto(BASE + '/admin/');
    await button('First time here, or forgot your password?').click();
    const fill = async (code, a, b) => { await adm.getByLabel('Recovery code').fill(code); await adm.getByLabel('Username').fill('Captain'); await adm.getByLabel('New password', { exact: true }).fill(a); await adm.getByLabel('New password again').fill(b); await button('Save and sign in').click(); };
    await fill('WRONG', 'crew-pass-2026', 'crew-pass-2026'); await adm.getByText('That recovery code is not right.').waitFor();
    await fill('test-code-1234', 'short', 'short'); await adm.getByText('at least 10 characters').first().waitFor();
    await fill('test-code-1234', 'crew-pass-2026', 'crew-pass-2026'); await adm.getByText('No players yet').waitFor();
  });
  await step('add players, one with a photo', async () => {
    for (const [name, g, w] of [['Test Alpha', 4, 3], ['Test Bravo', 0, 5], ['Test Charlie', 6, 1]]) {
      await button('Add player').first().click();
      const d = dlg(); await d.getByLabel('Player name').fill(name); await d.getByLabel('Goals').fill(String(g)); await d.getByLabel('Wins').fill(String(w));
      if (g === 4) { await d.locator('input[type=file]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: png }); await d.getByText('New photo ready').waitFor(); }
      await button('Add player', d).click(); await d.waitFor({ state: 'detached' });
    }
    await open();
    assert.deepEqual(await cardOf('Test Alpha'), [4, 3]);
    assert.deepEqual(await order(0), ['Test Charlie', 'Test Alpha', 'Test Bravo']);
    assert.deepEqual(await order(1), ['Test Bravo', 'Test Alpha', 'Test Charlie']);
    const r = await fetch(BASE + await pub.locator('.card img').getAttribute('src')); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg');
    assert.doesNotMatch(await pub.locator('body').innerText(), /jersey|position|season|match|forward|no\. \d/i);
  });
  await step('two players cannot share a name', async () => {
    await button('Add player').first().click(); const d = dlg();
    await d.getByLabel('Player name').fill('test alpha'); await button('Add player', d).click(); await d.getByText('already a player called').waitFor(); await button('Cancel', d).click();
  });
  await step('+ and − save, and both leaderboards on an open page reorder by themselves', async () => {
    for (let i = 0; i < 3; i++) await button('Add one: goals for Test Alpha').click();
    for (let i = 0; i < 3; i++) await button('Add one: wins for Test Alpha').click();
    await button('Take away one: wins for Test Bravo').click(); await toast('Saved');
    await pub.locator('.board').first().locator('.first', { hasText: 'Test Alpha' }).waitFor({ timeout: 20000 });
    assert.deepEqual(await cardOf('Test Alpha'), [7, 6]); assert.deepEqual(await order(1), ['Test Alpha', 'Test Bravo', 'Test Charlie']);
  });
  await step('negative and invalid numbers are refused everywhere', async () => {
    const box = adm.getByLabel('Goals for Test Bravo', { exact: true });
    await button('Take away one: goals for Test Bravo').click(); assert.equal(await box.inputValue(), '0');
    await box.fill('-5'); await box.press('Tab'); await toast('whole number'); assert.equal(await box.inputValue(), '0');
    const { players: [p] } = await api('GET', 'data');
    for (const bad of [{ goals: -1 }, { wins: -1 }, { goals: 1.5 }, { goals: '3' }, { wins: null }, { wins: 10000 }]) {
      assert.equal((await api('PUT', `players/${p.id}/stats`, bad)).status, 400, JSON.stringify(bad));
      assert.equal((await api('PUT', 'players/' + p.id, { name: 'x', goals: 0, wins: 0, ...bad })).status, 400, JSON.stringify(bad));
    }
    assert.equal((await api('POST', 'players', { name: '  ', goals: 0, wins: 0 })).status, 400);
    assert.equal((await api('PUT', 'players/' + p.id, { name: 'x', goals: 0, wins: 0, photo: { type: 'image/png', data: 'PHNjcmlwdD4=' } })).status, 400);
  });
  await step('edit name, type numbers, change and remove photos', async () => {
    await button('Edit Test Charlie').click(); const d = dlg();
    await d.getByLabel('Player name').fill('Renamed <b>Charlie</b>'); await d.getByLabel('Goals').fill('12'); await d.locator('input[type=file]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: png }); await d.getByText('New photo ready').waitFor();
    await button('Save changes', d).click(); await d.waitFor({ state: 'detached' });
    await button('Edit Test Alpha').click(); await button('Remove photo', dlg()).click(); await button('Save changes', dlg()).click(); await dlg().waitFor({ state: 'detached' });
    await open(); assert.equal((await order(0))[0], 'Renamed <b>Charlie</b>'); assert.equal(await pub.locator('.card img').count(), 1);
  });
  await step('search players', async () => {
    await adm.getByLabel('Search players').fill('renam'); assert.equal(await adm.locator('.prow').count(), 1); await adm.getByLabel('Search players').fill('zzz'); await adm.getByText('No player matches').waitFor(); await adm.getByLabel('Search players').fill('');
  });
  await step('delete a player', async () => {
    await button('Delete Test Alpha').click(); await button('Delete player', dlg()).click(); await toast('Player deleted');
    await open(); assert.equal(await pub.locator('.card').count(), 2); assert.equal((await order(1))[0], 'Test Bravo');
  });
  await step('add a second admin, change password, sign out and back in; data is still there', async () => {
    await button('Logins').click(); const [pw, add] = [adm.locator('.panel').nth(1), adm.locator('.panel').nth(2)];
    await add.getByLabel('Their username').fill('helper'); await add.getByLabel('New password', { exact: true }).fill('helper-pass-1'); await add.getByLabel('New password again').fill('helper-pass-1'); await add.getByLabel('Your current password').fill('crew-pass-2026'); await button('Add admin').click(); await toast('Admin added');
    await pw.getByLabel('Your current password').fill('wrong-password'); await pw.getByLabel('New password', { exact: true }).fill('new-crew-pass-1'); await pw.getByLabel('New password again').fill('new-crew-pass-1'); await button('Change password').click(); await pw.getByText('current password is not right').waitFor();
    await pw.getByLabel('Your current password').fill('crew-pass-2026'); await button('Change password').click(); await toast('Password changed');
    await button('Remove').click(); await button('Remove admin', dlg()).click(); await toast('Admin removed');
    const token = (await ctx.cookies()).find(c => c.name === '__Host-acrew'); assert.ok(token.httpOnly && token.secure && token.sameSite === 'Strict');
    await button('Sign out').click(); await adm.getByRole('heading', { name: 'Admin login' }).waitFor();
    await ctx.addCookies([token]); assert.equal((await api('GET', 'admins')).status, 401, 'old session must be dead'); await ctx.clearCookies();
    await adm.getByLabel('Username').fill('captain'); await adm.getByLabel('Password').fill('crew-pass-2026'); await button('Sign in').click(); await adm.getByText('Wrong username or password.').waitFor();
    await adm.getByLabel('Password').fill('new-crew-pass-1'); await button('Sign in').click(); await adm.getByText('Test Bravo').waitFor();
    await adm.reload(); await adm.getByText('Test Bravo').waitFor();
  });
  await step('password guessing is blocked', async () => {
    let last; for (let i = 0; i < 17; i++) last = await api('POST', 'login', { username: 'captain', key: 'a'.repeat(64) }, pub); assert.equal(last.status, 429);
  });
  assert.deepEqual(errors, [], 'no browser errors');
  console.log(`\nAll ${n} checks passed.`);
} catch (e) { console.error(e, '\n--- server ---\n' + log.slice(-2500)); process.exitCode = 1; }
finally { await browser.close(); process.kill(-server.pid); rmSync(state, { recursive: true, force: true }); }
