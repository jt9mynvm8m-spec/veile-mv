// A CREW server: JSON API, admin login and player photos. The pages in public/ are served by Cloudflare.
const SESSION_DAYS = 14;
const COOKIE = '__Host-acrew';
const MAX_PHOTO = 1_000_000;                       // bytes; the admin panel shrinks photos before sending

class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }
});

// ---------- Input checks ----------
const count = (v, label) => {
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new Bad(`${label} must be a whole number.`);
  if (v < 0) throw new Bad(`${label} can't be negative.`);
  if (v > 9999) throw new Bad(`${label} can't be more than 9999.`);
  return v;
};
const playerName = v => {
  v = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (!v) throw new Bad('Player name is required.');
  if (v.length > 40) throw new Bad('Player name is too long (40 characters at most).');
  return v;
};
const username = v => {
  v = typeof v === 'string' ? v.trim().toLowerCase() : '';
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
  await env.DB.batch([...statements, env.DB.prepare('UPDATE meta SET version = version + 1')]);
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

const findPlayer = async (env, id) => {
  const p = await env.DB.prepare('SELECT * FROM players WHERE id = ?').bind(id).first();
  if (!p) throw new Bad('That player no longer exists.', 404);
  return p;
};
const playerFields = async (env, b, id = 0) => {
  const f = [playerName(b.name), count(b.goals, 'Goals'), count(b.wins, 'Wins')];
  if (await env.DB.prepare('SELECT 1 FROM players WHERE name = ? AND id <> ?').bind(f[0], id).first()) throw new Bad(`There is already a player called ${f[0]}.`, 409);
  return f;
};

// ---------- Routes for signed-in admins ----------
const adminRoutes = {
  'POST players': async ({ env, b }) => {
    const f = await playerFields(env, b), ph = photoChange(env, b.photo);
    await save(env, [...ph.before, env.DB.prepare('INSERT INTO players (name, goals, wins, photo) VALUES (?,?,?,?)').bind(...f, ph.id)]);
  },
  'PUT players/:id': async ({ env, b, id }) => {
    const old = await findPlayer(env, id), f = await playerFields(env, b, id), ph = photoChange(env, b.photo, old.photo);
    await save(env, [...ph.before, env.DB.prepare('UPDATE players SET name=?, goals=?, wins=?, photo=? WHERE id=?').bind(...f, ph.id, id), ...ph.after]);
  },
  'PUT players/:id/stats': async ({ env, b, id }) => {     // the + and − buttons: goals, wins or both
    await findPlayer(env, id);
    const part = (v, label) => v === undefined ? null : count(v, label);
    await save(env, [env.DB.prepare('UPDATE players SET goals = COALESCE(?, goals), wins = COALESCE(?, wins) WHERE id = ?').bind(part(b.goals, 'Goals'), part(b.wins, 'Wins'), id)]);
  },
  'DELETE players/:id': async ({ env, id }) => {
    const old = await findPlayer(env, id);
    await save(env, [env.DB.prepare('DELETE FROM players WHERE id = ?').bind(id), env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(old.photo)]);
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
const confirmPassword = async (env, me, key) => {
  await attempts(env, 'confirm:' + me.id, 20);
  if (!same(await sha(me.salt + checkKey(key)), me.hash)) throw new Bad('Your current password is not right.', 403);
};

// ---------- Public routes ----------
const publicRoutes = {
  'GET version': async ({ env }) => env.DB.prepare('SELECT version FROM meta').first(),
  'GET data': async ({ env }) => {
    const [meta, players] = await env.DB.batch([env.DB.prepare('SELECT version FROM meta'), env.DB.prepare('SELECT * FROM players ORDER BY name')]);
    return { version: meta.results[0].version, players: players.results };
  },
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
      if (/UNIQUE constraint failed: players.name/.test(e.message)) return json({ error: 'There is already a player with that name.' }, 409);
      console.error(e);
      return json({ error: 'Something went wrong on the server. Nothing was changed. Please try again.' }, 500);
    }
  }
};
