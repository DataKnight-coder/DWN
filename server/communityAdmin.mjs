import { authorize } from './access.mjs';
import { result, fail, originAllowed, bodyJson, cleanEmail, hasPremium, logAudit } from './community.mjs';

const idOk = s => /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(String(s || '')) && String(s).length <= 64;
const slugOk = s => /^[a-z0-9-]{2,48}$/.test(String(s || ''));
const now = () => new Date().toISOString();
const trim = (value, length) => String(value || '').trim().slice(0,length);
const monthsFrom = value => {
  const months = Number(value);
  if (!Number.isInteger(months) || months < 1 || months > 36) throw new Error('Choose a period of 1 to 36 months.');
  return months;
};
const addMonths = (start,months) => {
  const date = new Date(start);
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid start date.');
  date.setUTCMonth(date.getUTCMonth()+months);
  return date.toISOString();
};

export async function handleCommunityAdmin(context,path) {
  const {request,env}=context;
  const authorization=await authorize(context);
  if (authorization.response) return authorization.response;
  const actor=authorization.actor;
  const db=env.DB;
  const parts=path.filter(Boolean);
  const route=parts.join('/');
  const method=request.method;
  try {
    if (!['GET','HEAD'].includes(method) && !originAllowed(request)) return fail('Access denied.',403);
    if (method==='GET' && route==='overview') {
      const [users,messages,premium,reports,joined,upgradeClicks]=await Promise.all([
        db.prepare('SELECT COUNT(*) AS n FROM community_users').first(),
        db.prepare("SELECT COUNT(*) AS n FROM community_messages WHERE status='visible'").first(),
        db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM community_memberships WHERE status='active' AND starts_at<=? AND expires_at>?").bind(now(),now()).first(),
        db.prepare("SELECT COUNT(*) AS n FROM community_reports WHERE status='open'").first(),
        db.prepare("SELECT COUNT(*) AS n FROM community_metrics WHERE kind='member_joined'").first(),
        db.prepare("SELECT COUNT(*) AS n FROM community_metrics WHERE kind='upgrade_click'").first(),
      ]);
      return result({users:users.n,messages:messages.n,premium:premium.n,openReports:reports.n,joined:joined.n,upgradeClicks:upgradeClicks.n});
    }
    if (method==='GET' && route==='members') {
      const q=trim(new URL(request.url).searchParams.get('q'),80);
      const rows=(await db.prepare(`SELECT u.id,u.email,u.display_name,u.status,u.role,u.verified_at,u.created_at,
        (SELECT MAX(expires_at) FROM community_memberships x WHERE x.user_id=u.id AND x.status='active') AS premium_until
        FROM community_users u WHERE u.email LIKE ? OR u.display_name LIKE ? ORDER BY u.created_at DESC LIMIT 100`)
        .bind(`%${q}%`,`%${q}%`).all()).results||[];
      return result({members:rows});
    }
    if (method==='GET' && parts[0]==='members' && parts.length===2 && idOk(parts[1])) {
      const user=await db.prepare('SELECT id,email,display_name,status,verified_at,created_at FROM community_users WHERE id=?')
        .bind(parts[1]).first(); if (!user) return fail('Member not found.',404);
      const memberships=(await db.prepare(`SELECT id,provider,payment_reference,period_months,starts_at,expires_at,status,
        verified_by,verified_at,reminder_at FROM community_memberships WHERE user_id=? ORDER BY verified_at DESC`)
        .bind(user.id).all()).results||[];
      return result({member:user,memberships,premium:await hasPremium(db,user.id)});
    }
    if (method==='POST' && route==='memberships') {
      const body=await bodyJson(request);
      const email=cleanEmail(body.email);
      const user=await db.prepare('SELECT id,verified_at FROM community_users WHERE email=?').bind(email).first();
      if (!user || !user.verified_at) return fail('Verified community account not found.',404);
      const reference=trim(body.paymentReference,120);
      if (reference.length<5 || /[<>\u0000-\u001f]/.test(reference)) return fail('Enter a verified payment reference.');
      const months=monthsFrom(body.periodMonths);
      const start=body.startsAt ? new Date(body.startsAt).toISOString() : now();
      const expiry=addMonths(start,months);
      const id=crypto.randomUUID();
      try {
        await db.prepare(`INSERT INTO community_memberships(id,user_id,provider,payment_reference,period_months,
          starts_at,expires_at,status,verified_by,verified_at) VALUES(?,?,?,?,?,?,?,?,?,?)`)
          .bind(id,user.id,'selfany_manual',reference,months,start,expiry,'active',actor.email,now()).run();
      } catch (error) {
        if (/UNIQUE/.test(error.message)) return fail('Payment reference already recorded.',409);
        throw error;
      }
      await logAudit(db,actor.email,'membership_activate','community_membership',id,{userId:user.id,reference,months,start,expiry});
      return result({id,expiresAt:expiry},201);
    }
    if (method==='PATCH' && parts[0]==='memberships' && parts.length===2 && idOk(parts[1])) {
      const body=await bodyJson(request);
      if (!['revoked','refunded'].includes(body.status)) return fail('Invalid membership status.');
      const current=await db.prepare('SELECT id,user_id,status FROM community_memberships WHERE id=?').bind(parts[1]).first();
      if (!current) return fail('Membership not found.',404);
      await db.prepare('UPDATE community_memberships SET status=? WHERE id=?').bind(body.status,current.id).run();
      await logAudit(db,actor.email,`membership_${body.status}`,'community_membership',current.id,{userId:current.user_id});
      return result({ok:true});
    }
    if (method==='PATCH' && parts[0]==='members' && parts.length===2 && idOk(parts[1])) {
      const body=await bodyJson(request);
      const row=await db.prepare('SELECT id FROM community_users WHERE id=?').bind(parts[1]).first();
      if (!row) return fail('Member not found.',404);
      // Promote or demote a community admin. Admins answer the private admin inbox.
      if (body.role!==undefined) {
        if (!['admin','member'].includes(body.role)) return fail('Invalid member role.');
        await db.prepare('UPDATE community_users SET role=?,updated_at=? WHERE id=?').bind(body.role,now(),row.id).run();
        await logAudit(db,actor.email,`member_role_${body.role}`,'community_user',row.id);
        return result({ok:true});
      }
      if (!['active','suspended'].includes(body.status)) return fail('Invalid member status.');
      await db.prepare('UPDATE community_users SET status=?,updated_at=? WHERE id=?').bind(body.status,now(),row.id).run();
      if (body.status==='suspended') await db.prepare('UPDATE community_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL')
        .bind(now(),row.id).run();
      await logAudit(db,actor.email,`member_${body.status}`,'community_user',row.id);
      return result({ok:true});
    }
    if (method==='GET' && route==='channels') {
      return result({channels:(await db.prepare('SELECT * FROM community_channels ORDER BY position,name').all()).results||[]});
    }
    if (method==='POST' && route==='channels') {
      const body=await bodyJson(request);
      const slug=trim(body.slug,48).toLowerCase(),name=trim(body.name,60),description=trim(body.description,250);
      if (!slugOk(slug) || !name || !['free','premium'].includes(body.tier)) return fail('Invalid channel.');
      const id=crypto.randomUUID();
      try { await db.prepare('INSERT INTO community_channels(id,slug,name,description,tier,position) VALUES(?,?,?,?,?,?)')
        .bind(id,slug,name,description,body.tier,Number.isInteger(body.position)?body.position:100).run(); }
      catch (error) { if (/UNIQUE/.test(error.message)) return fail('Channel slug already used.',409); throw error; }
      await logAudit(db,actor.email,'channel_create','community_channel',id,{slug,tier:body.tier});
      return result({id},201);
    }
    if (method==='PATCH' && parts[0]==='channels' && parts.length===2) {
      const body=await bodyJson(request);
      const row=await db.prepare('SELECT id FROM community_channels WHERE id=?').bind(parts[1]).first();
      if (!row) return fail('Channel not found.',404);
      const name=trim(body.name,60),description=trim(body.description,250);
      if (!name || !['free','premium'].includes(body.tier)) return fail('Invalid channel.');
      await db.prepare('UPDATE community_channels SET name=?,description=?,tier=?,position=?,is_archived=? WHERE id=?')
        .bind(name,description,body.tier,Number.isInteger(body.position)?body.position:100,body.archived?1:0,row.id).run();
      await logAudit(db,actor.email,'channel_update','community_channel',row.id,{tier:body.tier,archived:!!body.archived});
      return result({ok:true});
    }
    if (method==='GET' && route==='reports') {
      const rows=(await db.prepare(`SELECT r.id,r.reason,r.status,r.created_at,r.message_id,
        u.email AS reporter_email,m.body,m.channel_id FROM community_reports r
        JOIN community_users u ON u.id=r.reporter_id JOIN community_messages m ON m.id=r.message_id
        ORDER BY CASE r.status WHEN 'open' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 100`).all()).results||[];
      return result({reports:rows});
    }
    if (method==='PATCH' && parts[0]==='reports' && parts.length===2 && idOk(parts[1])) {
      const body=await bodyJson(request);
      if (!['resolved','dismissed'].includes(body.status)) return fail('Invalid report status.');
      const row=await db.prepare('SELECT id,message_id FROM community_reports WHERE id=?').bind(parts[1]).first();
      if (!row) return fail('Report not found.',404);
      if (body.hideMessage) await db.prepare("UPDATE community_messages SET status='hidden' WHERE id=?").bind(row.message_id).run();
      await db.prepare('UPDATE community_reports SET status=?,reviewed_by=?,reviewed_at=? WHERE id=?')
        .bind(body.status,actor.email,now(),row.id).run();
      await logAudit(db,actor.email,'report_review','community_report',row.id,{status:body.status,hideMessage:!!body.hideMessage});
      return result({ok:true});
    }
    if (method==='GET' && route==='content') return result({content:(await db.prepare(
      'SELECT * FROM community_content ORDER BY created_at DESC LIMIT 100').all()).results||[]});
    if (method==='POST' && route==='content') {
      const body=await bodyJson(request);
      if (!['resource','event','announcement'].includes(body.kind)) return fail('Invalid content kind.');
      const title=trim(body.title,120),text=trim(body.body,4000);
      if (!title || !text) return fail('Title and body are required.');
      let channelId=null;
      if (body.channelId) {
        const channel=await db.prepare('SELECT id FROM community_channels WHERE id=?').bind(body.channelId).first();
        if (!channel) return fail('Channel not found.',404); channelId=channel.id;
      }
      const id=crypto.randomUUID();
      const link=trim(body.url,500);
      if(link && !/^https:\/\//i.test(link))return fail('Invalid resource URL.');
      await db.prepare(`INSERT INTO community_content(id,kind,channel_id,title,body,url,starts_at,status,created_by)
        VALUES(?,?,?,?,?,?,?,?,?)`).bind(id,body.kind,channelId,title,text,link||null,
        body.startsAt||null,body.publish?'published':'draft',actor.email).run();
      await logAudit(db,actor.email,'content_create','community_content',id,{kind:body.kind,published:!!body.publish});
      return result({id},201);
    }
    if (method==='GET' && route==='audit') return result({audit:(await db.prepare(
      'SELECT actor,action,target_type,target_id,details_json,created_at FROM community_audit ORDER BY created_at DESC LIMIT 100').all()).results||[]});
    return fail('Not found.',404);
  } catch (error) {
    if (error instanceof SyntaxError) return fail('Invalid request.');
    if (/^(Invalid|Choose|Enter|Title)/.test(error.message)) return fail(error.message);
    console.error('Community admin error',error?.message); return fail('Request could not be completed.',500);
  }
}
