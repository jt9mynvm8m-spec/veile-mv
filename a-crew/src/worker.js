// A CREW server: JSON API, admin login and player photos. The pages in public/ are served by Cloudflare.
const SESSION_DAYS = 14;
const COOKIE = '__Host-acrew';
const MAX_PHOTO = 1_000_000;                       // bytes; the admin panel shrinks photos before sending
const POSITIONS = ['', 'Goalkeeper', 'Defender', 'Midfielder', 'Forward'];
const VENUES = ['', 'Home', 'Away', 'Neutral'];

class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }
});

// ---------- Input checks ----------
const int = (v, label, min = 0, max = 9999) => {
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new Bad(`${label} must be a whole number.`);
  if (v < min) throw new Bad(min === 0 ? `${label} can't be negative.` : `${label} must be at least ${min}.`);
  if (v > max) throw new Bad(`${label} can't be more than ${max}.`);
  return v;
};
const text = (v, label, max, required = false) => {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw new Bad(`${label} is not valid.`);
  v = v.trim();
  if (required && !v) throw new Bad(`${label} is required.`);
  if (v.length > max) throw new Bad(`${label} is too long (${max} characters at most).`);
  return v;
};
const oneOf = (v, label, list) => { v = v ?? ''; if (!list.includes(v)) throw new Bad(`${label} is not valid.`); return v; };
const link = (v, label) => {
  v = text(v, label, 300);
  if (v && !/^https:\/\/[^\s"'<>]+$/.test(v)) throw new Bad(`${label} must start with https://`);
  return v;
};
const day = v => {
  const d = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T00:00:00Z') : null;
  if (!d || isNaN(d) || d.toISOString().slice(0, 10) !== v) throw new Bad('Please choose a valid match date.');
  return v;
};
const username = v => {
  v = text(v, 'Username', 30, true).toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(v)) throw new Bad('Usernames use 3 to 30 letters, numbers, dots or dashes.');
  return v;
};

// ---------- Security ----------
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const same = (a, b) => {                              // constant-time; both sides are equal-length hashes
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
// The browser stretches the password (PBKDF2, 600,000 rounds) and sends only the resulting 256-bit
// key, so the password itself never leaves the device. Here it is salted and hashed again.
const checkKey = v => { if (typeof v !== 'string' || !/^[0-9a-f]{64}$/.test(v)) throw new Bad('Please enter a password.'); return v; };
const newLogin = async key => { const salt = random(16); return { salt, hash: await sha(salt + checkKey(key)) }; };

const attempts = async (env, key, limit) => {
  const now = Date.now();
  const r = await env.DB.prepare(
    `INSERT INTO login_attempts (key, count, resets) VALUES (?1, 1, ?2)
     ON CONFLICT (key) DO UPDATE SET count = CASE WHEN resets < ?3 THEN 1 ELSE count + 1 END,
                                     resets = CASE WHEN resets < ?3 THEN ?2 ELSE resets END
     RETURNING count`).bind(key, now + 15 * 60e3, now).first();
  if (r.count > limit) throw new Bad('Too many attempts. Please wait 15 minutes and try again.', 429);
};
const startSession = async (env, adminId) => {
  const token = random(32);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(Date.now()),
    env.DB.prepare('DELETE FROM login_attempts WHERE resets < ?').bind(Date.now()),
    env.DB.prepare('INSERT INTO sessions (token_hash, admin_id, expires) VALUES (?,?,?)').bind(await sha(token), adminId, Date.now() + SESSION_DAYS * 864e5)
  ]);
  return { 'set-cookie': `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}` };
};
const sessionHash = async req => {
  const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)__Host-acrew=([0-9a-f]{64})(?:;|$)/);
  return m ? sha(m[1]) : null;
};
const currentAdmin = async (req, env) => {
  const h = await sessionHash(req);
  return h && env.DB.prepare('SELECT a.id, a.username, a.salt, a.hash FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = ? AND s.expires > ?')
    .bind(h, Date.now()).first();
};

