-- Whether each email arrived, from Resend's webhook (src/pages/api/resend-
-- webhook.ts): delivered, delayed, bounced or complained (marked as spam),
-- when, and any detail Resend gives (e.g. why it bounced).
ALTER TABLE email_log ADD COLUMN status TEXT;
ALTER TABLE email_log ADD COLUMN status_at TEXT;
ALTER TABLE email_log ADD COLUMN status_detail TEXT;
CREATE INDEX email_log_by_provider ON email_log (provider_id);
