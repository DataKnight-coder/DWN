import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleCommunity } from '../server/communityApi.mjs';

function database() {
  const sqlite=new DatabaseSync(':memory:');
  for(const name of ['0001_crm.sql','0003_growth.sql','0004_offers.sql','0005_engagement.sql','0006_email_log.sql','0007_community.sql','0008_community_profile.sql','0009_community_admin_chat.sql'])
    sqlite.exec(readFileSync(new URL(`../migrations/${name}`,import.meta.url),'utf8'));
  const db={prepare(sql){let args=[];return{bind(...values){args=values;return this;},
    run(){const r=sqlite.prepare(sql).run(...args);return{meta:{changes:Number(r.changes)}};},
    first(){return sqlite.prepare(sql).get(...args)||null;},
    all(){return{results:sqlite.prepare(sql).all(...args)};}};}};
  return{sqlite,db};
}
function call(env,path,method='GET',body,cookie='',headers={}) {
  const url=`https://drhauwaphd.ca/api/community/${path}`;
  const request=new Request(url,{method,headers:{...(method==='GET'?{}:{Origin:'https://drhauwaphd.ca'}),
    ...(body&&!(body instanceof Uint8Array)?{'Content-Type':'application/json'}:{}),
    ...(cookie?{Cookie:cookie}:{}),...headers},
    body:body===undefined?undefined:body instanceof Uint8Array?body:JSON.stringify(body)});
  return handleCommunity({request,env},new URL(url).pathname.replace('/api/community/','').split('/'));
}

test('one-use email login, free and premium authorization, idempotent messages and expiry',async()=>{
  const {sqlite,db}=database();
  let sent;
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(_url,options)=>{sent=JSON.parse(options.body);return new Response('{}',{status:200});};
  try{
    const env={DB:db,RATE_LIMIT_SALT:'test',RESEND_API_KEY:'test',EMAIL_SENDING_ENABLED:'true'};
    const requested=await call(env,'auth/request','POST',{email:'ada@example.com',displayName:'Ada Test'});
    assert.equal(requested.status,200);
    assert.equal(sqlite.prepare('SELECT verified_at FROM community_users').get().verified_at,null);
    const token=sent.text.match(/#token=([0-9a-f]{64})/)[1];
    const consumed=await call(env,'auth/consume','POST',{token});
    assert.equal(consumed.status,200);
    assert.equal((await call(env,'auth/consume','POST',{token})).status,401);
    const cookie=consumed.headers.get('Set-Cookie').split(';')[0];
    assert.match(consumed.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Lax/);
    const me=await(await call(env,'me','GET',undefined,cookie)).json();
    assert.equal(me.user.email,'ada@example.com');assert.equal(me.premium,false);
    const free=await(await call(env,'channels','GET',undefined,cookie)).json();
    assert.equal(free.channels.length,3);assert.equal(free.premiumAvailable,true);
    assert.equal((await call(env,'channels/digital-income/messages','GET',undefined,cookie)).status,403);
    const clientId=crypto.randomUUID();
    assert.equal((await call(env,'channels/general/messages','POST',{body:'Hello community',clientId},cookie)).status,201);
    assert.equal((await call(env,'channels/general/messages','POST',{body:'Hello community',clientId},cookie)).status,200);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM community_messages').get().n,1);
    const searched=await(await call(env,'search?q=Hello','GET',undefined,cookie)).json();
    assert.equal(searched.results.length,1);
    const userId=me.user.id;
    const expiry=new Date(Date.now()+86400000).toISOString();
    sqlite.prepare(`INSERT INTO community_memberships(id,user_id,payment_reference,period_months,starts_at,expires_at,status,verified_by,verified_at)
      VALUES(?,?,?,?,?,?,?,?,?)`).run(crypto.randomUUID(),userId,'TEST-PAID-001',1,new Date(Date.now()-1000).toISOString(),expiry,'active','staff@example.com',new Date().toISOString());
    assert.equal((await call(env,'channels/digital-income/messages','GET',undefined,cookie)).status,200);
    sqlite.prepare('UPDATE community_memberships SET expires_at=? WHERE user_id=?').run(new Date(Date.now()-1000).toISOString(),userId);
    assert.equal((await call(env,'channels/digital-income/messages','GET',undefined,cookie)).status,403);
    assert.equal((await call(env,'channels/general/messages','GET',undefined,cookie)).status,200);
    assert.equal((await call(env,'channels/general/messages','POST',{body:'Bad origin',clientId:crypto.randomUUID()},cookie,{Origin:'https://evil.example'})).status,403);
    assert.equal((await call(env,'auth/logout','POST',{},cookie)).status,200);
    assert.equal((await call(env,'me','GET',undefined,cookie)).status,401);
  }finally{globalThis.fetch=originalFetch;sqlite.close();}
});

test('private attachment requires a posted message and channel entitlement',async()=>{
  const {sqlite,db}=database();
  const userId=crypto.randomUUID(),session='a'.repeat(64);
  const {tokenHash}=await import('../server/community.mjs');
  sqlite.prepare('INSERT INTO community_users(id,email,display_name,verified_at) VALUES(?,?,?,?)')
    .run(userId,'bee@example.com','Bee Member',new Date().toISOString());
  sqlite.prepare('INSERT INTO community_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)')
    .run(await tokenHash(session),userId,new Date(Date.now()+86400000).toISOString());
  const objects=new Map();const bucket={async put(key,bytes){objects.set(key,bytes);},
    async get(key){const value=objects.get(key);return value?{body:value}:null;},async delete(key){objects.delete(key);}};
  const env={DB:db,COMMUNITY_FILES:bucket};const cookie=`dwn_community_session=${session}`;
  const pdf=new Uint8Array([37,80,68,70,45,49,46,55,10,37,37,69,79,70]);
  const upload=await call(env,'channels/general/attachments','POST',pdf,cookie,{'Content-Type':'application/pdf','X-Filename':'guide.pdf'});
  assert.equal(upload.status,201);
  const {attachment}=await upload.json();
  assert.equal((await call(env,`attachments/${attachment.id}`,'GET',undefined,cookie)).status,403);
  const posted=await call(env,'channels/general/messages','POST',{body:'See file',clientId:crypto.randomUUID(),attachmentIds:[attachment.id]},cookie);
  assert.equal(posted.status,201);
  assert.equal((await call(env,`attachments/${attachment.id}`,'GET',undefined,cookie)).status,200);
  assert.equal((await call(env,'channels/digital-income/attachments','POST',pdf,cookie,{'Content-Type':'application/pdf'})).status,403);
  sqlite.close();
});

test('security check is only spent after the form passes validation',async()=>{
  const {db}=database();
  const calls=[];
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,options)=>{calls.push(String(url));
    if(String(url).includes('turnstile'))return new Response(JSON.stringify({success:false}),{status:200});
    return new Response('{}',{status:200});};
  try{
    const env={DB:db,TURNSTILE_SECRET:'test-secret'};
    let response=await call(env,'auth/request','POST',{email:'new@example.test',displayName:'',turnstileToken:'tok'});
    assert.equal(response.status,400);
    assert.equal(response.headers.get('X-Check-Used'),null,'missing name must not spend the check');
    assert.equal(calls.length,0,'Cloudflare must not be called before validation passes');
    response=await call(env,'auth/request','POST',{email:'new@example.test',displayName:'New Member'});
    assert.equal(response.status,400);
    assert.match((await response.json()).error,/Tick the security check/);
    response=await call(env,'auth/request','POST',{email:'new@example.test',displayName:'New Member',turnstileToken:'tok'});
    assert.equal(response.status,403);
    assert.equal(response.headers.get('X-Check-Used'),'1','a rejected check tells the page to reset the box');
  }finally{globalThis.fetch=originalFetch;}
});

