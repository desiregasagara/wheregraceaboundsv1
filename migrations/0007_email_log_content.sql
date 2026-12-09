-- The email log for HQ (/admin/emails): what each email said, as well as who
-- it went to and when. The content is kept only for a while (content_until):
-- 6 months for address emails, 30 days for the rest, never for sign-in links
-- (which would sign someone in). After that only who, what and when remain.
ALTER TABLE email_log ADD COLUMN subject TEXT;
ALTER TABLE email_log ADD COLUMN html TEXT;
ALTER TABLE email_log ADD COLUMN text TEXT;
ALTER TABLE email_log ADD COLUMN content_until TEXT;
CREATE INDEX email_log_by_time ON email_log (created_at);
CREATE INDEX email_log_by_content_until ON email_log (content_until);
