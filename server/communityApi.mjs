import { result, fail, originAllowed, bodyJson, cleanEmail, cleanName, randomToken,
  tokenHash, cookieValue, sessionCookie, currentUser, hasPremium, channelAccess,
  messageAccess, rateLimit, sendCommunityEmail, validClientId, validEmoji } from './community.mjs';
import { handleAdminChat, syncAdminRole, adminUnread, isAdmin } from './communityAdminChat.mjs';

const nowIso = () => new Date().toISOString();
const limited = (value, max) => String(value || '').trim().slice(0, max);
const idOk = value => /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(String(value || '')) && String(value).length <= 64;
const forbidden = () => fail('Access denied.', 403);

async function authRequest({ request, env }) {
  if (!originAllowed(request)) return forbidden();
  const body = await bodyJson(request);
  if (body.website) return result({ ok:true, message:'If this address can receive DWN email, a link is on its way.' });
  const email = cleanEmail(body.email);
  // Check every fixable input before the single-use security token is spent,
  // so a typo does not force the visitor to repeat the Cloudflare check.
  let user = await env.DB.prepare('SELECT id,email,display_name,verified_at,status FROM community_users WHERE email=?').bind(email).first();
  const name = user ? null : cleanName(body.displayName);
  // From here on the token has been sent to Cloudflare and cannot be reused.
  const used = (response) => { response.headers.set('X-Check-Used', '1'); return response; };
  if (env.TURNSTILE_SECRET) {
    const challenge=String(body.turnstileToken||'');
    if(!challenge)return fail('Tick the security check box, then try again.');
    const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
      method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:challenge})});
    const verdict=await response.json();
    if(!verdict.success||verdict.hostname!==new URL(request.url).hostname)
      return used(fail('The security check expired. Please tick the box again.',403));
  }
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const ipHash = await tokenHash(`${env.RATE_LIMIT_SALT || 'community'}:${ip}`);
  if (!await rateLimit(env.DB, `community:auth:ip:${ipHash}`, 10, 3600)) return used(fail('Please try again later.', 429));
  if (!await rateLimit(env.DB, `community:auth:email:${await tokenHash(email)}`, 4, 3600))
    return used(result({ ok: true, message: 'If this address can receive DWN email, a link is on its way.' }));
  if (!user) {
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT OR IGNORE INTO community_users(id,email,display_name) VALUES(?,?,?)').bind(id,email,name).run();
    user = await env.DB.prepare('SELECT id,email,display_name,verified_at,status FROM community_users WHERE email=?').bind(email).first();
  }
  if (user.status !== 'active') return result({ ok: true, message: 'If this address can receive DWN email, a link is on its way.' });
  const token = randomToken();
  const hash = await tokenHash(token);
  const purpose = user.verified_at ? 'login' : 'verify';
  await env.DB.prepare(`INSERT INTO community_auth_tokens(token_hash,user_id,purpose,expires_at)
    VALUES(?,?,?,?)`).bind(hash,user.id,purpose,new Date(Date.now()+15*60000).toISOString()).run();
  const link = `${new URL(request.url).origin}/community/#token=${token}`;
  const sent = await sendCommunityEmail(env,email,'Your DWN community sign-in link',link,
    `Hello ${user.display_name.replace(/[<>]/g,'')}, use this one-time link to enter the DWN community.`,hash);
  if (!sent) {
    await env.DB.prepare('DELETE FROM community_auth_tokens WHERE token_hash=?').bind(hash).run();
    return used(fail('Email delivery is unavailable. Please try again later.', 503));
  }
  return result({ ok: true, message: 'If this address can receive DWN email, a link is on its way.' });
}

