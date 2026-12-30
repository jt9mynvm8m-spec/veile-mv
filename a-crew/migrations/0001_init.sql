-- A CREW database (Cloudflare D1). The CHECK rules mean the database itself refuses negative numbers.

CREATE TABLE meta (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL DEFAULT 1);
INSERT INTO meta (id) VALUES (1);

CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('image/jpeg','image/png','image/webp')),
  data TEXT NOT NULL                       -- base64
);

CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  team_name TEXT NOT NULL DEFAULT 'A CREW' CHECK (length(team_name) BETWEEN 1 AND 24),
  tagline TEXT NOT NULL DEFAULT 'One team. One crew.',
  about_title TEXT NOT NULL DEFAULT 'About the team',
  about_text TEXT NOT NULL DEFAULT '',
  founded TEXT NOT NULL DEFAULT '',
  home_ground TEXT NOT NULL DEFAULT '',
  coach TEXT NOT NULL DEFAULT '',
  captain TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  instagram_url TEXT NOT NULL DEFAULT '',
  facebook_url TEXT NOT NULL DEFAULT '',
  tiktok_url TEXT NOT NULL DEFAULT '',
  hero_photo TEXT REFERENCES photos(id) ON DELETE SET NULL,
  logo_photo TEXT REFERENCES photos(id) ON DELETE SET NULL
);
INSERT INTO settings (id) VALUES (1);

-- earlier_*: matches played before results were recorded one by one on the website.
-- extra_goals: goals that belong to no player (own goals, unknown scorers).
CREATE TABLE seasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 30),
  is_current INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0,1)),
  earlier_won INTEGER NOT NULL DEFAULT 0 CHECK (earlier_won >= 0),
  earlier_drawn INTEGER NOT NULL DEFAULT 0 CHECK (earlier_drawn >= 0),
  earlier_lost INTEGER NOT NULL DEFAULT 0 CHECK (earlier_lost >= 0),
  extra_goals INTEGER NOT NULL DEFAULT 0 CHECK (extra_goals >= 0)
);
INSERT INTO seasons (name, is_current) VALUES ('2026/27', 1);

CREATE TABLE players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  number INTEGER NOT NULL UNIQUE CHECK (number BETWEEN 0 AND 99),
  position TEXT NOT NULL DEFAULT '' CHECK (position IN ('','Goalkeeper','Defender','Midfielder','Forward')),
  photo TEXT REFERENCES photos(id) ON DELETE SET NULL
);

-- Statistics typed in by an admin. What a player earned in recorded matches is added on top
-- (from match_players), so a match can be corrected or deleted and every total follows.
CREATE TABLE player_stats (
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  goals INTEGER NOT NULL DEFAULT 0 CHECK (goals >= 0),
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  played INTEGER NOT NULL DEFAULT 0 CHECK (played >= wins),
  PRIMARY KEY (player_id, season_id)
) WITHOUT ROWID;

CREATE TABLE matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  date TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  opponent TEXT NOT NULL CHECK (length(opponent) BETWEEN 1 AND 40),
  venue TEXT NOT NULL DEFAULT '' CHECK (venue IN ('','Home','Away','Neutral')),
  competition TEXT NOT NULL DEFAULT '' CHECK (length(competition) <= 40),
  our_score INTEGER NOT NULL CHECK (our_score >= 0),
  their_score INTEGER NOT NULL CHECK (their_score >= 0),
  result TEXT GENERATED ALWAYS AS (CASE WHEN our_score > their_score THEN 'W' WHEN our_score = their_score THEN 'D' ELSE 'L' END) VIRTUAL
);
CREATE INDEX matches_season ON matches (season_id, date);

CREATE TABLE match_players (
  match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  goals INTEGER NOT NULL DEFAULT 0 CHECK (goals >= 0),
  PRIMARY KEY (match_id, player_id)
) WITHOUT ROWID;
CREATE INDEX match_players_player ON match_players (player_id);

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