// ---------- Data ----------
const save = async (env, statements) => {             // everything succeeds together, or nothing changes
  const res = await env.DB.batch([...statements, env.DB.prepare('UPDATE meta SET version = version + 1')]);
  return res;
};
const FROM_MATCHES = `SELECT mp.player_id p, m.season_id s, SUM(mp.goals) mg, SUM(m.result = 'W') mw, COUNT(*) mp
  FROM match_players mp JOIN matches m ON m.id = mp.match_id`;

const allData = async env => {
  const q = s => env.DB.prepare(s);
  const [meta, settings, seasons, players, typed, earned, matches, lineups] = (await env.DB.batch([
    q('SELECT version FROM meta'), q('SELECT * FROM settings'), q('SELECT * FROM seasons ORDER BY is_current DESC, name DESC'),
    q('SELECT * FROM players ORDER BY number'), q('SELECT * FROM player_stats'),
    q(`${FROM_MATCHES} GROUP BY 1, 2`), q('SELECT * FROM matches ORDER BY date DESC, id DESC'),
    q('SELECT match_id, player_id, goals FROM match_players')
  ])).map(r => r.results);
  const stats = new Map();
  const at = (p, s) => { const k = p + ':' + s; if (!stats.has(k)) stats.set(k, { p, s, goals: 0, wins: 0, played: 0, mg: 0, mw: 0, mp: 0 }); return stats.get(k); };
  for (const r of typed) { const x = at(r.player_id, r.season_id); x.goals += r.goals; x.wins += r.wins; x.played += r.played; }
  for (const r of earned) { const x = at(r.p, r.s); x.goals += x.mg = r.mg; x.wins += x.mw = r.mw; x.played += x.mp = r.mp; }
  const byId = new Map(matches.map(m => [m.id, { ...m, lineup: [] }]));
  for (const l of lineups) byId.get(l.match_id)?.lineup.push({ p: l.player_id, goals: l.goals });
  delete settings[0].id;
  return { version: meta[0].version, settings: settings[0], seasons, players, stats: [...stats.values()], matches: [...byId.values()] };
};

// photo: undefined = keep, null = remove, {type, data} = replace. Returns the new id and the SQL around it.
const photoChange = (env, photo, oldId) => {
  if (photo === undefined) return { id: oldId ?? null, before: [], after: [] };
  const after = oldId ? [env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(oldId)] : [];
  if (photo === null) return { id: null, before: [], after };
  const { type, data } = photo;
  if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length % 4) throw new Bad('That photo could not be read.');
  if (data.length * 0.75 > MAX_PHOTO) throw new Bad('That photo is too large.');
  const head = atob(data.slice(0, 16));
  const real = head.startsWith('\xff\xd8\xff') ? 'image/jpeg' : head.startsWith('\x89PNG') ? 'image/png' : head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP' ? 'image/webp' : null;
  if (!real || real !== type) throw new Bad('Photos must be JPG, PNG or WebP.');
  const id = random(12);
  return { id, before: [env.DB.prepare('INSERT INTO photos (id, type, data) VALUES (?,?,?)').bind(id, type, data)], after };
};

