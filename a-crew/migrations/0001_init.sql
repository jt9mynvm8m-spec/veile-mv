-- A CREW database (Cloudflare D1). The CHECK rules mean the database itself refuses negative numbers.

-- Goes up by one on every change, so open pages know when to refresh.
CREATE TABLE meta (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL DEFAULT 1);
INSERT INTO meta (id) VALUES (1);

CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('image/jpeg','image/png','image/webp')),
  data TEXT NOT NULL                       -- base64
);

CREATE TABLE players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(name) BETWEEN 1 AND 40),
  goals INTEGER NOT NULL DEFAULT 0 CHECK (goals >= 0),
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  photo TEXT REFERENCES photos(id) ON DELETE SET NULL
);

CREATE TABLE admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  hash TEXT NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_admin ON sessions (admin_id);
CREATE TABLE login_attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, resets INTEGER NOT NULL);
