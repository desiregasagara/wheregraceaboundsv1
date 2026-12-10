-- A place the Pair gave someone without emailing them ("Seat a guest" with
-- "Email them their seat and the location" unticked), e.g. a friend they've
-- told themselves, or the night before. The site sends them nothing about
-- it: no seat, address, "Still coming?", moved or skipped emails. The Pair's
-- own "Message guests" still reaches them (src/lib/server/places.ts).
ALTER TABLE rsvps ADD COLUMN quiet INTEGER NOT NULL DEFAULT 0;
