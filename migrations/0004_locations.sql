-- Locations shift from one gathering to the next, so each Circle keeps a list
-- of the places it meets, and each gathering points to one. Chairs belong to
-- the place (a living room seats fewer than a hall), and can still be changed
-- for one date.

CREATE TABLE locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  circle_id TEXT NOT NULL REFERENCES circles(id),
  -- What the Pair calls it, e.g. "Stephen & Alinafe's". Never shown to guests.
  label TEXT NOT NULL,
  -- Private: emailed only to seated guests, two days before. NULL once the
  -- Pair removes it or the Circle rests.
  address TEXT,
  arrival_notes TEXT,
  capacity INTEGER NOT NULL DEFAULT 14 CHECK (capacity > 0),
  -- New dates opened by the rhythm use the default location.
  is_default INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX locations_by_circle ON locations (circle_id, archived_at);

-- Where a gathering meets; NULL means the Circle's default location.
ALTER TABLE gatherings ADD COLUMN location_id INTEGER REFERENCES locations(id);

-- A Circle's "usual location" becomes its default location.
INSERT INTO locations (circle_id, label, address, arrival_notes, capacity, is_default)
SELECT id, 'Usual location', home_address, arrival_notes, capacity, 1
  FROM circles WHERE home_address IS NOT NULL;

-- Replaced by locations. host_name has been unused since the Circle's Pair
-- became the hosts of the evening.
ALTER TABLE circles DROP COLUMN home_address;
ALTER TABLE circles DROP COLUMN arrival_notes;
ALTER TABLE circles DROP COLUMN host_name;
ALTER TABLE gatherings DROP COLUMN address;
ALTER TABLE gatherings DROP COLUMN arrival_notes;
ALTER TABLE gatherings DROP COLUMN host_name;
-- Gatherings no longer hold an address, so there's nothing to purge from them.
ALTER TABLE gatherings DROP COLUMN address_purged_at;
