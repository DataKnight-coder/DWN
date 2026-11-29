-- Additive: member avatar choice and the time the welcome profile pop-up was completed.
ALTER TABLE community_users ADD COLUMN avatar TEXT NOT NULL DEFAULT '';
ALTER TABLE community_users ADD COLUMN onboarded_at TEXT;