test('photo-only messages, avatar choice and the welcome profile pop-up flag',async()=>{
  const {sqlite,db}=database();
  const userId=crypto.randomUUID(),session='c'.repeat(64);
  const {tokenHash}=await import('../server/community.mjs');
  sqlite.prepare('INSERT INTO community_users(id,email,display_name,verified_at) VALUES(?,?,?,?)')
    .run(userId,'cee@example.com','Cee Member',new Date().toISOString());
  sqlite.prepare('INSERT INTO community_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)')
    .run(await tokenHash(session),userId,new Date(Date.now()+86400000).toISOString());
  const objects=new Map();const bucket={async put(key,bytes){objects.set(key,bytes);},
    async get(key){const value=objects.get(key);return value?{body:value}:null;},async delete(key){objects.delete(key);}};
  const env={DB:db,COMMUNITY_FILES:bucket};const cookie=`dwn_community_session=${session}`;
  let me=await (await call(env,'me','GET',undefined,cookie)).json();
  assert.equal(me.user.onboarded,false);
  assert.equal((await call(env,'me','PATCH',{displayName:'Cee Member',bio:'Hi',avatar:'bad',interests:[]},cookie)).status,400);
  assert.equal((await call(env,'me','PATCH',{displayName:'Cee Member',bio:'Nurse in Calgary',avatar:'3:7',interests:['Real estate']},cookie)).status,200);
  me=await (await call(env,'me','GET',undefined,cookie)).json();
  assert.equal(me.user.onboarded,true);assert.equal(me.user.avatar,'3:7');
  assert.equal((await call(env,'channels/general/messages','POST',{body:'',clientId:crypto.randomUUID()},cookie)).status,400);
  const png=new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,0,0,0,0,0]);
  const upload=await (await call(env,'channels/general/attachments','POST',png,cookie,{'Content-Type':'image/png','X-Filename':'photo.png'})).json();
  const posted=await call(env,'channels/general/messages','POST',{body:'',clientId:crypto.randomUUID(),attachmentIds:[upload.attachment.id]},cookie);
  assert.equal(posted.status,201,'a photo can be sent without text');
  const list=await (await call(env,'channels/general/messages','GET',undefined,cookie)).json();
  const message=list.messages.at(-1);
  assert.equal(message.attachments[0].content_type,'image/png');
  assert.equal(message.author_avatar,'3:7');
  sqlite.close();
});

