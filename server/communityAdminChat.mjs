// Private conversations between a member and the community admin team.
// Each member has one thread; every admin can read and answer every thread.
import { result, fail, bodyJson, rateLimit, validClientId } from './community.mjs';

const nowIso = () => new Date().toISOString();
const idOk = value => /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(String(value || '')) && String(value).length <= 64;

export function adminEmails(env) {
  return String(env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}
export function isAdmin(user) { return user?.role === 'admin'; }

// Emails listed in ADMIN_EMAILS are always community admins.
export async function syncAdminRole(env, user) {
  if (user.role !== 'admin' && adminEmails(env).includes(String(user.email).toLowerCase())) {
    await env.DB.prepare("UPDATE community_users SET role='admin' WHERE id=?").bind(user.id).run();
    user.role = 'admin';
  }
  return user;
}

async function threadMessages(db, memberId) {
  return (await db.prepare(`SELECT a.id,a.member_id,a.author_id,a.body,a.created_at,u.display_name AS author_name,
    u.avatar AS author_avatar,u.role AS author_role FROM community_admin_messages a JOIN community_users u ON u.id=a.author_id
    WHERE a.member_id=? ORDER BY a.created_at DESC,a.id DESC LIMIT 200`).bind(memberId).all()).results?.reverse() || [];
}
async function markRead(db, userId, memberId) {
  await db.prepare(`INSERT INTO community_admin_reads(user_id,member_id,last_read_at) VALUES(?,?,?)
    ON CONFLICT(user_id,member_id) DO UPDATE SET last_read_at=excluded.last_read_at`).bind(userId, memberId, nowIso()).run();
}
async function postToThread(request, db, author, memberId, toAdmins) {
  if (!await rateLimit(db, `community:adminchat:${author.id}`, 30, 300)) return fail('Please slow down.', 429);
  const body = await bodyJson(request, 8192);
  const text = String(body.body || '').trim();
  if (!text || text.length > 4000 || /[\u0000-\u0008\u000b\u000e-\u001f]/.test(text)) return fail('Write a message of 1 to 4,000 characters.');
  if (!validClientId(body.clientId)) return fail('Invalid submission ID.');
  const id = crypto.randomUUID();
  const inserted = await db.prepare(`INSERT OR IGNORE INTO community_admin_messages(id,member_id,author_id,client_id,body,created_at)
    VALUES(?,?,?,?,?,?)`).bind(id, memberId, author.id, body.clientId, text, nowIso()).run();
  if (inserted.meta?.changes) {
    await markRead(db, author.id, memberId);
    if (toAdmins) {
      const admins = (await db.prepare("SELECT id FROM community_users WHERE role='admin' AND status='active' AND id<>?").bind(author.id).all()).results || [];
      for (const admin of admins) await db.prepare(`INSERT INTO community_notifications(id,user_id,kind,text) VALUES(?,?,'admin_message',?)`)
        .bind(crypto.randomUUID(), admin.id, `${author.display_name} sent the admin team a message`).run();
    } else if (memberId !== author.id) {
      await db.prepare(`INSERT INTO community_notifications(id,user_id,kind,text) VALUES(?,?,'admin_reply',?)`)
        .bind(crypto.randomUUID(), memberId, `${author.display_name} from the admin team replied to you`).run();
    }
  }
  return result({ ok: true }, inserted.meta?.changes ? 201 : 200);
}

// Unread counts shown on the "Admins" tab.
export async function adminUnread(db, user) {
  if (isAdmin(user)) {
    const row = await db.prepare(`SELECT COUNT(DISTINCT a.member_id) AS n FROM community_admin_messages a
      JOIN community_users author ON author.id=a.author_id
      LEFT JOIN community_admin_reads r ON r.user_id=? AND r.member_id=a.member_id
      WHERE author.role<>'admin' AND (r.last_read_at IS NULL OR a.created_at>r.last_read_at)`).bind(user.id).first();
    return Number(row?.n || 0);
  }
  const row = await db.prepare(`SELECT COUNT(*) AS n FROM community_admin_messages a
    LEFT JOIN community_admin_reads r ON r.user_id=? AND r.member_id=a.member_id
    WHERE a.member_id=? AND a.author_id<>? AND (r.last_read_at IS NULL OR a.created_at>r.last_read_at)`).bind(user.id, user.id, user.id).first();
  return Number(row?.n || 0);
}

export async function handleAdminChat(request, env, user, parts) {
  const db = env.DB, method = request.method;
  // Member side: their own private thread with the admin team.
  if (parts.length === 1 && parts[0] === 'admin-chat') {
    if (method === 'GET') {
      const messages = await threadMessages(db, user.id);
      await markRead(db, user.id, user.id);
      const admins = (await db.prepare("SELECT display_name,avatar FROM community_users WHERE role='admin' AND status='active' ORDER BY created_at LIMIT 6").all()).results || [];
      return result({ messages, admins });
    }
    if (method === 'POST') return postToThread(request, db, user, user.id, true);
  }
  // Admin side: inbox of every member thread.
  if (parts[0] === 'admin-inbox') {
    if (!isAdmin(user)) return fail('Access denied.', 403);
    if (parts.length === 1 && method === 'GET') {
      const threads = (await db.prepare(`SELECT u.id AS member_id,u.display_name,u.avatar,u.email,
        last.body AS last_body,last.created_at AS last_at,lastu.role AS last_role,
        (SELECT COUNT(*) FROM community_admin_messages x JOIN community_users xa ON xa.id=x.author_id
          WHERE x.member_id=u.id AND xa.role<>'admin' AND (r.last_read_at IS NULL OR x.created_at>r.last_read_at)) AS unread
        FROM community_users u
        JOIN community_admin_messages last ON last.id=(SELECT id FROM community_admin_messages m WHERE m.member_id=u.id ORDER BY created_at DESC,id DESC LIMIT 1)
        JOIN community_users lastu ON lastu.id=last.author_id
        LEFT JOIN community_admin_reads r ON r.user_id=? AND r.member_id=u.id
        ORDER BY last.created_at DESC LIMIT 200`).bind(user.id).all()).results || [];
      return result({ threads });
    }
    if (parts.length === 2 && idOk(parts[1])) {
      const member = await db.prepare('SELECT id,display_name,avatar,bio,role FROM community_users WHERE id=?').bind(parts[1]).first();
      if (!member) return fail('Member not found.', 404);
      if (method === 'GET') { const messages = await threadMessages(db, member.id); await markRead(db, user.id, member.id); return result({ member, messages }); }
      if (method === 'POST') return postToThread(request, db, user, member.id, false);
    }
  }
  return null;
}
