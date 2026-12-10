-- When two records turn out to be one person (src/lib/server/people-merge.ts):
-- people_merged says which record now stands for one merged away, so links
-- already emailed with the old id (bring a friend, updates) still work.
-- people_distinct holds pairs a Pair has said are different people, so
-- they aren't asked again.
CREATE TABLE people_merged (
  from_id INTEGER PRIMARY KEY,
  into_id INTEGER NOT NULL REFERENCES people(id),
  merged_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE TABLE people_distinct (
  a INTEGER NOT NULL,
  b INTEGER NOT NULL,
  PRIMARY KEY (a, b)
);