const statsStatement = async (env, playerId, seasonId, b) => {
  const [t, e, season] = (await env.DB.batch([
    env.DB.prepare('SELECT * FROM player_stats WHERE player_id = ? AND season_id = ?').bind(playerId, seasonId),
    env.DB.prepare(`${FROM_MATCHES} WHERE mp.player_id = ? AND m.season_id = ? GROUP BY 1, 2`).bind(playerId, seasonId),
    env.DB.prepare('SELECT id FROM seasons WHERE id = ?').bind(seasonId)
  ])).map(r => r.results[0]);
  if (!season) throw new Bad('That season no longer exists.', 404);
  const typed = t || { goals: 0, wins: 0, played: 0 }, m = e || { mg: 0, mw: 0, mp: 0 };
  const part = (v, label, fromMatches, old) => {
    if (v === undefined || v === null) return old;
    int(v, label);
    if (v < fromMatches) throw new Bad(`${label} can't go below ${fromMatches}: that many come from recorded matches. Edit the match instead.`);
    return v - fromMatches;
  };
  const goals = part(b.goals, 'Goals', m.mg, typed.goals);
  const wins = part(b.wins, 'Wins', m.mw, typed.wins);
  let played = part(b.played, 'Matches played', m.mp, typed.played);
  if (played < wins) {
    if (b.played !== undefined && b.played !== null) throw new Bad(`Matches played must be at least ${wins + m.mp}, because every win is also a match played.`);
    played = wins;
  }
  return env.DB.prepare(`INSERT INTO player_stats (player_id, season_id, goals, wins, played) VALUES (?1,?2,?3,?4,?5)
    ON CONFLICT (player_id, season_id) DO UPDATE SET goals = ?3, wins = ?4, played = ?5`).bind(playerId, seasonId, goals, wins, played);
};

const playerFields = b => ({
  name: text(b.name, 'Player name', 40, true), number: int(b.number, 'Jersey number', 0, 99), position: oneOf(b.position, 'Position', POSITIONS)
});
const find = async (env, table, id, label) => {
  const row = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first();
  if (!row) throw new Bad(`${label} no longer exists.`, 404);
  return row;
};
const numberFree = async (env, number, exceptId = 0) => {
  const r = await env.DB.prepare('SELECT name FROM players WHERE number = ? AND id <> ?').bind(number, exceptId).first();
  if (r) throw new Bad(`Number ${number} is already worn by ${r.name}.`, 409);
};

const matchFields = async (env, b) => {
  const f = {
    season_id: int(b.season_id, 'Season', 1, 1e9), date: day(b.date), opponent: text(b.opponent, 'Opponent', 40, true),
    venue: oneOf(b.venue, 'Venue', VENUES), competition: text(b.competition, 'Competition', 40),
    our_score: int(b.our_score, 'Our score', 0, 99), their_score: int(b.their_score, 'Opponent score', 0, 99)
  };
  await find(env, 'seasons', f.season_id, 'That season');
  const lineup = Array.isArray(b.lineup) ? b.lineup : [];
  const known = new Set((await env.DB.prepare('SELECT id FROM players').all()).results.map(r => r.id));
  const seen = new Set();
  let scored = 0;
  for (const l of lineup) {
    if (!known.has(l?.p)) throw new Bad('One of those players was removed. Reload the page and try again.');
    if (seen.has(l.p)) throw new Bad('A player can only be listed once.');
    seen.add(l.p);
    scored += int(l.goals, 'Goals', 0, 99);
  }
  if (scored > f.our_score) throw new Bad(`The scorers add up to ${scored} goals, but our score is ${f.our_score}.`);
  return { f, lineup: lineup.map(l => ({ p: l.p, goals: l.goals })) };
};

