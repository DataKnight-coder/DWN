# Community architecture

## Existing system

The public homepage is React/Vite and the editorial pages are static. Cloudflare Pages serves both and runs `functions/api/*`. D1 stores CRM records; R2 stores private testimonial evidence. Resend sends service emails and consent-gated marketing email. Selfany is an external checkout; the website tracks outbound clicks but has no payment callback.

## Additive community module

`/community/` is a branded client for authenticated members. `/api/community/*` is the only data interface. D1 owns user accounts, token hashes, sessions, channels, entitlements, messages, reads, notifications and audit records. A separate R2 binding owns private attachments. An optional channel-scoped Durable Object may relay change notifications through hibernating WebSockets; it never owns payment or message truth. Clients refetch after reconnection and can poll when WebSockets are unavailable.

The existing `/admin/` remains the staff console. Its Cloudflare Access JWT is verified by `server/access.mjs`; member cookies never confer staff privileges. Community administration is added there with server-side Access checks and audit writes.

## Data flow

1. A visitor requests an email sign-in link. The server validates input and abuse controls, stores a hash of a short-lived token, and sends the link using Resend. Consuming the link marks it used and creates an opaque, hashed server session in a secure cookie.
2. A member selects a channel. The server looks up their current session and entitlement before listing the channel or messages. Premium checks compare `expires_at` to current time for every request.
3. A message is inserted with an author/client idempotency key. A second identical submission returns the original message. All messages are rendered as text, not HTML.
4. Staff verify a Selfany payment reference outside this system, then record it in the Access-protected admin. The new entitlement starts/ends at recorded dates and takes effect immediately.
5. Private file downloads pass through a Pages Function that checks both session and channel permission before reading R2.

## Boundaries

No website operation can infer a Selfany payment automatically. No private message text, member email, or attachment URL is sent to GA4/Meta or SEO endpoints. The public sitemap excludes community content. All community API responses use `no-store`.
