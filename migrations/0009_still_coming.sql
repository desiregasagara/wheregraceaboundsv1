-- When each place was sent the "Still coming?" email: a week before, to
-- people who booked more than three weeks ahead (src/lib/server/still-coming.ts).
-- Recorded so nobody gets it twice.
ALTER TABLE rsvps ADD COLUMN still_coming_sent_at TEXT;