// ---------- Routes for signed-in admins ----------
const adminRoutes = {
  'POST players': async ({ env, b }) => {
    const f = playerFields(b);
    await numberFree(env, f.number);
    const ph = photoChange(env, b.photo);
    const res = await save(env, [...ph.before, env.DB.prepare('INSERT INTO players (name, number, position, photo) VALUES (?,?,?,?) RETURNING id').bind(f.name, f.number, f.position, ph.id)]);
    const id = res[ph.before.length].results[0].id;
    if (b.stats) {
      try { await save(env, [await statsStatement(env, id, b.stats.season_id, b.stats)]); }
      catch (e) {                                      // don't leave a half-saved player behind
        await save(env, [env.DB.prepare('DELETE FROM players WHERE id = ?').bind(id), env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(ph.id)]);
        throw e;
      }
    }
    return { id };
  },
  'PUT players/:id': async ({ env, b, id }) => {
    const old = await find(env, 'players', id, 'That player'), f = playerFields(b);
    await numberFree(env, f.number, id);
    const ph = photoChange(env, b.photo, old.photo);
    const stats = b.stats ? [await statsStatement(env, id, b.stats.season_id, b.stats)] : [];
    await save(env, [...ph.before, env.DB.prepare('UPDATE players SET name=?, number=?, position=?, photo=? WHERE id=?').bind(f.name, f.number, f.position, ph.id, id), ...stats, ...ph.after]);
  },
  'PUT players/:id/stats': async ({ env, b, id }) => {
    await find(env, 'players', id, 'That player');
    await save(env, [await statsStatement(env, id, b.season_id ?? 0, b)]);
  },
  'DELETE players/:id': async ({ env, id }) => {
    const old = await find(env, 'players', id, 'That player');
    await save(env, [env.DB.prepare('DELETE FROM players WHERE id = ?').bind(id), env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(old.photo)]);
  },

  'POST matches': async ({ env, b }) => {
    const { f, lineup } = await matchFields(env, b);
    await save(env, [
      env.DB.prepare('INSERT INTO matches (season_id, date, opponent, venue, competition, our_score, their_score) VALUES (?,?,?,?,?,?,?)').bind(...Object.values(f)),
      // The batch is one transaction, so the newest match id is the row above.
      ...lineup.map(l => env.DB.prepare('INSERT INTO match_players (match_id, player_id, goals) VALUES ((SELECT MAX(id) FROM matches),?,?)').bind(l.p, l.goals))
    ]);
  },
  'PUT matches/:id': async ({ env, b, id }) => {
    await find(env, 'matches', id, 'That match');
    const { f, lineup } = await matchFields(env, b);
    await save(env, [
      env.DB.prepare('UPDATE matches SET season_id=?, date=?, opponent=?, venue=?, competition=?, our_score=?, their_score=? WHERE id=?').bind(...Object.values(f), id),
      env.DB.prepare('DELETE FROM match_players WHERE match_id = ?').bind(id),
      ...lineup.map(l => env.DB.prepare('INSERT INTO match_players (match_id, player_id, goals) VALUES (?,?,?)').bind(id, l.p, l.goals))
    ]);
  },
  'DELETE matches/:id': async ({ env, id }) => {
    await find(env, 'matches', id, 'That match');
    await save(env, [env.DB.prepare('DELETE FROM matches WHERE id = ?').bind(id)]);
  },

  'POST seasons': async ({ env, b }) => {
    const name = text(b.name, 'Season name', 30, true);
    await seasonNameFree(env, name);
    await save(env, [env.DB.prepare('UPDATE seasons SET is_current = 0'), env.DB.prepare('INSERT INTO seasons (name, is_current) VALUES (?, 1)').bind(name)]);
  },
  'PUT seasons/:id': async ({ env, b, id }) => {
    await find(env, 'seasons', id, 'That season');
    const name = text(b.name, 'Season name', 30, true);
    await seasonNameFree(env, name, id);
    const n = [int(b.earlier_won, 'Wins'), int(b.earlier_drawn, 'Draws'), int(b.earlier_lost, 'Losses'), int(b.extra_goals, 'Extra goals')];
    await save(env, [
      env.DB.prepare('UPDATE seasons SET name=?, earlier_won=?, earlier_drawn=?, earlier_lost=?, extra_goals=? WHERE id=?').bind(name, ...n, id),
      ...(b.is_current ? [env.DB.prepare('UPDATE seasons SET is_current = (id = ?)').bind(id)] : [])
    ]);
  },
  'DELETE seasons/:id': async ({ env, id }) => {
    const s = await find(env, 'seasons', id, 'That season');
    if (s.is_current) throw new Bad('This is the current season. Make another season current first.');
    await save(env, [env.DB.prepare('DELETE FROM seasons WHERE id = ?').bind(id)]);
  },

  'PUT settings': async ({ env, b }) => {
    const old = await env.DB.prepare('SELECT hero_photo, logo_photo FROM settings').first();
    const f = {
      team_name: text(b.team_name, 'Team name', 24, true), tagline: text(b.tagline, 'Tagline', 100),
      about_title: text(b.about_title, 'About heading', 60), about_text: text(b.about_text, 'About text', 4000),
      founded: text(b.founded, 'Founded', 30), home_ground: text(b.home_ground, 'Home ground', 60),
      coach: text(b.coach, 'Coach', 60), captain: text(b.captain, 'Captain', 60), email: text(b.email, 'Email', 120),
      instagram_url: link(b.instagram_url, 'Instagram link'), facebook_url: link(b.facebook_url, 'Facebook link'), tiktok_url: link(b.tiktok_url, 'TikTok link')
    };
    if (f.email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(f.email)) throw new Bad('That email address is not valid.');
    const hero = photoChange(env, b.hero_photo, old.hero_photo), logo = photoChange(env, b.logo_photo, old.logo_photo);
    const cols = { ...f, hero_photo: hero.id, logo_photo: logo.id };
    await save(env, [...hero.before, ...logo.before,
      env.DB.prepare(`UPDATE settings SET ${Object.keys(cols).map(k => k + '=?').join(', ')}`).bind(...Object.values(cols)), ...hero.after, ...logo.after]);
  },

  'GET admins': async ({ env }) => (await env.DB.prepare('SELECT id, username FROM admins ORDER BY id').all()).results,
  'POST admins': async ({ env, b, me }) => {
    await confirmPassword(env, me, b.current_key);
    const u = username(b.username), l = await newLogin(b.key);
    if (await env.DB.prepare('SELECT 1 FROM admins WHERE username = ?').bind(u).first()) throw new Bad('That username is already taken.', 409);
    await env.DB.prepare('INSERT INTO admins (username, salt, hash) VALUES (?,?,?)').bind(u, l.salt, l.hash).run();
  },
  'DELETE admins/:id': async ({ env, id, me }) => {
    if (id === me.id) throw new Bad("You can't remove your own login.");
    await env.DB.prepare('DELETE FROM admins WHERE id = ?').bind(id).run();       // also ends their sessions
  },
  'PUT password': async ({ req, env, b, me }) => {
    await confirmPassword(env, me, b.current_key);
    const l = await newLogin(b.key);
    await env.DB.batch([
      env.DB.prepare('UPDATE admins SET salt=?, hash=? WHERE id=?').bind(l.salt, l.hash, me.id),
      env.DB.prepare('DELETE FROM sessions WHERE admin_id = ? AND token_hash <> ?').bind(me.id, await sessionHash(req))
    ]);
  }
};
const seasonNameFree = async (env, name, exceptId = 0) => {
  if (await env.DB.prepare('SELECT 1 FROM seasons WHERE name = ? AND id <> ?').bind(name, exceptId).first()) throw new Bad(`There is already a season called ${name}.`, 409);
};
const confirmPassword = async (env, me, key) => {
  await attempts(env, 'confirm:' + me.id, 20);
  if (!same(await sha(me.salt + checkKey(key)), me.hash)) throw new Bad('Your current password is not right.', 403);
};

