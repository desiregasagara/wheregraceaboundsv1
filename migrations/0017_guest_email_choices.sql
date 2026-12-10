-- Which emails a guest gets about their place, chosen by the Pair when they
-- seat someone themselves ("Seat a guest"); everyone else gets them all.
--   email_seat:    their seat, now (and a chair opening up for them)
--   email_updates: the location two days before, and anything that
--                  changes (moved, a change of place, skipped, "Still
--                  coming?")
--   email_thanks:  a thank-you the morning after, if they came
-- Replaces 0016's single "quiet" flag.
ALTER TABLE rsvps ADD COLUMN email_seat INTEGER NOT NULL DEFAULT 1;
ALTER TABLE rsvps ADD COLUMN email_updates INTEGER NOT NULL DEFAULT 1;
ALTER TABLE rsvps ADD COLUMN email_thanks INTEGER NOT NULL DEFAULT 1;
UPDATE rsvps SET email_seat = 0, email_updates = 0, email_thanks = 0 WHERE quiet = 1;
ALTER TABLE rsvps DROP COLUMN quiet;

-- When a guest was thanked for coming (src/lib/server/thanks-emails.ts).
ALTER TABLE rsvps ADD COLUMN thanks_sent_at TEXT;

-- A link to the evening's photos (e.g. a shared album), added by the Pair on
-- the gathering's page; the thank-you email links to it, if it's there.
ALTER TABLE gatherings ADD COLUMN photos_url TEXT;
