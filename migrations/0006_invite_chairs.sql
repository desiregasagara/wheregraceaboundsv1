-- Chairs kept for people the Pair invites. Each Circle sets how many of each
-- date's chairs only personal invites can take (share links, friend links,
-- Seat a guest); people from the website can take the rest. 0 means every
-- chair is open to anyone, as before.
ALTER TABLE circles ADD COLUMN invite_chairs INTEGER NOT NULL DEFAULT 0
  CHECK (invite_chairs >= 0 AND invite_chairs <= 200);
