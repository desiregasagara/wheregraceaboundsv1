-- Hosts: the person whose home a location is, who never signs in. Each gets
-- three short emails about a date there (src/lib/server/host-emails.ts): when
-- it's set, two days before, and the morning after. The gathering records
-- when each went, and what they tapped.
ALTER TABLE locations ADD COLUMN host_name TEXT;
ALTER TABLE locations ADD COLUMN host_email TEXT;

ALTER TABLE gatherings ADD COLUMN host_note_sent_at TEXT;
ALTER TABLE gatherings ADD COLUMN host_ok_at TEXT;
ALTER TABLE gatherings ADD COLUMN host_brief_sent_at TEXT;
ALTER TABLE gatherings ADD COLUMN host_thanks_sent_at TEXT;
-- "again" (happy to host again) or "rest" (ready for a rest), the morning after.
ALTER TABLE gatherings ADD COLUMN host_answer TEXT
  CHECK (host_answer IS NULL OR host_answer IN ('again', 'rest'));
ALTER TABLE gatherings ADD COLUMN host_answer_at TEXT;