async function authConsume({ request, env }) {
  if (!originAllowed(request)) return forbidden();
  const body = await bodyJson(request);
  const token = String(body.token || '');
  if (!/^[0-9a-f]{64}$/.test(token)) return fail('Invalid or expired link.', 401);
  const hash = await tokenHash(token);
  const row = await env.DB.prepare(`SELECT t.user_id,u.status,u.verified_at FROM community_auth_tokens t
    JOIN community_users u ON u.id=t.user_id WHERE t.token_hash=? AND t.used_at IS NULL AND t.expires_at>?`)
    .bind(hash,nowIso()).first();
  if (!row || row.status !== 'active') return fail('Invalid or expired link.', 401);
  const claimed = await env.DB.prepare(`UPDATE community_auth_tokens SET used_at=?
    WHERE token_hash=? AND used_at IS NULL AND expires_at>?`).bind(nowIso(),hash,nowIso()).run();
  if (!claimed.meta?.changes) return fail('Invalid or expired link.', 401);
  await env.DB.prepare('UPDATE community_users SET verified_at=COALESCE(verified_at,?),updated_at=? WHERE id=?')
    .bind(nowIso(),nowIso(),row.user_id).run();
  if(!row.verified_at) await env.DB.prepare(`INSERT INTO community_metrics(id,kind,user_id) VALUES(?,'member_joined',?)`)
    .bind(crypto.randomUUID(),row.user_id).run();
  const session = randomToken();
  await env.DB.prepare('INSERT INTO community_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)')
    .bind(await tokenHash(session),row.user_id,new Date(Date.now()+30*86400000).toISOString()).run();
  return result({ ok: true },200,{ 'Set-Cookie': sessionCookie(session,undefined,request) });
}

async function logout({ request, env }) {
  if (!originAllowed(request)) return forbidden();
  const token = cookieValue(request);
  if (token) await env.DB.prepare('UPDATE community_sessions SET revoked_at=? WHERE token_hash=?')
    .bind(nowIso(),await tokenHash(token)).run();
  return result({ ok: true },200,{ 'Set-Cookie': sessionCookie('',0,request) });
}

async function channelData(db,user,premium) {
  const channels = (await db.prepare(`SELECT id,slug,name,description,tier,position FROM community_channels
    WHERE is_archived=0 ORDER BY position,name`).all()).results || [];
  const visible = channels.filter(c => c.tier === 'free' || premium);
  // Unread counts walk only messages newer than the member's last read, via the (channel_id, created_at)
  // index, and stop at 99 so a busy channel never makes this query expensive.
  let unread = [];
  if (visible.length) unread = (await db.prepare(`SELECT c.id AS channel_id,(SELECT COUNT(*) FROM (SELECT 1 FROM community_messages m
      WHERE m.channel_id=c.id AND m.created_at>COALESCE((SELECT last_read_at FROM community_reads r WHERE r.user_id=? AND r.channel_id=c.id),'')
      AND m.status='visible' AND m.parent_id IS NULL AND m.author_id<>?
      AND NOT EXISTS(SELECT 1 FROM community_blocks b WHERE b.blocker_id=? AND b.blocked_id=m.author_id) LIMIT 99)) AS n
    FROM community_channels c WHERE c.id IN (${visible.map(()=>'?').join(',')})`)
    .bind(user.id,user.id,user.id,...visible.map(c=>c.id)).all()).results || [];
  const counts = Object.fromEntries(unread.map(r => [r.channel_id,r.n]));
  // Latest message per visible channel, for the chat-list preview.
  let previews = [];
  if (visible.length) previews = (await db.prepare(`SELECT m.channel_id,m.body,m.created_at,u.display_name AS author_name,
    (SELECT COUNT(*) FROM community_attachments a WHERE a.message_id=m.id) AS files
    FROM community_messages m JOIN community_users u ON u.id=m.author_id
    WHERE m.id IN (SELECT (SELECT x.id FROM community_messages x WHERE x.channel_id=c.id AND x.status='visible' AND x.parent_id IS NULL
      AND NOT EXISTS(SELECT 1 FROM community_blocks b WHERE b.blocker_id=? AND b.blocked_id=x.author_id)
      ORDER BY x.created_at DESC,x.id DESC LIMIT 1) FROM community_channels c WHERE c.id IN (${visible.map(()=>'?').join(',')}))`)
    .bind(user.id,...visible.map(c=>c.id)).all()).results || [];
  const last = Object.fromEntries(previews.map(p => [p.channel_id,p]));
  return { channels: visible.map(c => ({...c,unread:counts[c.id] || 0,last:last[c.id] ? {body:String(last[c.id].body).slice(0,120),
      author:last[c.id].author_name,at:last[c.id].created_at,files:last[c.id].files} : null})),
    locked: premium ? [] : channels.filter(c=>c.tier==='premium').map(c=>({slug:c.slug,name:c.name,description:c.description})),
    premiumAvailable: !premium && channels.some(c=>c.tier==='premium'), premium, adminUnread: await adminUnread(db,user) };
}
async function channelList(db,user) { return result(await channelData(db,user,await hasPremium(db,user.id))); }

