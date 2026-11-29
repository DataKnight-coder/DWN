# Community testing checklist

Status: not yet executed. Record commands, URLs and results here as implementation progresses; do not mark a flow working from source inspection alone.

## Local and staging

- [ ] Apply additive migration to local D1; verify all tables, seed channels and indexes.
- [ ] Apply migration to staging D1; verify existing CRM table counts and lead APIs still work.
- [ ] Request/consume one-use email link; reject used, expired and tampered tokens. Test Resend delivery to a controlled staging address.
- [ ] Verify session cookie attributes, logout/revocation, suspended member denial and origin checks.
- [ ] Free user can read/write free channel; cannot read, write, search, count, notify, download or subscribe to premium channel.
- [ ] Manual payment reference activates premium, duplicate reference fails, expiry/revoke/refund removes access immediately, expired user retains free channels.
- [ ] Message client idempotency prevents duplicate posts; thread parent must belong to same accessible channel.
- [ ] Test reactions, mentions, unread counts, notifications, search, report/block, moderation and admin audit.
- [ ] Verify private attachment authorization and type/size validation; no public bucket URL.
- [ ] Test WebSocket reconnect and permission revocation, with REST polling fallback.
- [ ] Confirm renewal email is idempotent, configurable and limited to verified members; check existing CRM email flows still work.
- [ ] Playwright desktop/mobile navigation, keyboard and screen reader labels, low-bandwidth handling, no private indexing.
- [ ] Build, existing CRM/blog tests, public homepage/SEO regression, staging smoke test.

## Production gate

- [ ] Staff MFA demonstrated in Cloudflare Access.
- [ ] Staging checks above pass with real D1/R2/Resend bindings.
- [ ] Resource usage and billing limits checked; no paid infrastructure activated without approval.
- [ ] Deployment rollback and data backup prepared.
