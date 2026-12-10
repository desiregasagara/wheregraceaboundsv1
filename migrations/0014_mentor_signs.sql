-- The Pair who commission a Circle are called its Mentor Pair (see
-- src/lib/server/discipling.ts); the column 0013 added follows suit.
ALTER TABLE circles RENAME COLUMN coach_signs_told TO mentor_signs_told;