test('members message the admin team privately; only admins see the inbox and reply',async()=>{
  const {sqlite,db}=database();
  const {tokenHash}=await import('../server/community.mjs');
  async function person(email,name,session){const id=crypto.randomUUID();
    sqlite.prepare('INSERT INTO community_users(id,email,display_name,verified_at) VALUES(?,?,?,?)').run(id,email,name,new Date().toISOString());
    sqlite.prepare('INSERT INTO community_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(await tokenHash(session),id,new Date(Date.now()+86400000).toISOString());
    return {id,cookie:`dwn_community_session=${session}`};}
  const member=await person('mem@example.com','Mem Ber','1'.repeat(64));
  const other=await person('oth@example.com','Oth Er','2'.repeat(64));
  const admin=await person('boss@example.com','Boss Admin','3'.repeat(64));
  const env={DB:db,ADMIN_EMAILS:'boss@example.com'};
  const me=await (await call(env,'me','GET',undefined,admin.cookie)).json();
  assert.equal(me.user.role,'admin','ADMIN_EMAILS makes a community admin');
  assert.equal((await call(env,'admin-chat','POST',{body:'Hello admins, my premium is not showing',clientId:crypto.randomUUID()},member.cookie)).status,201);
  assert.equal((await call(env,'admin-inbox','GET',undefined,member.cookie)).status,403,'members cannot open the inbox');
  const otherView=await (await call(env,'admin-chat','GET',undefined,other.cookie)).json();
  assert.equal(otherView.messages.length,0,'another member cannot see the thread');
  let channels=await (await call(env,'channels','GET',undefined,admin.cookie)).json();
  assert.equal(channels.adminUnread,1);
  const inbox=await (await call(env,'admin-inbox','GET',undefined,admin.cookie)).json();
  assert.equal(inbox.threads[0].member_id,member.id);
  const thread=await (await call(env,`admin-inbox/${member.id}`,'GET',undefined,admin.cookie)).json();
  assert.equal(thread.messages.length,1);
  assert.equal((await call(env,`admin-inbox/${member.id}`,'POST',{body:'We are on it',clientId:crypto.randomUUID()},admin.cookie)).status,201);
  channels=await (await call(env,'channels','GET',undefined,member.cookie)).json();
  assert.equal(channels.adminUnread,1,'member sees the reply as unread');
  const mine=await (await call(env,'admin-chat','GET',undefined,member.cookie)).json();
  assert.equal(mine.messages.at(-1).author_role,'admin');
  const notes=await (await call(env,'notifications','GET',undefined,member.cookie)).json();
  assert.ok(notes.notifications.some(n=>n.kind==='admin_reply'));
  sqlite.close();
});

test('one sync request returns channels, unread counts and notifications',async()=>{
  const {sqlite,db}=database();
  const {tokenHash}=await import('../server/community.mjs');
  async function person(email,name,session){const id=crypto.randomUUID();
    sqlite.prepare('INSERT INTO community_users(id,email,display_name,verified_at) VALUES(?,?,?,?)').run(id,email,name,new Date().toISOString());
    sqlite.prepare('INSERT INTO community_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(await tokenHash(session),id,new Date(Date.now()+86400000).toISOString());
    return `dwn_community_session=${session}`;}
  const reader=await person('r@example.com','Rea Der','4'.repeat(64)), writer=await person('w@example.com','Wri Ter','5'.repeat(64));
  const env={DB:db};
  for(const text of ['one','two','three'])
    assert.equal((await call(env,'channels/general/messages','POST',{body:text,clientId:crypto.randomUUID()},writer)).status,201);
  let data=await (await call(env,'sync','GET',undefined,reader)).json();
  const general=data.channels.find(c=>c.slug==='general');
  assert.equal(general.unread,3);
  assert.equal(general.last.body,'three');
  assert.ok(Array.isArray(data.notifications));
  assert.equal((await call(env,'channels/general/read','POST',{},reader)).status,200);
  data=await (await call(env,'sync','GET',undefined,reader)).json();
  assert.equal(data.channels.find(c=>c.slug==='general').unread,0);
  const mine=await (await call(env,'sync','GET',undefined,writer)).json();
  assert.equal(mine.channels.find(c=>c.slug==='general').unread,0,'your own messages are never unread');
  sqlite.close();
});
