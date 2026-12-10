-- HQ passes people waiting in a city to a Pair who can invite them (6.6):
-- which Circle they were passed to, and when, so nobody is passed twice and
-- HQ can see who's been followed up.
ALTER TABLE interest ADD COLUMN passed_to_circle_id TEXT REFERENCES circles(id);
ALTER TABLE interest ADD COLUMN passed_at TEXT;
