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
  const score = async label => (await pub.locator('.scoreboard div', { hasText: label }).locator('dd').innerText()).trim();
  const openHome = async () => { await pub.goto(BASE + '/#/'); await pub.reload(); await pub.locator('.scoreboard').waitFor(); await pub.waitForTimeout(1100); };
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGP8z4APMOGVHbHSAEEsAROxCnMTAAAAAElFTkSuQmCC', 'base64');

  await step('empty public site works', async () => {
    await pub.goto(BASE); await pub.getByText('No matches recorded yet').waitFor();
    assert.match(await pub.locator('h1').innerText(), /A CREW/);
  });
  await step('visitors cannot change anything', async () => {
    for (const [m, p] of [['POST', 'players'], ['PUT', 'players/1/stats'], ['DELETE', 'players/1'], ['POST', 'matches'], ['PUT', 'settings'], ['POST', 'seasons'], ['GET', 'admins'], ['POST', 'admins'], ['PUT', 'password']])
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
  await step('add players, with a photo', async () => {
    for (const [name, num, pos, g, w, pl] of [['Test Striker', 9, 'Forward', 4, 3, 5], ['Test Keeper', 1, 'Goalkeeper', 0, 3, ''], ['Test Winger', 7, 'Midfielder', 6, 1, 4]]) {
      await button('Add player').first().click();
      const d = dlg(); await d.getByLabel('Player name').fill(name); await d.getByLabel('Jersey number').fill(String(num)); await d.getByLabel('Position').selectOption(pos);
      await d.getByLabel('Goals').fill(String(g)); await d.getByLabel('Wins').fill(String(w)); await d.getByLabel('Matches played').fill(String(pl));
      if (num === 9) { await d.locator('input[type=file]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: png }); await d.getByText('New photo ready').waitFor(); }
      await button('Add player', d).click(); await d.waitFor({ state: 'detached' });
    }
    await openHome();
    assert.deepEqual([await score('Players'), await score('Goals')], ['3', '10']);
    assert.match(await pub.locator('.leader-goals').innerText(), /Test Winger/);
    const src = await pub.locator('.card img').first().getAttribute('src');
    const r = await fetch(BASE + src); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg');
  });
  await step('duplicate jersey number is refused in the form', async () => {
    await button('Add player').first().click(); const d = dlg();
    await d.getByLabel('Player name').fill('Copy'); await d.getByLabel('Jersey number').fill('9'); await button('Add player', d).click();
    await d.getByText('already worn by Test Striker').waitFor(); await button('Cancel', d).click();
  });
  await step('+ buttons save, and the open public page reorders by itself', async () => {
    await pub.goto(BASE + '/#/rankings'); await pub.locator('.board').first().waitFor();
    assert.match(await pub.locator('.board .first').first().innerText(), /Test Winger/);
    for (let i = 0; i < 3; i++) await button('Add one: goals for Test Striker').click();
    await toast('Saved');
    await pub.locator('.board').first().locator('.first', { hasText: 'Test Striker' }).waitFor({ timeout: 20000 });
  });
  await step('a win also raises matches played', async () => {
    await button('Add one: wins for Test Keeper').click(); await toast('Saved');
    assert.equal(await adm.getByLabel('Played for Test Keeper', { exact: true }).inputValue(), '4');
  });
  await step('negative and invalid numbers are refused everywhere', async () => {
    const box = adm.getByLabel('Goals for Test Keeper', { exact: true });
    await button('Take away one: goals for Test Keeper').click(); assert.equal(await box.inputValue(), '0');
    await box.fill('-5'); await box.press('Tab'); await toast('whole number'); assert.equal(await box.inputValue(), '0');
    const { players: [p], seasons: [s] } = await api('GET', 'data');
    for (const bad of [{ goals: -1 }, { wins: -1 }, { played: -2 }, { goals: 1.5 }, { goals: '3' }, { wins: 9, played: 2 }]) assert.equal((await api('PUT', `players/${p.id}/stats`, { season_id: s.id, ...bad })).status, 400, JSON.stringify(bad));
    for (const number of [-1, 100, null]) assert.equal((await api('PUT', 'players/' + p.id, { name: 'x', number })).status, 400);
    assert.equal((await api('PUT', 'seasons/' + s.id, { name: 'x', earlier_won: -1, earlier_drawn: 0, earlier_lost: 0, extra_goals: 0 })).status, 400);
  });
  await step('edit name, number, position and photo', async () => {
    await button('Edit Test Winger').click(); const d = dlg();
    await d.getByLabel('Player name').fill('Renamed Winger'); await d.getByLabel('Jersey number').fill('11'); await button('Save changes', d).click(); await d.waitFor({ state: 'detached' });
    await adm.getByText('No. 11, Midfielder').waitFor();
    await button('Edit Test Striker').click(); await button('Remove photo', dlg()).click(); await button('Save changes', dlg()).click(); await dlg().waitFor({ state: 'detached' });
    const p = (await api('GET', 'data')).players.find(x => x.number === 9); assert.equal(p.photo, null);
  });
  await step('search players in admin and on the site', async () => {
    await adm.getByLabel('Search players').fill('renam'); assert.equal(await adm.locator('.prow').count(), 1); await adm.getByLabel('Search players').fill('');
    await pub.goto(BASE + '/#/squad'); await pub.reload(); await pub.getByLabel('Search players').fill('11'); assert.equal(await pub.locator('.card').count(), 1); await pub.getByLabel('Search players').fill('');
  });
  await step('record a match with scorers; every statistic follows', async () => {
    await button('Matches').click(); await button('Record a match').click(); const d = dlg();
    await d.getByLabel('Opponent', { exact: true }).fill('Test Rovers'); await d.getByLabel('A CREW goals').fill('3'); await d.getByLabel('Opponent goals').fill('1');
    await d.locator('.outcome', { hasText: 'Win' }).waitFor();
    await d.getByRole('checkbox', { name: /Test Striker/ }).check(); await d.getByLabel('Goals by Test Striker').fill('4'); await button('Save match', d).click(); await d.getByText('but our score is 3').waitFor();
    await d.getByLabel('Goals by Test Striker').fill('2'); await d.getByRole('checkbox', { name: /Test Keeper/ }).check(); await button('Save match', d).click(); await d.waitFor({ state: 'detached' });
    await openHome();
    assert.deepEqual([await score('Matches won'), await score('Matches played'), await score('Win rate'), await score('Goals')], ['1', '1', '100%', '15']);
    assert.match(await pub.locator('.leader-goals').innerText(), /Test Striker[\s\S]*9/);
    assert.match(await pub.locator('.match').innerText(), /3–1[\s\S]*Test Rovers[\s\S]*Test Striker \(2\)/);
  });
  await step('edit the match to a loss, then record a draw', async () => {
    await button('Edit match against Test Rovers').click(); let d = dlg(); await d.getByLabel('Opponent goals').fill('5'); await button('Save changes', d).click(); await d.waitFor({ state: 'detached' });
    await button('Record a match').click(); d = dlg(); await d.getByLabel('Opponent', { exact: true }).fill('Test United'); await d.getByLabel('A CREW goals').fill('0'); await d.getByLabel('Opponent goals').fill('0'); await button('Save match', d).click(); await d.waitFor({ state: 'detached' });
    await openHome(); assert.deepEqual([await score('Matches won'), await score('Matches played')], ['0', '2']);
    const x = await api('GET', 'data'), p = x.players.find(q => q.number === 9); assert.equal(x.stats.find(s => s.p === p.id).wins, 3);
  });
  await step('a total cannot drop below what recorded matches give', async () => {
    await button('Players').click(); const box = adm.getByLabel('Goals for Test Striker', { exact: true }); await box.fill('1'); await box.press('Tab'); await toast("can't go below 2"); assert.equal(await adm.getByLabel('Goals for Test Striker', { exact: true }).inputValue(), '9');
  });
  await step('delete a match and its statistics', async () => {
    await button('Matches').click(); await button('Delete match against Test Rovers').click(); await button('Delete match', dlg()).click(); await toast('Match deleted');
    const x = await api('GET', 'data'); assert.equal(x.matches.length, 1); assert.equal(x.stats.find(s => s.p === x.players.find(q => q.number === 9).id).goals, 7);
  });
  await step('team statistics and seasons', async () => {
    await button('Team & seasons').click(); await adm.getByLabel('Won', { exact: true }).fill('6'); await adm.getByLabel('Lost', { exact: true }).fill('3'); await button('Save season').click(); await toast('Season saved');
    await openHome(); assert.deepEqual([await score('Matches won'), await score('Matches played'), await score('Win rate')], ['6', '10', '60%']);
    await adm.getByLabel('New season name').fill('2027/28'); await button('Start season').click(); await toast('New season started');
    await openHome(); assert.deepEqual([await score('Matches won'), await score('Goals'), await score('Players')], ['0', '0', '3']);
    await pub.getByLabel('Season').selectOption('2026/27'); assert.equal(await score('Matches won'), '6');
    await pub.getByLabel('Season').selectOption('All seasons'); assert.equal(await score('Goals'), '13');
    await adm.getByLabel('Season you are editing').selectOption({ label: '2026/27' }); await adm.getByLabel('Make this the current season').check(); await button('Save season').click(); await toast('Season saved');
    await adm.getByLabel('Season you are editing').selectOption({ label: '2027/28' }); await button('Delete season').click(); await button('Delete season', dlg()).click(); await toast('Season deleted');
  });
  await step('edit website information', async () => {
    await button('Website').click(); await adm.getByLabel('Text', { exact: true }).fill('First paragraph.\n<b>Second</b>'); await adm.getByLabel('Home ground').fill('Test Ground'); await adm.getByLabel('Instagram link').fill('https://instagram.com/example');
    await adm.locator('input[type=file]').first().setInputFiles({ name: 'h.png', mimeType: 'image/png', buffer: png }); await adm.getByText('New photo ready').waitFor(); await button('Save website').click(); await toast('Website saved');
    await pub.goto(BASE + '/#/about'); await pub.reload(); await pub.getByText('<b>Second</b>').waitFor(); await pub.getByText('Test Ground').waitFor();
    const x = await api('GET', 'data'); assert.equal((await api('PUT', 'settings', { ...x.settings, hero_photo: undefined, logo_photo: undefined, instagram_url: 'javascript:alert(1)' })).status, 400);
    assert.equal((await api('PUT', 'settings', { ...x.settings, logo_photo: undefined, hero_photo: { type: 'image/png', data: 'PHNjcmlwdD4=' } })).status, 400);
  });
  await step('delete a player', async () => {
    await button('Players').click(); await button('Delete Test Striker').click(); await button('Delete player', dlg()).click(); await toast('Player deleted');
    await openHome(); assert.equal(await score('Players'), '2'); assert.match(await pub.locator('.leader-goals').innerText(), /Renamed Winger/);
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
    await adm.getByLabel('Password').fill('new-crew-pass-1'); await button('Sign in').click(); await adm.getByText('Renamed Winger').waitFor();
    await adm.reload(); await adm.getByText('Renamed Winger').waitFor();
  });
  await step('password guessing is blocked', async () => {
    let last; for (let i = 0; i < 17; i++) last = await api('POST', 'login', { username: 'captain', key: 'a'.repeat(64) }, pub); assert.equal(last.status, 429);
  });
  assert.deepEqual(errors, [], 'no browser errors');
  console.log(`\nAll ${n} checks passed.`);
} catch (e) { console.error(e, '\n--- server ---\n' + log.slice(-2500)); process.exitCode = 1; }
finally { await browser.close(); process.kill(-server.pid); rmSync(state, { recursive: true, force: true }); }
