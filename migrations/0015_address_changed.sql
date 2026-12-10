-- A guest who already had the address, whose gathering has since moved to
-- another place (or whose place's address was corrected): their next address
-- email says so ("A change of place"), rather than looking like the usual
-- one (src/lib/server/address-emails.ts). Cleared once it's sent.
ALTER TABLE rsvps ADD COLUMN address_changed INTEGER NOT NULL DEFAULT 0;
