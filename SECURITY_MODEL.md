# Community security model

## Principals

- Public visitor: can request sign-in and view public site content.
- Verified member: can view and write free channels unless suspended.
- Premium member: verified member with a current, unrevoked entitlement; can also use premium channels.
- Staff: authenticated through the existing Cloudflare Access application and server-verified JWT. Admin and reviewer permissions are distinct; member sessions cannot elevate to staff.

## Controls

- Normalize email; avoid user enumeration in link requests. Use cryptographically random one-use links and opaque cookies. Store hashes only. Cookies are `HttpOnly`, `Secure`, `SameSite=Lax` and path-scoped. Use exact-origin checks for state changes.
- Rate-limit authentication, posting, search, reporting and uploads. Keep body sizes and message length bounded. Treat message bodies as plain text, with safe rendering and no user HTML.
- Re-check channel tier in every endpoint, search result, notification, attachment download and WebSocket path. A premium channel ID must not be disclosed through a free member's message list or unread counts.
- Staff payment verification must include a nonempty external reference and verifier. Enforce uniqueness, log create/revoke/refund actions and check dates on every premium request.
- Keep R2 buckets private. Validate content type, extension, size and file signature before upload. Downloads are mediated by authorization checks and `no-store` responses.
- Community HTML and APIs are `noindex` and `no-store`; no private content in sitemap, open graph tags, analytics payloads or logs. Advertising measurement is limited to anonymous registration/upgrade events with consent.
- Staff MFA is a deployment gate: verify Cloudflare Access identity provider MFA or enforce a suitable MFA policy before community admin goes live. Existing Access token verification is not evidence of MFA by itself.

## Abuse and incident handling

Members can report posts and block users. Staff can hide content and suspend accounts; audit records retain the actor, action and target. Keep manual review for uncertain reports. Revoke sessions on suspension and close live sockets or require revalidation before emitting protected events. Do not expose exception details to clients.