async function messagesGet(db,user,slug,url) {
  const channel = await channelAccess(db,slug,user.id);
  if (!channel) return forbidden();
  const parent = url.searchParams.get('parent');
  if (parent && !await messageAccess(db,parent,user.id)) return forbidden();
  const before = url.searchParams.get('before');
  if (before && !/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(before)) return fail('Invalid cursor.');
  const rows = (await db.prepare(`SELECT m.id,m.author_id,m.parent_id,m.body,m.created_at,m.edited_at,
    u.display_name AS author_name,u.avatar AS author_avatar,u.bio AS author_bio,u.role AS author_role,
    (SELECT COUNT(*) FROM community_messages replies WHERE replies.parent_id=m.id AND replies.status='visible') AS replies
    FROM community_messages m JOIN community_users u ON u.id=m.author_id
    WHERE m.channel_id=? AND m.status='visible' AND m.parent_id ${parent ? '= ?' : 'IS NULL'}
    AND NOT EXISTS(SELECT 1 FROM community_blocks b WHERE b.blocker_id=? AND b.blocked_id=m.author_id)
    ${before ? 'AND m.created_at < ?' : ''} ORDER BY m.created_at DESC,m.id DESC LIMIT 50`)
    .bind(...[channel.id,...(parent?[parent]:[]),user.id,...(before?[before]:[])]).all()).results || [];
  const ids = rows.map(r=>r.id);
  let reactions = [];
  if (ids.length) reactions = (await db.prepare(`SELECT message_id,emoji,COUNT(*) AS n FROM community_reactions
    WHERE message_id IN (${ids.map(()=>'?').join(',')}) GROUP BY message_id,emoji`).bind(...ids).all()).results || [];
  let attachments=[];
  if (ids.length) attachments=(await db.prepare(`SELECT id,message_id,filename,content_type,byte_size FROM community_attachments
    WHERE status='ready' AND message_id IN (${ids.map(()=>'?').join(',')})`).bind(...ids).all()).results||[];
  return result({ messages: rows.reverse().map(row=>({...row,reactions:reactions.filter(r=>r.message_id===row.id),
    attachments:attachments.filter(a=>a.message_id===row.id)})),
    channel: {slug:channel.slug,name:channel.name,tier:channel.tier} });
}

