-- Removal-link emails used to share verify_sent_at as their throttle, so asking
-- for removal within 5 minutes of signing up was silently swallowed.
ALTER TABLE plushie_signups ADD COLUMN unsub_sent_at TEXT;