// ---------- Public routes ----------
const publicRoutes = {
  'GET version': async ({ env }) => env.DB.prepare('SELECT version FROM meta').first(),
  'GET data': async ({ env }) => allData(env),
  'GET me': async ({ req, env }) => { const a = await currentAdmin(req, env); return { username: a?.username ?? null }; },
  'POST login': async ({ env, b, ip }) => {
    await attempts(env, 'login:' + ip, 15);
    const u = username(b.username), key = checkKey(b.key);
    await attempts(env, 'user:' + u, 100);
    const a = await env.DB.prepare('SELECT * FROM admins WHERE username = ?').bind(u).first();
    const ok = same(await sha((a?.salt ?? '') + key), a?.hash ?? '0'.repeat(64));
    if (!a || !ok) throw new Bad('Wrong username or password.', 401);
    await env.DB.prepare('DELETE FROM login_attempts WHERE key IN (?, ?)').bind('login:' + ip, 'user:' + u).run();
    return json({ username: u }, 200, await startSession(env, a.id));
  },
  // First login, or a forgotten password: needs the private recovery code kept by the team owner.
  'POST recover': async ({ env, b, ip }) => {
    await attempts(env, 'recover:' + ip, 10);
    if (!env.RECOVERY_CODE || typeof b.code !== 'string' || !same(await sha(b.code.replace(/[\s-]/g, '').toUpperCase()), await sha(env.RECOVERY_CODE.replace(/-/g, '').toUpperCase())))
      throw new Bad('That recovery code is not right.', 403);
    const u = username(b.username), l = await newLogin(b.key);
    const a = await env.DB.prepare('INSERT INTO admins (username, salt, hash) VALUES (?1,?2,?3) ON CONFLICT (username) DO UPDATE SET salt=?2, hash=?3 RETURNING id').bind(u, l.salt, l.hash).first();
    await env.DB.prepare('DELETE FROM sessions WHERE admin_id = ?').bind(a.id).run();
    return json({ username: u }, 200, await startSession(env, a.id));
  },
  'POST logout': async ({ req, env }) => {
    const h = await sessionHash(req);
    if (h) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(h).run();
    return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
  }
};

