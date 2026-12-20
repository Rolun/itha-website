-- Plushie interest list.
-- Apply locally:  npx wrangler d1 execute velldenar-plushie --local  --file=schema.sql
-- Apply remotely: npx wrangler d1 execute velldenar-plushie --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS plushie_signups (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  email          TEXT    NOT NULL UNIQUE,   -- always stored trimmed + lowercased
  verified       INTEGER NOT NULL DEFAULT 0,-- 0 = consented but address unproven, 1 = clicked the link
  verified_at    TEXT,
  verify_token   TEXT,                      -- single-use, cleared on verify
  verify_sent_at TEXT,                      -- throttles verification resends
  unsub_sent_at  TEXT,                      -- throttles removal-link emails, separately
  unsub_token    TEXT    NOT NULL UNIQUE,   -- long-lived; must work from an old email
  consent_text   TEXT    NOT NULL,          -- exact wording shown at signup, for proof
  created_at     TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_plushie_verify_token ON plushie_signups (verify_token);
CREATE INDEX IF NOT EXISTS idx_plushie_unsub_token  ON plushie_signups (unsub_token);
