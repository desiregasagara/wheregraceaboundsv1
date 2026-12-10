-- Discipling: the Pair who commission a Circle walk with it, seeing it and
-- looking after who leads it, until walk_with_until (src/lib/server/
-- discipling.ts). Set when the new Pair first sign in; while the Circle is
-- pending it's walked with anyway. Circles HQ started with no parent have none.
ALTER TABLE circles ADD COLUMN walk_with_until TEXT;

-- Commissioned Circles already meeting: six months from when they were started.
UPDATE circles
   SET walk_with_until = strftime('%Y-%m-%dT%H:%M:%SZ', created_at, '+6 months')
 WHERE parent_circle_id IS NOT NULL AND status != 'pending';
