-- Walking with a new Circle ends after its 3rd gathering, or at
-- walk_with_until, whichever comes first (src/lib/server/discipling.ts), and
-- its Pair and coach are emailed along the way:
--
-- walk_with_extended_at: when its coach or HQ last chose to walk with it
--   longer. From then the gatherings no longer end it; only the date does.
-- walk_with_reminded_for / walk_with_released_for: the walk_with_until the
--   coach was reminded about, and that the release was told for, so each is
--   sent once (and again if it's extended).
-- coach_signs_told: the warning signs its coach was last told about,
--   comma-separated, so they hear of each one once while it lasts.
ALTER TABLE circles ADD COLUMN walk_with_extended_at TEXT;
ALTER TABLE circles ADD COLUMN walk_with_reminded_for TEXT;
ALTER TABLE circles ADD COLUMN walk_with_released_for TEXT;
ALTER TABLE circles ADD COLUMN coach_signs_told TEXT;

-- Circles whose time is already over were released without an email; don't
-- send one now.
UPDATE circles
   SET walk_with_released_for = walk_with_until,
       walk_with_reminded_for = walk_with_until
 WHERE walk_with_until IS NOT NULL
   AND walk_with_until <= strftime('%Y-%m-%dT%H:%M:%SZ', 'now');