const servePhoto = async (env, id) => {
  const p = /^[0-9a-f]{24}$/.test(id) && await env.DB.prepare('SELECT type, data FROM photos WHERE id = ?').bind(id).first();
  if (!p) return new Response('Not found', { status: 404 });
  return new Response(Uint8Array.from(atob(p.data), c => c.charCodeAt(0)), {
    headers: { 'content-type': p.type, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" }
  });
};

const api = async (req, env, url) => {
  const parts = url.pathname.slice(5).split('/');
  const id = /^\d{1,9}$/.test(parts[1] || '') ? +parts[1] : null;
  if (id !== null) parts[1] = ':id';
  const name = `${req.method} ${parts.join('/')}`;
  const open = Object.hasOwn(publicRoutes, name) && publicRoutes[name], closed = Object.hasOwn(adminRoutes, name) && adminRoutes[name];
  if (!open && !closed) throw new Bad('Not found.', 404);
  let b = {};
  if (req.method !== 'GET') {
    // Changes are only accepted from this website's own pages.
    if (req.headers.get('origin') !== url.origin) throw new Bad('Request refused.', 403);
  }
  const me = closed && await currentAdmin(req, env);
  if (closed && !me) throw new Bad('Please sign in again.', 401);
  if (req.method === 'POST' || req.method === 'PUT') {
    if (+(req.headers.get('content-length') || 0) > 4e6) throw new Bad('That is too large to save.', 413);
    b = await req.json().catch(() => null);
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Bad('Request not understood.');
  }
  const out = await (open || closed)({ req, env, b, id, me, ip: req.headers.get('cf-connecting-ip') || 'local' });
  return out instanceof Response ? out : json(out ?? { ok: true });
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, env, url);
      if (url.pathname.startsWith('/photo/') && req.method === 'GET') return await servePhoto(env, url.pathname.slice(7));
      return env.ASSETS.fetch(req);
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, e.status);
      if (/UNIQUE constraint failed: players.number/.test(e.message)) return json({ error: 'That jersey number is already taken.' }, 409);
      console.error(e);
      return json({ error: 'Something went wrong on the server. Nothing was changed. Please try again.' }, 500);
    }
  }
};