async function messagesPost(request,db,user,slug) {
  const channel = await channelAccess(db,slug,user.id);
  if (!channel) return forbidden();
  if (!await rateLimit(db,`community:post:${user.id}`,20,300)) return fail('Please slow down.',429);
  const body = await bodyJson(request,8192);
  const text = String(body.body || '').trim();
  const hasFiles = Array.isArray(body.attachmentIds) && body.attachmentIds.length > 0;
  // A message may be only a photo or PDF; otherwise it needs text.
  if ((!text && !hasFiles) || text.length > 4000 || /[\u0000-\u0008\u000b\u000e-\u001f]/.test(text)) return fail('Write a message of 1 to 4,000 characters.');
  if (!validClientId(body.clientId)) return fail('Invalid submission ID.');
  const parent = body.parentId ? await messageAccess(db,body.parentId,user.id) : null;
  if (body.parentId && (!parent || parent.channel_id !== channel.id || parent.parent_id)) return fail('Invalid thread.',403);
  const attachmentIds=Array.isArray(body.attachmentIds)?body.attachmentIds:[];
  if (attachmentIds.length>3 || attachmentIds.some(id=>!idOk(id))) return fail('Invalid attachments.');
  if (attachmentIds.length) {
    const owned=(await db.prepare(`SELECT id FROM community_attachments WHERE id IN (${attachmentIds.map(()=>'?').join(',')})
      AND channel_id=? AND uploader_id=? AND message_id IS NULL AND status='ready'`)
      .bind(...attachmentIds,channel.id,user.id).all()).results||[];
    if (owned.length!==new Set(attachmentIds).size) return forbidden();
  }
  const id = crypto.randomUUID();
  await db.prepare(`INSERT OR IGNORE INTO community_messages(id,channel_id,author_id,parent_id,client_id,body,created_at)
    VALUES(?,?,?,?,?,?,?)`).bind(id,channel.id,user.id,parent?.id||null,body.clientId,text,nowIso()).run();
  const saved = await db.prepare(`SELECT id,channel_id,parent_id,author_id,body,created_at FROM community_messages
    WHERE author_id=? AND client_id=?`).bind(user.id,body.clientId).first();
  if (saved.channel_id !== channel.id) return fail('Submission ID already used.',409);
  if (saved.id === id) {
    await db.prepare(`INSERT INTO community_metrics(id,kind,user_id,channel_id) VALUES(?,'message_posted',?,?)`)
      .bind(crypto.randomUUID(),user.id,channel.id).run();
    if (attachmentIds.length) await db.prepare(`UPDATE community_attachments SET message_id=?
      WHERE id IN (${attachmentIds.map(()=>'?').join(',')}) AND uploader_id=? AND channel_id=? AND message_id IS NULL`)
      .bind(id,...attachmentIds,user.id,channel.id).run();
    const mentions = [...text.matchAll(/@([\p{L}\p{N}._-]{2,40})/gu)].map(m=>m[1].toLowerCase());
    if (mentions.length) {
      const people = (await db.prepare(`SELECT id,display_name FROM community_users WHERE status='active'`).all()).results || [];
      const matched = people.filter(p=>p.id!==user.id && mentions.includes(p.display_name.toLowerCase().replace(/\s+/g,'.'))).slice(0,10);
      for (const person of matched) await db.prepare(`INSERT INTO community_notifications(id,user_id,kind,channel_id,message_id,text)
        VALUES(?,?,?,?,?,?)`).bind(crypto.randomUUID(),person.id,'mention',channel.id,id,`${user.display_name} mentioned you`).run();
    }
  }
  return result({message:saved},saved.id===id?201:200);
}

async function live(context,user,slug) {
  const {request,env}=context;
  if(!originAllowed(request))return forbidden();
  const channel=await channelAccess(env.DB,slug,user.id);
  if(!channel)return forbidden();
  if(!env.COMMUNITY_ROOM)return fail('Live updates unavailable.',503);
  if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return fail('WebSocket required.',426);
  const id=env.COMMUNITY_ROOM.idFromName(channel.id);
  const stub=env.COMMUNITY_ROOM.get(id);
  return stub.fetch('https://internal/connect',{headers:{Upgrade:'websocket',
    'X-Community-User':user.id,'X-Community-Channel':channel.id}});
}

function notifyRoom(context,channelId){
  if(!context.env.COMMUNITY_ROOM)return;
  const stub=context.env.COMMUNITY_ROOM.get(context.env.COMMUNITY_ROOM.idFromName(channelId));
  context.waitUntil(stub.fetch('https://internal/broadcast',{method:'POST',headers:{'X-Community-Channel':channelId}})
    .catch(error=>console.error('Community live relay',error?.message)));
}

