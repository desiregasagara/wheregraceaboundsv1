-- The RSVP database (Cloudflare D1, which is SQLite).
--
-- Times are UTC text in one fixed shape, 'YYYY-MM-DDTHH:MM:SSZ', so they sort
-- and compare correctly as plain text. Emails are stored trimmed and lowercased.
-- Apply with `bun run db:migrate:local` (or :remote). Never edit a migration that
-- has been applied; add a new numbered file instead.

-- A Circle: a Bonded Pair and the living room gatherings they lead. Circles form
-- a family tree: each one records the Circle whose Pair commissioned it.
CREATE TABLE circles (
  id TEXT PRIMARY KEY,                    -- random, never changes
  slug TEXT NOT NULL UNIQUE,              -- the share link: /c/<slug>
  name TEXT NOT NULL,                     -- e.g. 'Romsey Living Room'
  city TEXT NOT NULL,                     -- as shown, e.g. 'Cambridge'
  city_key TEXT NOT NULL,                 -- for matching, e.g. 'cambridge'
  timezone TEXT NOT NULL DEFAULT 'Europe/London',
  pair_names TEXT NOT NULL,               -- e.g. 'Sam & Hannah'
  pair_phone TEXT,                        -- shared with guests with the address
  parent_circle_id TEXT REFERENCES circles(id), -- the Circle that commissioned it
  -- The Circle's rhythm: the hourly job opens each next date from it, e.g.
  -- 'second' 'Friday' '19:00' (local time). NULL week = dates opened by hand.
  rhythm_week TEXT CHECK (rhythm_week IN ('first', 'second', 'third', 'fourth', 'last')),
  rhythm_weekday TEXT CHECK (rhythm_weekday IN
    ('Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')),
  rhythm_time TEXT CHECK (rhythm_time GLOB '[0-2][0-9]:[0-5][0-9]'),
  -- The usual home, kept with the Pair's consent so they needn't retype it each
  -- month; removed when the Circle rests. A gathering elsewhere overrides it.
  host_name TEXT,
  home_address TEXT,
  arrival_notes TEXT,
  capacity INTEGER NOT NULL DEFAULT 14 CHECK (capacity > 0),
  -- If 1, newcomers from the website get the address only once the Pair says yes.
  approve_first_timers INTEGER NOT NULL DEFAULT 0,
  -- pending: commissioned, waiting for its Pair to sign in for the first time
  -- active:  gathering; resting: between seasons; paused: paused by HQ
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'resting', 'paused')),
  created_by TEXT NOT NULL,               -- email of the commissioning Pair or HQ
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX circles_by_city ON circles (city_key, status);
CREATE INDEX circles_by_parent ON circles (parent_circle_id);

-- Everyone who has come, or asked to come. One row per person, kept across
-- gatherings and Circles, so "regular" and "first time" can be worked out.
-- Email is optional only for people added from past sign-in sheets.
CREATE TABLE people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT,
  city TEXT,
  city_key TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Who leads each Circle: its Pair, and apprentices being trained to lead one.
-- Signing in (an emailed link) proves someone owns an email; this table
-- decides which Circles they can manage.
CREATE TABLE circle_members (
  circle_id TEXT NOT NULL REFERENCES circles(id),
  email TEXT NOT NULL,
  name TEXT,
  role TEXT NOT NULL DEFAULT 'pair' CHECK (role IN ('pair', 'apprentice')),
  person_id INTEGER REFERENCES people(id), -- their own attendance, if they came first
  invited_by TEXT,                        -- email, or NULL for HQ seeding
  accepted_at TEXT,                       -- set the first time they sign in
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (circle_id, email)
);
CREATE INDEX circle_members_by_email ON circle_members (email);

-- One gathering date. Most are opened by the hourly job from the Circle's
-- rhythm; host and address are only set here when they differ from the Circle's.
CREATE TABLE gatherings (
  id TEXT PRIMARY KEY,                    -- e.g. 'romsey-2026-12-11'
  circle_id TEXT NOT NULL REFERENCES circles(id),
  starts_at TEXT NOT NULL,                -- UTC, e.g. '2026-12-11T19:00:00Z'
  host_name TEXT,
  address TEXT,                           -- private; removed after the gathering
  arrival_notes TEXT,
  capacity INTEGER NOT NULL DEFAULT 14 CHECK (capacity > 0),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'closed', 'completed', 'cancelled')),
  -- rhythm: opened by the hourly job; pair: opened by hand; backfill: imported
  origin TEXT NOT NULL DEFAULT 'pair' CHECK (origin IN ('rhythm', 'pair', 'backfill')),
  address_purged_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (circle_id, starts_at)
);
CREATE INDEX gatherings_by_status ON gatherings (status, starts_at);

