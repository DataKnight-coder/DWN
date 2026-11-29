PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS community_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  interests_json TEXT NOT NULL DEFAULT '[]',
  verified_at TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS community_auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK(purpose IN ('verify','login')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_community_auth_user ON community_auth_tokens(user_id, expires_at);
CREATE TABLE IF NOT EXISTS community_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_community_sessions_user ON community_sessions(user_id, expires_at);
CREATE TABLE IF NOT EXISTS community_channels (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  tier TEXT NOT NULL CHECK(tier IN ('free','premium')),
  position INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK(is_archived IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS community_memberships (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'selfany_manual',
  payment_reference TEXT NOT NULL,
  period_months INTEGER NOT NULL CHECK(period_months BETWEEN 1 AND 36),
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('active','revoked','refunded')),
  verified_by TEXT NOT NULL,
  verified_at TEXT NOT NULL,
  reminder_at TEXT,
  UNIQUE(provider,payment_reference)
);
CREATE INDEX IF NOT EXISTS idx_community_memberships_user ON community_memberships(user_id, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_community_memberships_expiry ON community_memberships(status, expires_at);
CREATE TABLE IF NOT EXISTS community_messages (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES community_channels(id),
  author_id TEXT NOT NULL REFERENCES community_users(id),
  parent_id TEXT REFERENCES community_messages(id),
  client_id TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible','hidden','deleted')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  edited_at TEXT,
  UNIQUE(author_id,client_id)
);
CREATE INDEX IF NOT EXISTS idx_community_messages_channel ON community_messages(channel_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_community_messages_parent ON community_messages(parent_id, created_at);
CREATE TABLE IF NOT EXISTS community_reactions (
  message_id TEXT NOT NULL REFERENCES community_messages(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(message_id,user_id,emoji)
);
CREATE TABLE IF NOT EXISTS community_reads (
  user_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL REFERENCES community_channels(id) ON DELETE CASCADE,
  last_read_at TEXT NOT NULL,
  PRIMARY KEY(user_id,channel_id)
);
CREATE TABLE IF NOT EXISTS community_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  channel_id TEXT REFERENCES community_channels(id),
  message_id TEXT REFERENCES community_messages(id),
  text TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_community_notifications_user ON community_notifications(user_id, read_at, created_at);
CREATE TABLE IF NOT EXISTS community_blocks (
  blocker_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES community_users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(blocker_id,blocked_id),
  CHECK(blocker_id <> blocked_id)
);
CREATE TABLE IF NOT EXISTS community_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES community_users(id),
  message_id TEXT NOT NULL REFERENCES community_messages(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','dismissed')),
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(reporter_id,message_id)
);
CREATE TABLE IF NOT EXISTS community_attachments (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES community_channels(id),
  message_id TEXT REFERENCES community_messages(id),
  uploader_id TEXT NOT NULL REFERENCES community_users(id),
  storage_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK(byte_size BETWEEN 1 AND 10485760),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','ready','hidden')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS community_content (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('resource','event','announcement')),
  channel_id TEXT REFERENCES community_channels(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT,
  starts_at TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS community_audit (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_community_audit_created ON community_audit(created_at);
CREATE TABLE IF NOT EXISTS community_metrics (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  user_id TEXT REFERENCES community_users(id),
  channel_id TEXT REFERENCES community_channels(id),
  campaign TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO community_channels(id,slug,name,description,tier,position) VALUES
 ('free-welcome','welcome','Welcome','Introduce yourself and find your way around.','free',1),
 ('free-general','general','General','Questions, introductions and community discussion.','free',2),
 ('free-opportunities','opportunities','Opportunities','Share useful opportunities and learning resources.','free',3),
 ('premium-digital','digital-income','Digital Income','Member discussions about digital income skills.','premium',10),
 ('premium-ai','ai-business','AI & Business','Practical AI and business workflows for DWN members.','premium',11),
 ('premium-realestate','real-estate','Real Estate','Property education and discussion for DWN members.','premium',12);
