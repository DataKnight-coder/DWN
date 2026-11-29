import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import TurnstileField from './components/TurnstileField';
import './community.css';

type Member = { id:string; email:string; displayName:string; bio:string; interests:string[] };
type Channel = { id:string; slug:string; name:string; description:string; tier:'free'|'premium'; unread:number };
type Reaction = { emoji:string; n:number };
type Attachment = {id:string;filename:string;content_type:string;byte_size:number};
type Message = { id:string; author_id:string; author_name:string; parent_id:string|null; body:string; created_at:string; replies:number; reactions:Reaction[];attachments:Attachment[] };
type Notice = { id:string;kind:string;text:string;created_at:string;read_at:string|null;slug:string|null };
type Content = { id:string;kind:string;title:string;body:string;url:string|null;starts_at:string|null;slug:string|null };
const api = async <T,>(path:string, options:RequestInit={}):Promise<T> => {
  const response=await fetch(`/api/community/${path}`,{credentials:'same-origin',cache:'no-store',...options});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||`Request failed (${response.status})`);
  return data as T;
};
const send = <T,>(path:string,body:object,method='POST')=>api<T>(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const time = (value:string)=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});

function App(){
  const [member,setMember]=useState<Member|null>(null);const [premium,setPremium]=useState(false);
  const [loading,setLoading]=useState(true);const [notice,setNotice]=useState('');const [error,setError]=useState('');
  const [email,setEmail]=useState('');const [displayName,setDisplayName]=useState('');
  const [turnstileToken,setTurnstileToken]=useState('');const [resetNonce,setResetNonce]=useState(0);
  const [channels,setChannels]=useState<Channel[]>([]);const [channel,setChannel]=useState('');
  const [messages,setMessages]=useState<Message[]>([]);const [thread,setThread]=useState<Message|null>(null);
  const [replies,setReplies]=useState<Message[]>([]);const [draft,setDraft]=useState('');const [replyDraft,setReplyDraft]=useState('');
  const [file,setFile]=useState<File|null>(null);
  const [sidebar,setSidebar]=useState(false);const [panel,setPanel]=useState<'none'|'search'|'notifications'|'profile'>('none');
  const [query,setQuery]=useState('');const [searchResults,setSearchResults]=useState<Array<Message&{slug:string;channel_name:string}>>([]);
  const [notifications,setNotifications]=useState<Notice[]>([]);const [content,setContent]=useState<Content[]>([]);
  const [busy,setBusy]=useState(false);
  const needsCheck=Boolean(import.meta.env.VITE_TURNSTILE_SITE_KEY);
  const refreshMe=useCallback(async()=>{try{const data=await api<{user:Member;premium:boolean}>('me');setMember(data.user);setPremium(data.premium);}catch{setMember(null);}finally{setLoading(false);}},[]);
  useEffect(()=>{const hash=location.hash.match(/^#token=([0-9a-f]{64})$/);if(!hash){refreshMe();return;}
    history.replaceState(null,'',location.pathname+location.search);
    send<{ok:boolean}>('auth/consume',{token:hash[1]}).then(()=>{setNotice('Signed in successfully.');return refreshMe();})
      .catch(e=>{setError(e.message);setLoading(false);});},[refreshMe]);
  const refreshChannels=useCallback(async()=>{if(!member)return;const data=await api<{channels:Channel[];premium:boolean}>('channels');
    setChannels(data.channels);setPremium(data.premium);setChannel(current=>data.channels.some(c=>c.slug===current)?current:data.channels[0]?.slug||'');},[member]);
  const refreshMessages=useCallback(async()=>{if(!channel)return;const data=await api<{messages:Message[]}>('channels/'+encodeURIComponent(channel)+'/messages');setMessages(data.messages);},[channel]);
  const refreshNotices=useCallback(async()=>{if(!member)return;const [n,c]=await Promise.all([api<{notifications:Notice[]}>('notifications'),api<{content:Content[]}>('content')]);setNotifications(n.notifications);setContent(c.content);},[member]);
  useEffect(()=>{if(member){refreshChannels().catch(e=>setError(e.message));refreshNotices().catch(()=>{});}},[member,refreshChannels,refreshNotices]);
  useEffect(()=>{if(channel){refreshMessages().catch(e=>setError(e.message));send('channels/'+encodeURIComponent(channel)+'/read',{}).catch(()=>{});send('metrics',{kind:'channel_open',channel}).catch(()=>{});}},[channel,refreshMessages]);
  useEffect(()=>{if(!member)return;const timer=window.setInterval(()=>{if(document.visibilityState==='visible'){refreshChannels().catch(()=>{});refreshMessages().catch(()=>{});refreshNotices().catch(()=>{});}},15000);return()=>clearInterval(timer);},[member,refreshChannels,refreshMessages,refreshNotices]);
  useEffect(()=>{if(!member)return;const track=(event:MouseEvent)=>{
    if((event.target as HTMLElement).closest('a[href="https://selfany.com/thedwn"]'))
      send('metrics',{kind:'upgrade_click'}).catch(()=>{});
  };document.addEventListener('click',track);return()=>document.removeEventListener('click',track);},[member]);
  useEffect(()=>{if(!member||!channel)return;let closed=false;let socket:WebSocket|undefined;let retry:number|undefined;
    let delay=1000;let ping:number|undefined;
    const connect=()=>{if(closed)return;const scheme=location.protocol==='https:'?'wss:':'ws:';
      socket=new WebSocket(`${scheme}//${location.host}/api/community/channels/${encodeURIComponent(channel)}/live`);
      socket.onopen=()=>{delay=1000;ping=window.setInterval(()=>{if(socket?.readyState===WebSocket.OPEN)socket.send('ping');},30000);};
      socket.onmessage=event=>{if(event.data==='pong')return;try{const data=JSON.parse(event.data);if(data.type==='changed'){refreshMessages().catch(()=>{});refreshChannels().catch(()=>{});}}catch{/* Ignore invalid relay events. */}};
      socket.onclose=()=>{if(ping)clearInterval(ping);if(!closed){retry=window.setTimeout(connect,delay);delay=Math.min(delay*2,30000);}};
    };connect();return()=>{closed=true;if(retry)clearTimeout(retry);if(ping)clearInterval(ping);socket?.close();};
  },[member,channel,refreshMessages,refreshChannels]);
  useEffect(()=>{if(!thread)return;api<{messages:Message[]}>('channels/'+encodeURIComponent(channel)+'/messages?parent='+thread.id).then(d=>setReplies(d.messages)).catch(e=>setError(e.message));},[thread,channel]);
  async function signIn(e:React.FormEvent){e.preventDefault();if(needsCheck&&!turnstileToken){setError('Tick the security check box first.');return;}
    setBusy(true);setError('');setNotice('');const website=new FormData(e.currentTarget as HTMLFormElement).get('website');
    // The Cloudflare token works once. Keep it when the server rejected the form before using it
    // (for example a missing display name), so the visitor only fixes the field instead of re-ticking the box.
    let reset=true;
    try{const response=await fetch('/api/community/auth/request',{method:'POST',credentials:'same-origin',cache:'no-store',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({email,displayName,turnstileToken,website})});
      const data=await response.json().catch(()=>({}));
      if(response.ok)setNotice(data.message);
      else{setError(data.error||`Request failed (${response.status})`);reset=response.headers.get('X-Check-Used')==='1'||response.status>=500;}
    }catch{setError('Network problem. Please try again.');}
    finally{setBusy(false);if(reset){setTurnstileToken('');setResetNonce(n=>n+1);}}}
  async function post(body:string,parentId?:string){if(!body.trim())return;setBusy(true);setError('');try{
      const attachmentIds:string[]=[];
      if(file&&!parentId){const response=await fetch('/api/community/channels/'+encodeURIComponent(channel)+'/attachments',{
        method:'POST',credentials:'same-origin',headers:{'Content-Type':file.type,'X-Filename':file.name},body:file});
        const upload=await response.json();if(!response.ok)throw new Error(upload.error||'Upload failed.');attachmentIds.push(upload.attachment.id);}
      await send('channels/'+encodeURIComponent(channel)+'/messages',{body,clientId:crypto.randomUUID(),parentId,attachmentIds});setFile(null);
      if(parentId){setReplyDraft('');const d=await api<{messages:Message[]}>('channels/'+encodeURIComponent(channel)+'/messages?parent='+parentId);setReplies(d.messages);}else{setDraft('');await refreshMessages();}
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function react(message:Message,emoji:string){try{await send('messages/'+message.id+'/react',{emoji});await refreshMessages();if(thread){const d=await api<{messages:Message[]}>('channels/'+encodeURIComponent(channel)+'/messages?parent='+thread.id);setReplies(d.messages);}}catch(e){setError((e as Error).message);}}
  async function report(message:Message){const reason=prompt('Please explain the concern (at least 8 characters):');if(!reason)return;try{await send('messages/'+message.id+'/report',{reason});setNotice('Report sent to the moderation team.');}catch(e){setError((e as Error).message);}}
  async function search(){try{const d=await api<{results:Array<Message&{slug:string;channel_name:string}>}>('search?q='+encodeURIComponent(query));setSearchResults(d.results);}catch(e){setError((e as Error).message);}}
  async function logout(){await send('auth/logout',{});setMember(null);setChannels([]);setMessages([]);}
  function MessageView({message}:{message:Message}){return <article className="message"><div className="avatar" aria-hidden="true">{message.author_name[0]?.toUpperCase()}</div><div className="message-content"><div className="message-head"><strong>{message.author_name}</strong><time dateTime={message.created_at}>{time(message.created_at)}</time></div><p>{message.body}</p>{message.attachments?.map(a=><p key={a.id}><a href={'/api/community/attachments/'+a.id} download>{a.filename} ({Math.ceil(a.byte_size/1024)} KB)</a></p>)}<div className="actions">{message.reactions.map(r=><button key={r.emoji} onClick={()=>react(message,r.emoji)} aria-label={`React ${r.emoji}`}>{r.emoji} {r.n}</button>)}{['👍','❤️','👏'].filter(e=>!message.reactions.some(r=>r.emoji===e)).map(e=><button key={e} onClick={()=>react(message,e)} aria-label={`React ${e}`}>{e}</button>)}{!message.parent_id&&<button onClick={()=>setThread(message)}>Reply{message.replies?` · ${message.replies}`:''}</button>}<button onClick={()=>report(message)}>Report</button></div></div></article>}
  if(loading)return <div className="auth"><div className="auth-card">Opening DWN community…</div></div>;
  if(!member)return <main className="auth"><div className="auth-card"><a href="/">← Dr. Hauwa</a><p className="muted">DIASPORA WEALTH NETWORK</p><h1>Find your people. Build your next chapter.</h1><p>Join free conversations with immigrants, entrepreneurs and professionals. DWN members also access exclusive channels.</p>{notice&&<p className="notice" role="status">{notice}</p>}{error&&<p className="notice error" role="alert">{error}</p>}<form onSubmit={signIn}><label>Email address<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} /></label><label>Display name (needed the first time you join)<input type="text" minLength={2} maxLength={60} autoComplete="name" value={displayName} onChange={e=>setDisplayName(e.target.value)} /></label><label className="sr-only">Website<input name="website" tabIndex={-1} autoComplete="off" /></label><TurnstileField onToken={setTurnstileToken} resetNonce={resetNonce}/><button className="primary" disabled={busy||(needsCheck&&!turnstileToken)}>Email me a sign-in link</button>{needsCheck&&!turnstileToken&&<p className="muted">Tick the security check box above to continue.</p>}</form><p className="muted">No password needed. Your link is valid for 15 minutes. Joining the community does not opt you in to marketing email.</p><p><a href="/privacy-policy/">Privacy policy</a> · <a href="/terms/">Community terms</a></p></div></main>;
  const selected=channels.find(c=>c.slug===channel);
  return <><a href="#conversation" className="skip">Skip to messages</a><div className="shell"><aside className={'sidebar '+(sidebar?'open':'')} aria-label="Community channels"><a className="brand" href="/">DR. HAUWA <span>✦</span></a><strong>DWN Community</strong><h2>Channels</h2>{channels.filter(c=>c.tier==='free').map(c=><button key={c.id} className={'channel '+(channel===c.slug?'active':'')} onClick={()=>{setChannel(c.slug);setSidebar(false);setThread(null);}}> <span># {c.name}</span>{c.unread>0&&<small>{c.unread}</small>}</button>)}<h2>DWN Premium</h2>{channels.filter(c=>c.tier==='premium').map(c=><button key={c.id} className={'channel '+(channel===c.slug?'active':'')} onClick={()=>{setChannel(c.slug);setSidebar(false);setThread(null);}}><span>✦ {c.name}</span>{c.unread>0&&<small>{c.unread}</small>}</button>)}{!premium&&<a className="channel" href="https://selfany.com/thedwn" target="_blank" rel="noreferrer" data-offer-id="dwn-membership" data-cta="community_upgrade">🔒 Explore DWN membership ↗</a>}<div className="side-bottom"><a href="/">Website home</a><a href="/privacy-policy/">Privacy</a><button className="channel" onClick={logout}>Sign out</button></div></aside><main className="main" id="conversation"><header className="top"><button className="mobile-toggle" onClick={()=>setSidebar(!sidebar)} aria-label="Toggle channels">☰</button><h1># {selected?.name||'Community'}</h1><button onClick={()=>setPanel('search')}>Search</button><button onClick={()=>setPanel('notifications')} aria-label="Notifications">🔔{notifications.filter(n=>!n.read_at).length||''}</button><button onClick={()=>setPanel('profile')} aria-label="Profile">{member.displayName[0]?.toUpperCase()}</button></header>{error&&<p className="notice error" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}<div className="conversation"><div className="intro"><strong>{selected?.name}</strong><p>{selected?.description}</p></div>{messages.length?messages.map(m=><MessageView key={m.id} message={m}/>):<p className="empty">No messages yet. Start the conversation.</p>}</div><form className="composer" onSubmit={e=>{e.preventDefault();post(draft);}}><label htmlFor="message-input" className="sr-only">Message {selected?.name}</label><textarea id="message-input" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={4000} placeholder={`Message #${selected?.name||'community'}`} /><div className="composer-row"><label>Attach image or PDF (5 MB max)<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setFile(e.target.files?.[0]||null)}/></label><small>Be respectful. Share knowledge, not guarantees.</small><button disabled={busy||!draft.trim()}>Send</button></div></form></main><aside className="right"><h2>What’s happening</h2>{content.length?content.slice(0,6).map(c=><article key={c.id} className="card"><strong>{c.title}</strong><small> · {c.kind}</small><p>{c.body}</p>{c.url&&<a href={c.url} target="_blank" rel="noreferrer">Open resource ↗</a>}</article>):<p className="muted">Announcements and resources will appear here.</p>}{!premium&&<div className="upgrade"><h2>Go further with DWN</h2><p>Explore the membership and its exclusive discussions. Access activates after payment is verified.</p><a href="https://selfany.com/thedwn" target="_blank" rel="noreferrer">Explore membership ↗</a></div>}</aside></div>{thread&&<div className="dialog-backdrop" role="presentation" onClick={()=>setThread(null)}><div className="dialog" role="dialog" aria-modal="true" aria-label="Thread replies" onClick={e=>e.stopPropagation()}><header><h2>Thread</h2><button aria-label="Close thread" onClick={()=>setThread(null)}>×</button></header><MessageView message={thread}/>{replies.map(r=><MessageView key={r.id} message={r}/>)}<form className="composer" onSubmit={e=>{e.preventDefault();post(replyDraft,thread.id);}}><label>Reply<textarea value={replyDraft} onChange={e=>setReplyDraft(e.target.value)} maxLength={4000}/></label><button disabled={busy||!replyDraft.trim()}>Reply</button></form></div></div>}{panel!=='none'&&<div className="dialog-backdrop" role="presentation" onClick={()=>setPanel('none')}><div className="dialog" role="dialog" aria-modal="true" aria-label={panel} onClick={e=>e.stopPropagation()}><header><h2>{panel==='search'?'Search community':panel==='notifications'?'Notifications':'Your profile'}</h2><button aria-label="Close" onClick={()=>setPanel('none')}>×</button></header>{panel==='search'&&<><form className="search" onSubmit={e=>{e.preventDefault();search();}}><label>Search messages<input value={query} onChange={e=>setQuery(e.target.value)} minLength={2}/></label><button className="primary">Search</button></form><div className="search-results">{searchResults.map(r=><button key={r.id} onClick={()=>{setChannel(r.slug);setPanel('none');}}><strong>#{r.channel_name} · {r.author_name}</strong><p>{r.body}</p></button>)}</div></>}{panel==='notifications'&&notifications.map(n=><article key={n.id} className="card"><strong>{n.kind}</strong><p>{n.text}</p><small>{time(n.created_at)}</small>{!n.read_at&&<button onClick={async()=>{await send('notifications/'+n.id+'/read',{});refreshNotices();}}>Mark read</button>}{n.slug&&<button onClick={()=>{setChannel(n.slug!);setPanel('none');}}>Open channel</button>}</article>)}{panel==='profile'&&<form className="profile" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const data=new FormData(form);try{await send('me',{displayName:data.get('displayName'),bio:data.get('bio'),interests:String(data.get('interests')||'').split(',').map(s=>s.trim()).filter(Boolean)},'PATCH');setNotice('Profile saved.');setPanel('none');refreshMe();}catch(err){setError((err as Error).message);}}}><p>{member.email}</p><label>Display name<input name="displayName" defaultValue={member.displayName} maxLength={60}/></label><label>About you<textarea name="bio" defaultValue={member.bio} maxLength={240}/></label><label>Interests (comma separated)<input name="interests" defaultValue={member.interests.join(', ')} /></label><button className="primary">Save profile</button></form>}</div></div>}</>;
}
createRoot(document.getElementById('community-root')!).render(<App/>);
