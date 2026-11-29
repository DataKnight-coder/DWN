const DEFAULT_FROM='Dr. Hauwa | DWN <hello@mail.drhauwaphd.ca>';
const LINK='https://selfany.com/thedwn';
export function renewalState(env){
  if(!env.DB||!env.RESEND_API_KEY||env.EMAIL_SENDING_ENABLED!=='true')return 'disabled';
  const days=Number(env.COMMUNITY_RENEWAL_DAYS||7);
  return Number.isInteger(days)&&days>=1&&days<=30?'enabled':'invalid_configuration';
}
export async function runCommunityRenewals(env,fetchImpl=fetch){
  if(renewalState(env)!=='enabled')return{state:renewalState(env),sent:0,expired:0};
  const db=env.DB,now=new Date(),days=Number(env.COMMUNITY_RENEWAL_DAYS||7);
  const cutoff=new Date(now.getTime()+days*86400000).toISOString();
  const expiring=(await db.prepare(`SELECT m.id,m.expires_at,u.email,u.display_name FROM community_memberships m
    JOIN community_users u ON u.id=m.user_id LEFT JOIN suppressions s ON s.email=u.email
    WHERE m.status='active' AND m.starts_at<=? AND m.expires_at>? AND m.expires_at<=?
    AND m.reminder_at IS NULL AND u.status='active' AND u.verified_at IS NOT NULL AND s.email IS NULL
    ORDER BY m.expires_at LIMIT 50`).bind(now.toISOString(),now.toISOString(),cutoff).all()).results||[];
  const allow=String(env.EMAIL_TEST_ALLOWLIST||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
  let sent=0;
  for(const row of expiring){
    if(allow.length&&!allow.includes(row.email))continue;
    const subject='Your DWN community membership is ending soon';
    const text=`Hello ${row.display_name}, your DWN premium community access is scheduled to end on ${new Date(row.expires_at).toLocaleDateString('en-CA',{timeZone:'UTC'})}. Renew through the existing DWN membership checkout if you would like to continue premium access: ${LINK}\n\nYou will retain free community access if premium expires.`;
    const html=`<!doctype html><html><body style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;color:#0e3328"><h1>${subject}</h1><p>${text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>')}</p></body></html>`;
    const response=await fetchImpl('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,
      'Content-Type':'application/json','Idempotency-Key':`${row.id}:renewal`},body:JSON.stringify({
        from:env.EMAIL_FROM||DEFAULT_FROM,to:[row.email],subject,text,html})});
    if(response.ok){await db.prepare('UPDATE community_memberships SET reminder_at=? WHERE id=? AND reminder_at IS NULL')
      .bind(new Date().toISOString(),row.id).run();sent++;}
  }
  const expiredRows=(await db.prepare(`SELECT id FROM community_memberships WHERE status='active' AND expires_at<=? LIMIT 100`)
    .bind(now.toISOString()).all()).results||[];
  for(const row of expiredRows){await db.prepare("UPDATE community_memberships SET status='revoked' WHERE id=? AND status='active'").bind(row.id).run();
    await db.prepare(`INSERT INTO community_audit(id,actor,action,target_type,target_id,details_json)
      VALUES(?,?,?,?,?,'{}')`).bind(crypto.randomUUID(),'system','membership_auto_expired','community_membership',row.id).run();}
  return{state:'enabled',sent,expired:expiredRows.length};
}