-- A person's place at one gathering.
CREATE TABLE rsvps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gathering_id TEXT NOT NULL REFERENCES gatherings(id),
  person_id INTEGER NOT NULL REFERENCES people(id),
  -- How they joined: the homepage, the Circle's share link, a friend's "bring a
  -- friend" link, seated by the Pair, or imported from a past sign-in sheet.
  source TEXT NOT NULL CHECK (source IN
    ('public', 'share_link', 'friend_link', 'pair_added', 'backfill')),
  -- pending: waiting for the Pair's yes (approve_first_timers)
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'waitlist', 'pending', 'cancelled')),
  invited_by_person_id INTEGER REFERENCES people(id), -- who brought them
  over_capacity INTEGER NOT NULL DEFAULT 0, -- seated by the Pair past capacity
  -- Cancel links are signed (src/lib/server/links.ts); this goes up each time
  -- someone comes back after cancelling, so their old links stop working.
  link_version INTEGER NOT NULL DEFAULT 1,
  -- 1 came, 0 didn't. When a gathering is completed, confirmed guests the Pair
  -- hasn't marked are taken to have come; the Pair can untick no-shows.
  attended INTEGER CHECK (attended IN (0, 1)),
  address_sent_at TEXT,                   -- the 48-hour email went out
  promoted_at TEXT,                       -- moved from the waitlist
  cancelled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (gathering_id, person_id)
);
CREATE INDEX rsvps_by_gathering ON rsvps (gathering_id, status, created_at);
CREATE INDEX rsvps_by_person ON rsvps (person_id);

-- People who'd like a seat in a city with no gathering yet. Shows HQ and nearby
-- Pairs where the next Circle is needed.
CREATE TABLE interest (
  person_id INTEGER PRIMARY KEY REFERENCES people(id),
  city TEXT NOT NULL,
  city_key TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX interest_by_city ON interest (city_key);

-- Every email the site sends, for support questions ("did I get the address?").
CREATE TABLE email_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rsvp_id INTEGER REFERENCES rsvps(id),
  kind TEXT NOT NULL,                     -- e.g. 'confirmed', 'address', 'sign_in'
  to_email TEXT NOT NULL,
  provider_id TEXT,                       -- Resend's id for the message
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX email_log_by_rsvp ON email_log (rsvp_id);

-- Who changed what: commissioning, sign-ins, pauses, guests seated or approved,
-- imports. Pairs manage themselves; this keeps it accountable.
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_email TEXT NOT NULL,              -- or 'system' for the hourly jobs
  action TEXT NOT NULL,                   -- e.g. 'circle.commissioned'
  circle_id TEXT,
  subject TEXT,                           -- e.g. a gathering or RSVP id
  detail TEXT,                            -- JSON
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX audit_log_by_circle ON audit_log (circle_id, created_at);

-- Sign-in links emailed to Pairs and HQ. Only a fingerprint (SHA-256) of each
-- link's secret is kept; a link works once, for 15 minutes.
CREATE TABLE login_tokens (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX login_tokens_by_email ON login_tokens (email, created_at);

-- Who is signed in. The browser holds the secret in a cookie; only its
-- fingerprint is kept here. Deleting a row signs that browser out.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX sessions_by_email ON sessions (email);

-- When each scheduled job last finished, shown on /admin so a silent failure
-- is easy to spot.
CREATE TABLE job_runs (
  job TEXT PRIMARY KEY,
  last_success_at TEXT,
  last_error TEXT,
  last_error_at TEXT
);

-- How often each person has come to each Circle. A "regular" has come to at
-- least 3 of the Circle's last 6 gatherings; change the rule here, in one place.
CREATE VIEW attendance AS
WITH held AS (
  SELECT id, circle_id, starts_at,
         ROW_NUMBER() OVER (PARTITION BY circle_id ORDER BY starts_at DESC) AS recency
    FROM gatherings
   WHERE status = 'completed'
)
SELECT r.person_id,
       h.circle_id,
       COUNT(*) AS times_attended,
       MIN(h.starts_at) AS first_attended_at,
       MAX(h.starts_at) AS last_attended_at,
       SUM(h.recency <= 6) AS of_last_6,
       SUM(h.recency <= 6) >= 3 AS is_regular
  FROM rsvps r
  JOIN held h ON h.id = r.gathering_id
 WHERE r.attended = 1
 GROUP BY r.person_id, h.circle_id;

-- Each Circle's generation in the family tree: 1 for Circles HQ started, 2 for
-- those their Pairs commissioned, and so on.
CREATE VIEW circle_generations AS
WITH RECURSIVE tree (circle_id, root_circle_id, generation) AS (
  SELECT id, id, 1 FROM circles WHERE parent_circle_id IS NULL
  UNION ALL
  SELECT c.id, tree.root_circle_id, tree.generation + 1
    FROM circles c JOIN tree ON c.parent_circle_id = tree.circle_id
)
SELECT circle_id, root_circle_id, generation FROM tree;
