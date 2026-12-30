// Screenshots of every page at three sizes, and a check that nothing overflows: npm run shots -- <folder>
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const shots = process.argv[2] || 'shots';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = 8798, BASE = `http://localhost:${PORT}`, state = mkdtempSync(join(tmpdir(), 'acrew-'));
execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'a-crew', '--local', '--persist-to', state], { stdio: 'ignore' });
const server = spawn('npx', ['wrangler', 'dev', '--port', PORT, '--inspector-port', PORT + 100, '--persist-to', state, '--var', 'RECOVERY_CODE:TEST-CODE-1234'], { stdio: 'pipe', detached: true });
let log = ''; server.stdout.on('data', d => log += d); server.stderr.on('data', d => log += d);
const browser = await chromium.launch();

try {
  for (let i = 0; ; i++) { try { if ((await fetch(BASE + '/api/version')).ok) break; } catch {} if (i > 60) throw new Error('server did not start'); await new Promise(r => setTimeout(r, 500)); }
  const auth = await browser.newContext(), a = await auth.newPage();
  await a.goto(BASE + '/admin/');
  const api = (m, p, b) => a.evaluate(async ([m, p, b]) => { const r = await fetch('/api/' + p, { method: m, headers: { 'content-type': 'application/json' }, body: b && JSON.stringify(b) }); const j = await r.json(); if (!r.ok) throw new Error(p + ': ' + j.error); return j; }, [m, p, b]);
  await api('POST', 'recover', { code: 'TEST-CODE-1234', username: 'captain', key: 'a'.repeat(64) });
  for (const [name, goals, wins] of [['Test Alpha', 14, 5], ['Test Bravo', 0, 7], ['Test Charlie', 6, 4], ['Test Delta', 1, 6], ['Test Echo', 6, 3], ['Test Longsurnameperson', 2, 2], ['Foxtrot', 9, 7]]) await api('POST', 'players', { name, goals, wins });
  const cookies = await auth.cookies();
  await Promise.all([[1360, 850], [820, 1100], [390, 844]].map(async ([w, h]) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }); await ctx.addCookies(cookies);
    const pg = await ctx.newPage();
    const shot = async (name, full = true) => {
      await pg.evaluate(() => document.fonts.ready); await pg.screenshot({ path: `${shots}/${w}-${name}.png`, fullPage: full });
      const over = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(over <= 0, `${w} ${name} overflows by ${over}`);
    };
    await pg.goto(BASE + '/'); await pg.locator('.board').first().waitFor(); await shot('home');
    await pg.goto(BASE + '/admin/');
    for (const t of ['Players', 'Logins']) { await pg.getByRole('button', { name: t, exact: true }).click(); await pg.waitForTimeout(200); await shot('admin-' + t); }
    await pg.getByRole('button', { name: 'Players', exact: true }).click(); await pg.getByRole('button', { name: 'Edit Foxtrot' }).click(); await shot('admin-edit', false);
  }));
  console.log('Screenshots saved, no overflow.');
} catch (e) { console.error(e, '\n--- server ---\n' + log.slice(-2500)); process.exitCode = 1; }
finally { await browser.close(); process.kill(-server.pid); rmSync(state, { recursive: true, force: true }); }
