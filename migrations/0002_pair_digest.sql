-- When the Pair's email two days before each gathering ("who's coming") went
-- out, so it's sent once (src/lib/server/pair-digest.ts).
ALTER TABLE gatherings ADD COLUMN pair_digest_sent_at TEXT;
