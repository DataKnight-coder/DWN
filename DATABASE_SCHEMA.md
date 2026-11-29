# Community database schema

The authoritative additive migration is [`migrations/0007_community.sql`](migrations/0007_community.sql). It creates no triggers or changes to existing CRM tables. Apply to local, then staging; production only after staging checks.

| Table | Purpose | Key constraints |
| --- | --- | --- |
| `community_users` | Member identity and profile | Unique normalized email; active/suspended status |
| `community_auth_tokens` | One-use verification/login links | Only SHA-256 token hashes; expiry and used timestamp |
| `community_sessions` | Revocable sign-in sessions | Only hashed opaque cookie values; expiry/revocation |
| `community_channels` | Free and premium spaces | Unique slug, tier, archive state |
| `community_memberships` | Manually verified entitlement periods | Unique provider/payment reference, bounded period, expiry, verifier |
| `community_messages` | Channel posts and threaded replies | Parent link, author/client idempotency key, moderation status |
| `community_reactions`, `community_reads` | Reactions and unread state | Composite unique keys |
| `community_notifications` | In-app mention/system notices | Recipient and read timestamp |
| `community_blocks`, `community_reports` | Member controls and moderation queue | Unique reporter/message pair |
| `community_attachments` | Private R2 object metadata | Storage key, channel, uploader, size/type and status |
| `community_content` | Managed resources, events, announcements | Draft/published/archived state |
| `community_audit`, `community_metrics` | Staff audit and aggregate engagement | Timestamped action/event records, no message text in metrics |

The existing CRM `memberships` table is historical sales evidence and is not itself a community entitlement. Staff must verify a payment reference before creating `community_memberships`. Periods are explicit and configurable in months; a current `active` row is valid only while `starts_at <= now < expires_at`.
