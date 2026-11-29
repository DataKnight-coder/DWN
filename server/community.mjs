const encoder = new TextEncoder();
const SESSION_COOKIE = 'dwn_community_session';
const SESSION_SECONDS = 30 * 86400;
const AUTH_SECONDS = 15 * 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} .,'’-]{1,59}$/u;
const SLUG = /^[a-z0-9-]{1,48}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i;
const EMOJI = new Set(['👍','❤️','👏','🎉','💡','🙌']);

export function result(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff', ...extra,
  } });
}
export function fail(message, status = 400) { return result({ error: message }, status); }
export function originAllowed(request) {
  const origin = request.headers.get('Origin');
  return origin && origin === new URL(request.url).origin;
}
export async function bodyJson(request, max = 4096) {
  if (Number(request.headers.get('Content-Length') || 0) > max) throw new Error('Request too large.');
  const raw = await request.text();
  if (raw.length > max) throw new Error('Request too large.');
  const body = JSON.parse(raw);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid request.');
  return body;
}
export function cleanEmail(input) {
  const email = String(input || '').trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) throw new Error('Enter a valid email address.');
  return email;
}
export function cleanName(input) {
  const name = String(input || '').trim().replace(/\s+/g, ' ');
  if (!NAME.test(name)) throw new Error('Enter a display name of 2 to 60 characters.');
  return name;
}
export function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}
export async function tokenHash(token) {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}
export function cookieValue(request) {
  const match = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)dwn_community_session=([0-9a-f]{64})(?:;|$)/);
  return match?.[1] || '';
}
export function sessionCookie(token, maxAge = SESSION_SECONDS, request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; HttpOnly${secure}; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}
export async function currentUser(request, db) {
  const cookie = cookieValue(request);
  if (!cookie) return null;
  const hash = await tokenHash(cookie);
  return db.prepare(`SELECT u.id,u.email,u.display_name,u.bio,u.interests_json,u.avatar,u.onboarded_at,u.role,u.status,u.verified_at,
    s.expires_at FROM community_sessions s JOIN community_users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND u.status='active'`)
    .bind(hash, new Date().toISOString()).first();
}
export async function hasPremium(db, userId, now = new Date().toISOString()) {
  // Admins moderate every channel, so they always have members-only access.
  const row = await db.prepare(`SELECT id FROM community_memberships
    WHERE user_id=? AND status='active' AND starts_at<=? AND expires_at>?
    UNION ALL SELECT id FROM community_users WHERE id=? AND role='admin' LIMIT 1`)
    .bind(userId, now, now, userId).first();
  return !!row;
}
export async function channelAccess(db, slug, userId) {
  if (!SLUG.test(slug)) return null;
  const channel = await db.prepare('SELECT * FROM community_channels WHERE slug=? AND is_archived=0').bind(slug).first();
  if (!channel) return null;
  if (channel.tier === 'premium' && !await hasPremium(db, userId)) return null;
  return channel;
}
export async function messageAccess(db, messageId, userId) {
  if (!UUID.test(messageId)) return null;
  const row = await db.prepare(`SELECT m.*,c.slug,c.tier,c.is_archived FROM community_messages m
    JOIN community_channels c ON c.id=m.channel_id WHERE m.id=? AND m.status='visible'`)
    .bind(messageId).first();
  if (!row || row.is_archived || (row.tier === 'premium' && !await hasPremium(db, userId))) return null;
  return row;
}
export async function rateLimit(db, key, limit, seconds) {
  const now = Math.floor(Date.now() / 1000);
  const existing = await db.prepare('SELECT hits,expires_at FROM rate_limits WHERE key=?').bind(key).first();
  if (existing && existing.expires_at > now && existing.hits >= limit) return false;
  await db.prepare(`INSERT INTO rate_limits(key,hits,expires_at) VALUES(?,?,?) ON CONFLICT(key)
    DO UPDATE SET hits=CASE WHEN rate_limits.expires_at>? THEN rate_limits.hits+1 ELSE 1 END,
    expires_at=CASE WHEN rate_limits.expires_at>? THEN rate_limits.expires_at ELSE excluded.expires_at END`)
    .bind(key, 1, now + seconds, now, now).run();
  return true;
}
export async function logAudit(db, actor, action, type, id, details = {}) {
  await db.prepare(`INSERT INTO community_audit(id,actor,action,target_type,target_id,details_json)
    VALUES(?,?,?,?,?,?)`).bind(crypto.randomUUID(), actor, action, type, id, JSON.stringify(details)).run();
}
export async function sendCommunityEmail(env, email, subject, actionUrl, intro, idempotencyKey, fetchImpl = fetch) {
  if (env.EMAIL_SENDING_ENABLED !== 'true' || !env.RESEND_API_KEY) return false;
  const allow = String(env.EMAIL_TEST_ALLOWLIST || '').toLowerCase().split(',').map(v => v.trim()).filter(Boolean);
  if (allow.length && !allow.includes(email)) return false;
  if (await env.DB.prepare('SELECT email FROM suppressions WHERE email=?').bind(email).first()) return false;
  const safeUrl = actionUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;color:#0e3328"><h1>${subject}</h1><p>${intro}</p><p><a href="${safeUrl}">Continue to DWN community</a></p><p>This link expires in 15 minutes. If you did not request it, you can ignore this email.</p></body></html>`;
  const response = await fetchImpl('https://api.resend.com/emails', { method: 'POST', headers: {
    Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey,
  }, body: JSON.stringify({ from: env.EMAIL_FROM || 'Dr. Hauwa | DWN <hello@mail.drhauwaphd.ca>',
    to: [email], subject, html, text: `${intro}\n\n${actionUrl}\n\nThis link expires in 15 minutes.` }) });
  return response.ok;
}
export function validClientId(value) { return UUID.test(String(value || '')) && String(value).length <= 64; }
export function validEmoji(value) { return EMOJI.has(value); }