const fileTypes={
  'image/jpeg':bytes=>bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff,
  'image/png':bytes=>bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47,
  'image/webp':bytes=>String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP',
  'application/pdf':bytes=>String.fromCharCode(...bytes.slice(0,5))==='%PDF-',
};
async function attachmentUpload(request,env,user,slug) {
  const channel=await channelAccess(env.DB,slug,user.id);if(!channel)return forbidden();
  if(!env.COMMUNITY_FILES)return fail('Private uploads are unavailable.',503);
  if(!await rateLimit(env.DB,`community:upload:${user.id}`,10,86400))return fail('Upload limit reached.',429);
  const type=String(request.headers.get('Content-Type')||'').split(';')[0].trim();
  if(!fileTypes[type])return fail('Only JPEG, PNG, WebP and PDF files are allowed.');
  const filename=String(request.headers.get('X-Filename')||'attachment').replace(/[^\p{L}\p{N}._ -]/gu,'_').slice(0,100);
  const chunks=[];let size=0;
  const reader=request.body?.getReader();if(!reader)return fail('Empty upload.');
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
    if(size>5*1024*1024){await reader.cancel();return fail('File exceeds 5 MB.');}chunks.push(value);}
  if(size<12)return fail('Empty upload.');
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  if(!fileTypes[type](bytes))return fail('File content does not match its type.');
  const quota=await env.DB.prepare("SELECT COALESCE(SUM(byte_size),0) AS total FROM community_attachments WHERE status='ready'").first();
  if(Number(quota.total)+size>100*1024*1024)return fail('Community storage quota reached.',507);
  const id=crypto.randomUUID(),key=`community/${channel.id}/${id}`;
  await env.COMMUNITY_FILES.put(key,bytes,{httpMetadata:{contentType:type}});
  try {await env.DB.prepare(`INSERT INTO community_attachments(id,channel_id,uploader_id,storage_key,filename,content_type,byte_size,status)
    VALUES(?,?,?,?,?,?,?,'ready')`).bind(id,channel.id,user.id,key,filename,type,size).run();}
  catch(error){await env.COMMUNITY_FILES.delete(key);throw error;}
  return result({attachment:{id,filename,content_type:type,byte_size:size}},201);
}
async function attachmentDownload(env,user,id) {
  if(!idOk(id))return fail('Not found.',404);
  const row=await env.DB.prepare(`SELECT a.*,c.tier,c.is_archived FROM community_attachments a
    JOIN community_channels c ON c.id=a.channel_id JOIN community_messages m ON m.id=a.message_id
    WHERE a.id=? AND a.status='ready' AND m.status='visible'
    AND NOT EXISTS(SELECT 1 FROM community_blocks b WHERE b.blocker_id=? AND b.blocked_id=m.author_id)`)
    .bind(id,user.id).first();
  if(!row||row.is_archived||(row.tier==='premium'&&!await hasPremium(env.DB,user.id)))return forbidden();
  if(!env.COMMUNITY_FILES)return fail('Private downloads are unavailable.',503);
  const file=await env.COMMUNITY_FILES.get(row.storage_key);
  if(!file)return fail('Not found.',404);
  return new Response(file.body,{headers:{'Content-Type':row.content_type,'Content-Length':String(row.byte_size),
    'Content-Disposition':`attachment; filename="${row.filename.replace(/["\\]/g,'_')}"`,
    'Cache-Control':'private, max-age=2592000, immutable','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
}

async function search(db,user,url) {
  const q = limited(url.searchParams.get('q'),80);
  if (q.length < 2) return result({results:[]});
  if (!await rateLimit(db,`community:search:${user.id}`,30,60)) return fail('Please slow down.',429);
  const premium = await hasPremium(db,user.id);
  const rows = (await db.prepare(`SELECT m.id,m.body,m.created_at,c.slug,c.name AS channel_name,u.display_name AS author_name,u.avatar AS author_avatar
    FROM community_messages m JOIN community_channels c ON c.id=m.channel_id
    JOIN community_users u ON u.id=m.author_id
    WHERE m.status='visible' AND c.is_archived=0 AND (?=1 OR c.tier='free')
    AND NOT EXISTS(SELECT 1 FROM community_blocks b WHERE b.blocker_id=? AND b.blocked_id=m.author_id)
    AND m.body LIKE ? ESCAPE '\\'
    ORDER BY m.created_at DESC LIMIT 30`)
    .bind(premium?1:0,user.id,`%${q.replace(/[\\%_]/g,'\\$&')}%`).all()).results || [];
  return result({results:rows});
}

async function notificationData(db,user,premium) {
  const rows = (await db.prepare(`SELECT n.id,n.kind,n.text,n.created_at,n.read_at,c.slug
    FROM community_notifications n LEFT JOIN community_channels c ON c.id=n.channel_id
    LEFT JOIN community_messages m ON m.id=n.message_id
    WHERE n.user_id=? AND (c.id IS NULL OR (c.is_archived=0 AND (?=1 OR c.tier='free')))
    AND (m.id IS NULL OR NOT EXISTS(SELECT 1 FROM community_blocks b WHERE b.blocker_id=? AND b.blocked_id=m.author_id))
    ORDER BY n.created_at DESC LIMIT 50`).bind(user.id,premium?1:0,user.id).all()).results || [];
  return rows;
}
async function notifications(db,user) { return result({notifications:await notificationData(db,user,await hasPremium(db,user.id))}); }
// One request for everything the app refreshes in the background: channel list, unread counts,
// admin unread and notifications. Replaces three separate polls.
async function sync(db,user) {
  const premium = await hasPremium(db,user.id);
  const [channels, notes] = await Promise.all([channelData(db,user,premium), notificationData(db,user,premium)]);
  return result({...channels, notifications:notes});
}

export async function handleCommunity(context, path) {
  const {request,env} = context;
  if (!env.DB) return fail('Community database unavailable.',503);
  const url = new URL(request.url);
  const method = request.method;
  const parts = path.filter(Boolean);
  try {
    if (method==='POST' && !originAllowed(request)) return forbidden();
    if (method==='POST' && parts.join('/')==='auth/request') return await authRequest(context);
    if (method==='POST' && parts.join('/')==='auth/consume') return await authConsume(context);
    if (method==='POST' && parts.join('/')==='auth/logout') return await logout(context);
    const user = await currentUser(request,env.DB);
    if (!user || !user.verified_at) return fail('Sign in to continue.',401);
    await syncAdminRole(env,user);
    if (parts[0]==='admin-chat' || parts[0]==='admin-inbox') {
      if (method!=='GET' && !originAllowed(request)) return forbidden();
      const response = await handleAdminChat(request,env,user,parts);
      if (response) return response;
    }
    if (method==='GET' && parts.join('/')==='me') return result({user:{id:user.id,email:user.email,displayName:user.display_name,
      bio:user.bio,interests:JSON.parse(user.interests_json||'[]'),avatar:user.avatar||'',onboarded:!!user.onboarded_at,role:isAdmin(user)?'admin':'member'},premium:await hasPremium(env.DB,user.id)});
    if (method==='PATCH' && parts.join('/')==='me') {
      if (!originAllowed(request)) return forbidden();
      const body=await bodyJson(request);
      const name=cleanName(body.displayName);
      const bio=limited(body.bio,240);
      const interests=Array.isArray(body.interests)?body.interests.filter(v=>typeof v==='string' && v.length<=40).slice(0,5):[];
      // Avatars are preset styles (palette:icon), never uploaded pictures.
      const avatar=body.avatar===undefined?(user.avatar||''):String(body.avatar);
      if(avatar && !/^[0-9]:[0-9i]$/.test(avatar)) return fail('Invalid avatar.');
      await env.DB.prepare('UPDATE community_users SET display_name=?,bio=?,interests_json=?,avatar=?,onboarded_at=COALESCE(onboarded_at,?),updated_at=? WHERE id=?')
        .bind(name,bio,JSON.stringify(interests),avatar,nowIso(),nowIso(),user.id).run();
      return result({ok:true});
    }
    if (method==='GET' && parts.join('/')==='sync') return await sync(env.DB,user);
    if (method==='GET' && parts.join('/')==='channels') return await channelList(env.DB,user);
    if (method==='POST' && parts.join('/')==='metrics') {
      const body=await bodyJson(request);
      if(!['upgrade_click','channel_open'].includes(body.kind))return fail('Invalid event.');
      if(!await rateLimit(env.DB,`community:metrics:${user.id}`,100,86400))return fail('Event limit reached.',429);
      let channelId=null;
      if(body.kind==='channel_open'){
        const channel=await channelAccess(env.DB,String(body.channel||''),user.id);
        if(!channel)return forbidden();channelId=channel.id;
      }
      await env.DB.prepare('INSERT INTO community_metrics(id,kind,user_id,channel_id) VALUES(?,?,?,?)')
        .bind(crypto.randomUUID(),body.kind,user.id,channelId).run();
      return result({ok:true});
    }
    if (parts[0]==='channels' && parts.length===3 && parts[2]==='messages') {
      if (method==='GET') return await messagesGet(env.DB,user,parts[1],url);
      if (method==='POST') {
        const response=await messagesPost(request,env.DB,user,parts[1]);
        if(response.status===201){const channel=await channelAccess(env.DB,parts[1],user.id);if(channel)notifyRoom(context,channel.id);}
        return response;
      }
    }
    if(method==='GET'&&parts[0]==='channels'&&parts[2]==='live'&&parts.length===3)
      return await live(context,user,parts[1]);
    if(method==='POST'&&parts[0]==='channels'&&parts[2]==='attachments'&&parts.length===3)
      return await attachmentUpload(request,env,user,parts[1]);
    if(method==='GET'&&parts[0]==='attachments'&&parts.length===2)
      return await attachmentDownload(env,user,parts[1]);
    if (method==='POST' && parts[0]==='channels' && parts[2]==='read' && parts.length===3) {
      const channel=await channelAccess(env.DB,parts[1],user.id);
      if (!channel) return forbidden();
      await env.DB.prepare(`INSERT INTO community_reads(user_id,channel_id,last_read_at) VALUES(?,?,?)
        ON CONFLICT(user_id,channel_id) DO UPDATE SET last_read_at=excluded.last_read_at`)
        .bind(user.id,channel.id,nowIso()).run();
      return result({ok:true});
    }
    if (method==='GET' && parts.join('/')==='search') return await search(env.DB,user,url);
    if (method==='GET' && parts.join('/')==='notifications') return await notifications(env.DB,user);
    if (method==='POST' && parts[0]==='notifications' && parts[2]==='read' && parts.length===3 && idOk(parts[1])) {
      await env.DB.prepare('UPDATE community_notifications SET read_at=? WHERE id=? AND user_id=?')
        .bind(nowIso(),parts[1],user.id).run(); return result({ok:true});
    }
    if (method==='POST' && parts[0]==='messages' && parts[2]==='react' && parts.length===3) {
      const message=await messageAccess(env.DB,parts[1],user.id); if (!message) return forbidden();
      const body=await bodyJson(request); if (!validEmoji(body.emoji)) return fail('Unsupported reaction.');
      const current=await env.DB.prepare('SELECT emoji FROM community_reactions WHERE message_id=? AND user_id=? AND emoji=?')
        .bind(message.id,user.id,body.emoji).first();
      if (current) await env.DB.prepare('DELETE FROM community_reactions WHERE message_id=? AND user_id=? AND emoji=?')
        .bind(message.id,user.id,body.emoji).run();
      else await env.DB.prepare('INSERT INTO community_reactions(message_id,user_id,emoji) VALUES(?,?,?)')
        .bind(message.id,user.id,body.emoji).run();
      return result({active:!current});
    }
    if (method==='POST' && parts[0]==='messages' && parts[2]==='report' && parts.length===3) {
      const message=await messageAccess(env.DB,parts[1],user.id); if (!message) return forbidden();
      const body=await bodyJson(request);const reason=limited(body.reason,500);
      if (reason.length<8) return fail('Please explain the concern.');
      await env.DB.prepare(`INSERT OR IGNORE INTO community_reports(id,reporter_id,message_id,reason) VALUES(?,?,?,?)`)
        .bind(crypto.randomUUID(),user.id,message.id,reason).run(); return result({ok:true});
    }
    if (method==='POST' && parts[0]==='members' && parts[2]==='block' && parts.length===3 && idOk(parts[1])) {
      if (parts[1]===user.id) return fail('You cannot block yourself.');
      const other=await env.DB.prepare('SELECT id FROM community_users WHERE id=?').bind(parts[1]).first();
      if (!other) return fail('Member not found.',404);
      await env.DB.prepare('INSERT OR IGNORE INTO community_blocks(blocker_id,blocked_id) VALUES(?,?)').bind(user.id,other.id).run();
      return result({ok:true});
    }
    if (method==='GET' && parts.join('/')==='content') {
      const premium=await hasPremium(env.DB,user.id);
      const rows=(await env.DB.prepare(`SELECT x.id,x.kind,x.title,x.body,x.url,x.starts_at,c.slug
        FROM community_content x LEFT JOIN community_channels c ON c.id=x.channel_id
        WHERE x.status='published' AND (c.id IS NULL OR (c.is_archived=0 AND (?=1 OR c.tier='free')))
        ORDER BY x.created_at DESC LIMIT 40`).bind(premium?1:0).all()).results||[];
      return result({content:rows});
    }
    return fail('Not found.',404);
  } catch (error) {
    if (error instanceof SyntaxError) return fail('Invalid JSON.');
    if (/^(Invalid|Enter|Write|Request too large|Unsupported|Please explain)/.test(error.message)) return fail(error.message);
    console.error('Community API error',error?.message); return fail('Request could not be completed.',500);
  }
}
