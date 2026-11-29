-- Additive: community admins and a private conversation between each member and the admin team.
ALTER TABLE community_users ADD COLUMN role TEXT NOT NULL DEFAULT 'member';

CREATE TABLE IF NOT EXISTS community_admin_messages (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(author_id, client_id)
);
CREATE INDEX IF NOT EXISTS idx_community_admin_messages_member ON community_admin_messages(member_id, created_at);

CREATE TABLE IF NOT EXISTS community_admin_reads (
  user_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  last_read_at TEXT NOT NULL,
  PRIMARY KEY(user_id, member_id)
);
