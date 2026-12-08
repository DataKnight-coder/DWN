import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import TurnstileField from './components/TurnstileField';
import offers from '../content/offers.json';
import pricing from '../content/pricing.json';
import { guessCurrency } from './components/Pricing';
import { NEXT_TRAINING, NEXT_TRAINING_TIMES } from './config/training';
import { CONTACT_EMAIL } from './config/contact';
import './community.css';

/* Layout: WhatsApp for chats and the chat list, Slack for the desktop sidebar and threads,
   Skool for the Home tab, Discord for private messages with the admin team. */

type Role = 'admin' | 'member';
type Member = { id:string; email:string; displayName:string; bio:string; interests:string[]; avatar:string; onboarded:boolean; role:Role };
type Preview = { body:string; author:string; at:string; files:number } | null;
type Channel = { id:string; slug:string; name:string; description:string; tier:'free'|'premium'; unread:number; last:Preview };
type Locked = { slug:string; name:string; description:string };
type Reaction = { emoji:string; n:number };
type Attachment = { id:string; filename:string; content_type:string; byte_size:number };
type Message = { id:string; author_id:string; author_name:string; author_avatar?:string; author_role?:Role; author_bio?:string;
  parent_id?:string|null; body:string; created_at:string; replies?:number; reactions?:Reaction[]; attachments?:Attachment[] };
type Notice = { id:string; kind:string; text:string; created_at:string; read_at:string|null; slug:string|null };
type Thread = { member_id:string; display_name:string; avatar:string; email:string; last_body:string; last_at:string; last_role:Role; unread:number };
type Tab = 'home' | 'chats' | 'admins' | 'activity' | 'you';

const offer = (id:string) => offers.find(o => o.id === id)!;
const MEMBERSHIP = offer('dwn-membership').url;
const TRAINING = offer('monetization-masterclass').url;
const AWN = offer('african-wealth-network').url;

/* Compact plan list (WhatsApp-style rows) with currency tabs, shared by the locked-channel sheet and Home. */
type Code = 'USD' | 'GBP' | 'EUR' | 'CAD';
function Plans({ placement }:{ placement:string }) {
  const [code, setCode] = useState<Code>('USD');
  useEffect(() => setCode(guessCurrency()), []);
  const symbol = pricing.currencies.find(c => c.code === code)!.symbol;
  const choose = (next:Code) => { setCode(next); try { localStorage.setItem('dwn-currency', next); } catch { /* optional */ } };
  return <div className="plans">
    <div className="currency" role="tablist" aria-label="Currency">{pricing.currencies.map(c =>
      <button key={c.code} role="tab" aria-selected={code === c.code} onClick={() => choose(c.code as Code)}>{c.label}</button>)}</div>
    {pricing.plans.map(p => {
      const monthly = p.perMonth?.[code as keyof typeof p.perMonth];
      return <a key={p.id} className={'plan-row' + (p.featured ? ' featured' : '')} href={pricing.checkout} target="_blank" rel="noreferrer"
        data-offer-id="dwn-membership" data-cta={`${placement}_${p.id}_${code}`}>
        <span className="row-text"><strong>{p.name}{p.badge && <em>{p.badge}</em>}</strong>
          <small>{monthly ? `About ${symbol}${monthly} a month, billed yearly` : p.billing} · {p.hint}</small></span>
        <b>{symbol}{p.prices[code]}<small>{p.per === 'once' ? ' once' : p.per}</small></b>
      </a>;
    })}
    <a className="btn primary wide" href={pricing.checkout} target="_blank" rel="noreferrer" data-offer-id="dwn-membership" data-cta={`${placement}_cta`}>{pricing.cta}</a>
  </div>;
}
const FREE_GUIDE = offer('free-guide').url;
const REACTIONS = ['👍', '❤️', '👏', '🎉', '💡', '🙌'];

const api = async <T,>(path:string, options:RequestInit={}):Promise<T> => {
  const response = await fetch(`/api/community/${path}`, { credentials:'same-origin', cache:'no-store', ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data as T;
};
const send = <T,>(path:string, body:object, method='POST') =>
  api<T>(path, { method, headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) });

/* ---------- Time helpers ---------- */
const clock = (v:string) => new Date(v).toLocaleTimeString(undefined, { hour:'numeric', minute:'2-digit' });
function dayLabel(v:string) {
  const d = new Date(v), today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday:'short', day:'numeric', month:'short' });
}
function listTime(v?:string) {
  if (!v) return '';
  const d = new Date(v);
  return d.toDateString() === new Date().toDateString() ? clock(v) : dayLabel(v);
}

/* ---------- Icons: one small hand-drawn set, 24px grid, 1.8 stroke ---------- */
const ICONS:Record<string, React.ReactNode> = {
  home: <path d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4.2v-5.8H9.2v5.8H5A1.5 1.5 0 0 1 3.5 19z"/>,
  chat: <path d="M12 3.6c4.9 0 8.6 3.3 8.6 7.6s-3.7 7.6-8.6 7.6c-1 0-2-.1-2.9-.4L4.4 20l1.1-3.5C4.2 15.1 3.4 13.3 3.4 11.2 3.4 6.9 7.1 3.6 12 3.6z"/>,
  shield: <path d="M12 3.2 19.5 6v5.3c0 4.6-3.1 8.2-7.5 9.5-4.4-1.3-7.5-4.9-7.5-9.5V6z"/>,
  bell: <><path d="M6.2 9.6a5.8 5.8 0 0 1 11.6 0c0 4.6 1.9 6.6 1.9 6.6H4.3s1.9-2 1.9-6.6z"/><path d="M10 19.6a2.1 2.1 0 0 0 4 0"/></>,
  user: <><circle cx="12" cy="8.2" r="4"/><path d="M4.5 20.5c.6-3.8 3.7-6.3 7.5-6.3s6.9 2.5 7.5 6.3"/></>,
  search: <><circle cx="10.8" cy="10.8" r="6.6"/><path d="m20 20-4.4-4.4"/></>,
  back: <path d="M15 4.5 7.5 12l7.5 7.5"/>,
  chevron: <path d="m9 5 7 7-7 7"/>,
  clip: <path d="m19.6 11.4-7.9 7.9a5 5 0 0 1-7-7l8.3-8.4a3.3 3.3 0 0 1 4.7 4.7l-8.2 8.2a1.6 1.6 0 0 1-2.3-2.3l7.4-7.4"/>,
  send: <path d="M4.2 11.6 19.6 4.6c.5-.2 1 .3.8.8l-7 15.4c-.2.5-1 .5-1.1-.1L11 13.1 3.8 11.6c-.5-.1-.6-.9-.1-1z" />,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.3 10.5V8a3.7 3.7 0 0 1 7.4 0v2.5"/></>,
  pin: <><path d="M9.2 3.5h5.6l-.9 5.6 3.6 3.7H6.5l3.6-3.7z"/><path d="M12 12.8v7.7"/></>,
  close: <path d="M6 6l12 12M18 6 6 18"/>,
  check: <path d="m5 12.5 4.4 4.4L19 7.3"/>,
  reply: <><path d="M9.5 14.5 4.5 9.5l5-5"/><path d="M4.5 9.5h9.8a5.2 5.2 0 0 1 5.2 5.2v4.8"/></>,
  flag: <path d="M5.5 21V4h11.5l-2.2 4.2L17 12.5H5.5"/>,
  copy: <><rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V5.5a1.5 1.5 0 0 0-1.5-1.5H5.5A1.5 1.5 0 0 0 4 5.5V14a1.5 1.5 0 0 0 1.5 1.5h3"/></>,
  out: <><path d="M14.5 4h3.5a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1-1.5 1.5h-3.5"/><path d="M10 16.5 14.5 12 10 7.5M14.5 12H3.5"/></>,
  edit: <path d="M4 20h4.2L19.5 8.7a2.1 2.1 0 0 0-3-3L5.2 17z"/>,
  external: <><path d="M13.5 4.5h6v6M19.5 4.5l-8.5 8.5"/><path d="M17.5 13.8V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V8A1.5 1.5 0 0 1 5 6.5h5.2"/></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></>,
  doc: <><path d="M7 3.5h7l4.5 4.5v12.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13.8 3.5V8h4.7"/></>,
  globe: <><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.3 3.5 5.1 3.5 8.5s-1.1 6.2-3.5 8.5c-2.4-2.3-3.5-5.1-3.5-8.5S9.6 5.8 12 3.5z"/></>,
  star: <path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
};
function Icon({ name, size = 22, filled = false, label }:{ name:string; size?:number; filled?:boolean; label?:string }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor"
    strokeWidth={filled ? 1.2 : 1.8} strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined}
    aria-label={label} aria-hidden={label ? undefined : true}>{ICONS[name]}</svg>;
}

/* ---------- Avatars: flat colour + initials, chosen by the member ---------- */
const COLOURS = ['#0E3328', '#2F6B4F', '#1F5C7A', '#6A3D7A', '#9A4A2B', '#7A6420', '#3D4A8C', '#8C3B4F', '#2E5E5A', '#4A4A44'];
function initials(name:string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}
function colourIndex(name:string, code?:string) {
  if (code && /^[0-9]:/.test(code)) return Number(code[0]);
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % COLOURS.length;
}
function Avatar({ name, code, size = 40 }:{ name:string; code?:string; size?:number }) {
  return <span className="avatar" aria-hidden="true" style={{ width:size, height:size, fontSize:size * 0.38, background:COLOURS[colourIndex(name, code)] }}>{initials(name)}</span>;
}
function AdminBadge() { return <span className="admin-badge"><Icon name="shield" size={12} filled/>Admin</span>; }

/* ---------- Shared content ---------- */
const LETTER = [
  'Welcome to the DWN community. I am so glad you are here.',
  'I started in Canada working in a Walmart freezer, even though I had a PhD. I thought a job was the whole plan. I had to figure out careers, business and property the hard way, often with no one to ask. I built this space so that you do not have to do it alone.',
  'Ask questions, share what you are learning and meet immigrants, diaspora professionals and entrepreneurs who are building their next chapter too. I teach what I have learned and what official sources say. No hype, and nobody here will promise you results.',
  'Start by introducing yourself in Welcome: where you are, what you do, and one thing you want to build this year.',
];
const PINS:Record<string,string> = {
  welcome: 'Introduce yourself: where you are, what you do, and one thing you want to build this year.',
  general: 'Ask questions, share what you are learning and help each other. Share knowledge, not guarantees.',
  opportunities: 'Share opportunities you have checked yourself, with the official link and who it is for. No spam.',
  'digital-income': 'Share what you are testing, what worked, what did not, and the official rules you found.',
  'ai-business': 'Share prompts, tools and workflows. Check platform terms before you rely on them.',
  'real-estate': 'Rules differ by province, state and country. Confirm with official sources and licensed professionals.',
};
const FAQ:[string,string][] = [
  ['What is the DWN community?', 'A private space by Dr. Hauwa for immigrants, diaspora professionals and entrepreneurs to ask questions, share what they are learning and connect. Free channels are open to everyone who signs in. DWN members also get members-only channels.'],
  ['Is it free?', 'Yes. Welcome, General and Opportunities are free. Digital Income, AI & Business and Real Estate are part of DWN membership: $27 a month, $197 a year or $497 once for lifetime access (also in £, € and CA$). Join on Selfany.'],
  ['How do I sign in?', 'There is no password. Enter your email and we send a one-time sign-in link that works for 15 minutes. You stay signed in on that device for up to 30 days.'],
  ['How do I contact an admin?', 'Open the Admins tab. It is a private chat: only you and the admin team can read it. Admins have a green Admin label everywhere in the community.'],
  ['I paid for DWN. When do members-only channels open?', 'They open after the team confirms your payment. Sign in with the same email you used on Selfany. If they have not opened, message the admins.'],
  ['Can I share photos and files?', 'Yes. Tap the paperclip to add a JPEG, PNG, WebP or PDF up to 5 MB. Only people who can see that channel can open it.'],
  ['Who can see my posts and profile?', 'Only signed-in members. The community is hidden from search engines, and members-only channels are visible to DWN members only.'],
  ['Will I get marketing emails?', 'No. We only email you sign-in links and account messages. Marketing emails need your separate consent.'],
  ['What are the rules?', 'Be respectful. Share knowledge, not guarantees. No spam, selling in messages or sharing other people’s personal information. Tap a message and choose Report if something worries you.'],
  ['Does the community guarantee income or a job?', 'No. Education and community can support your decisions, but results depend on your situation and effort.'],
  ['How do I delete my account?', `Message the admins or email ${CONTACT_EMAIL} from the address you signed in with.`],
];

function Faq() {
  return <div className="faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}<Icon name="plus" size={18}/></summary><p>{a}</p></details>)}</div>;
}

/* ---------- Website chrome ---------- */
function SiteHeader({ premium }:{ premium?:boolean }) {
  const [open, setOpen] = useState(false);
  return <header className="site-header">
    <a className="wordmark" href="/">DR. HAUWA</a>
    <nav aria-label="Website" className={open ? 'open' : ''}>
      <a href="/about/">About</a><a href="/opportunities/">Opportunities</a><a href="/diaspora-wealth-network/">DWN</a>
      <a href="/ai-training/">AI training</a><a href="/community/" aria-current="page">Community</a><a href="/blog/">Blog</a>
    </nav>
    {!premium && <a className="header-cta" href={MEMBERSHIP} target="_blank" rel="noreferrer" data-offer-id="dwn-membership" data-cta="community_header_membership">Become a member</a>}
    <button className="menu-button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Menu'}</button>
  </header>;
}
function SiteFooter() {
  return <footer className="site-footer">
    <div><strong>DR. HAUWA</strong><p>Career, business and wealth education for immigrants and diaspora professionals.</p></div>
    <nav aria-label="Footer">
      <a href="/">Home</a><a href="/about/">About</a><a href="/opportunities/">Opportunities</a><a href="/ai-training/">AI training</a>
      <a href="/diaspora-wealth-network/">DWN membership</a><a href="/blog/">Guides</a><a href="/privacy-policy/">Privacy</a><a href="/terms/">Terms</a>
      <a href="/disclaimer/">Disclaimer</a>
      {pricing.socials.map(x => <a key={x.id} href={x.url} target="_blank" rel="noreferrer">{x.name}</a>)}
    </nav>
    <p>© {new Date().getFullYear()} Dr. Hauwa · {CONTACT_EMAIL}</p>
  </footer>;
}

/* ---------- Profile sheet (first visit and edit) ---------- */
const INTERESTS = ['Careers', 'AI training', 'Digital income', 'Business', 'Real estate', 'Cybersecurity', 'Credit and money', 'Networking'];
function ProfileSheet({ member, first, onDone, onClose }:{ member:Member; first:boolean; onDone:(msg:string)=>void; onClose:()=>void }) {
  const [name, setName] = useState(member.displayName);
  const [bio, setBio] = useState(member.bio);
  const [colour, setColour] = useState(colourIndex(member.displayName, member.avatar));
  const [interests, setInterests] = useState<string[]>(member.interests);
  const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const toggle = (v:string) => setInterests(l => l.includes(v) ? l.filter(x => x !== v) : l.length < 5 ? [...l, v] : l);
  async function save(e:React.FormEvent) {
    e.preventDefault(); setSaving(true); setError('');
    try { await send('me', { displayName:name, bio, avatar:`${colour}:i`, interests }, 'PATCH'); onDone(first ? 'Profile ready. Welcome in.' : 'Profile saved'); }
    catch (err) { setError((err as Error).message); } finally { setSaving(false); }
  }
  return <Sheet title={first ? 'Set up your profile' : 'Edit profile'} onClose={onClose}>
    <form className="profile-form" onSubmit={save}>
      {first && <p className="sheet-intro">Members see this next to your messages. You can change it any time.</p>}
      <div className="profile-preview"><Avatar name={name || member.displayName} code={`${colour}:i`} size={72}/>
        <div><strong>{name || 'Your name'}</strong><span>{bio || 'Short bio'}</span></div></div>
      <div className="field"><span className="label">Avatar colour</span><div className="swatches">
        {COLOURS.map((c, i) => <button type="button" key={c} style={{ background:c }} aria-label={`Colour ${i + 1}`} aria-pressed={colour === i} onClick={() => setColour(i)}>
          {colour === i && <Icon name="check" size={16}/>}</button>)}</div></div>
      <label className="field"><span className="label">Display name</span><input value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={60} required/></label>
      <label className="field"><span className="label">Short bio <small>{bio.length}/240</small></span>
        <textarea value={bio} onChange={e => setBio(e.target.value)} maxLength={240} rows={3} placeholder="Nurse in Calgary, learning real estate and building a side business"/></label>
      <div className="field"><span className="label">Interests <small>up to 5</small></span><div className="chips">
        {INTERESTS.map(v => <button type="button" key={v} aria-pressed={interests.includes(v)} onClick={() => toggle(v)}>{v}</button>)}</div></div>
      {error && <p className="inline-error" role="alert">{error}</p>}
      <div className="sheet-actions">
        <button type="button" className="btn ghost" onClick={onClose}>{first ? 'Later' : 'Cancel'}</button>
        <button className="btn primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  </Sheet>;
}

/* Bottom sheet on phones, centred dialog on desktop. */
function Sheet({ title, onClose, children }:{ title:string; onClose:()=>void; children:React.ReactNode }) {
  useEffect(() => { const k = (e:KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return <div className="scrim" onClick={onClose}>
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
      <div className="sheet-handle" aria-hidden="true"/>
      <header><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close"/></button></header>
      {children}
    </div>
  </div>;
}

/* ---------- Chat building blocks ---------- */
type BubbleProps = { m:Message; mine:boolean; first:boolean; onOpen?:(m:Message)=>void; onImage:(a:Attachment)=>void; onThread?:(m:Message)=>void };
function Bubble({ m, mine, first, onOpen, onImage, onThread }:BubbleProps) {
  const admin = m.author_role === 'admin';
  return <div className={'msg' + (mine ? ' mine' : '') + (first ? ' first' : '')}>
    {!mine && <div className="msg-avatar">{first && <Avatar name={m.author_name} code={m.author_avatar} size={32}/>}</div>}
    <div className="msg-col">
      <div className={'bubble' + (admin && !mine ? ' admin' : '')} role={onOpen ? 'button' : undefined} tabIndex={onOpen ? 0 : undefined}
        onClick={() => onOpen?.(m)} onKeyDown={e => { if (onOpen && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen(m); } }}>
        {!mine && first && <div className="msg-author" style={{ color:COLOURS[colourIndex(m.author_name, m.author_avatar)] }}>{m.author_name}{admin && <AdminBadge/>}</div>}
        {m.attachments?.map(a => a.content_type.startsWith('image/')
          ? <button type="button" key={a.id} className="photo" onClick={e => { e.stopPropagation(); onImage(a); }} aria-label={`Open photo ${a.filename}`}>
              <img src={'/api/community/attachments/' + a.id} alt={a.filename} loading="lazy"/></button>
          : <a key={a.id} className="file" href={'/api/community/attachments/' + a.id} download onClick={e => e.stopPropagation()}>
              <Icon name="doc"/><span>{a.filename}<small>{Math.ceil(a.byte_size / 1024)} KB · PDF</small></span></a>)}
        {m.body && <p>{m.body}</p>}
        <time dateTime={m.created_at}>{clock(m.created_at)}</time>
      </div>
      {(m.reactions?.length || 0) > 0 && <div className="reactions">{m.reactions!.map(r => <span key={r.emoji}>{r.emoji} {r.n}</span>)}</div>}
      {onThread && !!m.replies && <button className="thread-link" onClick={() => onThread(m)}>{m.replies} {m.replies === 1 ? 'reply' : 'replies'}</button>}
    </div>
  </div>;
}

function MessageList({ messages, me, onOpen, onImage, onThread, empty }:{ messages:Message[]; me:string; onOpen?:(m:Message)=>void; onImage:(a:Attachment)=>void; onThread?:(m:Message)=>void; empty:React.ReactNode }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block:'end' }); }, [messages.length]);
  if (!messages.length) return <div className="chat-empty">{empty}</div>;
  const out:React.ReactNode[] = [];
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    if (!prev || dayLabel(prev.created_at) !== dayLabel(m.created_at)) out.push(<div className="day" key={'d' + m.id}><span>{dayLabel(m.created_at)}</span></div>);
    const first = !prev || prev.author_id !== m.author_id || dayLabel(prev.created_at) !== dayLabel(m.created_at)
      || new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() > 5 * 60000;
    out.push(<Bubble key={m.id} m={m} mine={m.author_id === me} first={first} onOpen={onOpen} onImage={onImage} onThread={onThread}/>);
  });
  return <div className="messages">{out}<div ref={end}/></div>;
}

// Phone photos are often 3–8 MB. Resize to 1600px on the long side and re-encode as JPEG
// so they upload in a second and load quickly for everyone. Small images are left alone.
async function shrink(file:File):Promise<File> {
  if (file.size < 400 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob|null>(r => canvas.toBlob(r, 'image/jpeg', 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/.[^.]+$/, '') + '.jpg', { type:'image/jpeg' });
  } catch { return file; }
}

function Composer({ placeholder, onSend, allowFiles, busy }:{ placeholder:string; onSend:(text:string, file:File|null)=>Promise<boolean>; allowFiles:boolean; busy:boolean }) {
  const [text, setText] = useState(''); const [file, setFile] = useState<File|null>(null); const [preview, setPreview] = useState('');
  const [error, setError] = useState(''); const input = useRef<HTMLInputElement>(null); const area = useRef<HTMLTextAreaElement>(null);
  const desktop = useMemo(() => typeof matchMedia !== 'undefined' && matchMedia('(pointer: fine)').matches, []);
  useEffect(() => { if (!file || !file.type.startsWith('image/')) { setPreview(''); return; } const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);
  useEffect(() => { const a = area.current; if (a) { a.style.height = 'auto'; a.style.height = Math.min(a.scrollHeight, 140) + 'px'; } }, [text]);
  async function pick(f:File|null) {
    setError('');
    if (!f) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(f.type)) { setError('Only JPEG, PNG, WebP and PDF files can be shared.'); return; }
    const ready = f.type.startsWith('image/') ? await shrink(f) : f;
    if (ready.size > 5 * 1024 * 1024) { setError('That file is over 5 MB.'); return; }
    setFile(ready);
  }
  function clear() { setFile(null); if (input.current) input.current.value = ''; }
  async function submit() {
    if (busy || (!text.trim() && !file)) return;
    if (await onSend(text, file)) { setText(''); clear(); }
  }
  return <div className="composer">
    {error && <p className="inline-error">{error}</p>}
    {file && <div className="attach-preview">{preview ? <img src={preview} alt=""/> : <span className="pdf"><Icon name="doc"/></span>}
      <span>{file.name}<small>{Math.ceil(file.size / 1024)} KB</small></span>
      <button type="button" className="icon-btn" onClick={clear} aria-label="Remove file"><Icon name="close" size={18}/></button></div>}
    <form onSubmit={e => { e.preventDefault(); submit(); }}>
      <div className="input-pill">
        <textarea ref={area} rows={1} value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} maxLength={4000} aria-label={placeholder}
          onKeyDown={e => { if (desktop && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}/>
        {allowFiles && <label className="clip" aria-label="Attach a photo or PDF"><Icon name="clip"/>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => pick(e.target.files?.[0] || null)}/></label>}
      </div>
      <button className="send-btn" disabled={busy || (!text.trim() && !file)} aria-label="Send"><Icon name="send" filled size={20}/></button>
    </form>
  </div>;
}

/* ---------- Signed-out page ---------- */
function Landing({ children }:{ children:React.ReactNode }) {
  return <div className="landing">
    <SiteHeader/>
    <main>
      <section className="intro">
        <div className="intro-copy">
          <p className="kicker">Diaspora Wealth Network</p>
          <h1>The DWN community</h1>
          <p className="lead">A private place to ask questions, share what you are learning and meet immigrants, diaspora professionals and entrepreneurs. Led by Dr. Hauwa.</p>
          <ul className="points">
            <li><Icon name="check" size={18}/>Free channels for introductions, questions and opportunities</li>
            <li><Icon name="check" size={18}/>Members-only channels for DWN members</li>
            <li><Icon name="check" size={18}/>Message the admin team privately, any time</li>
            <li><Icon name="check" size={18}/>No password, works like an app on your phone</li>
          </ul>
        </div>
        <div className="signin">{children}</div>
      </section>
      <section className="block">
        <h2>Channels</h2>
        <div className="list-card">
          {[['Welcome', 'Introduce yourself', false], ['General', 'Questions and discussion', false], ['Opportunities', 'Checked opportunities and resources', false],
            ['Digital Income', 'For DWN members', true], ['AI & Business', 'For DWN members', true], ['Real Estate', 'For DWN members', true]]
            .map(([n, d, locked]) => <div className="row" key={String(n)}>
              <span className={'channel-avatar' + (locked ? ' locked' : '')}>{locked ? <Icon name="lock" size={18}/> : String(n)[0]}</span>
              <span className="row-text"><strong>{n}</strong><small>{d}</small></span>
              {!locked && <span className="tag">Free</span>}</div>)}
        </div>
      </section>
      <section className="block">
        <h2>A note from Dr. Hauwa</h2>
        <article className="note"><header><img src="/dr-hauwa-480.webp" alt="" width="48" height="48"/><span><strong>Dr. Hauwa Christiana Amiebenomo, PhD</strong><small>Founder, Diaspora Wealth Network</small></span></header>
          {LETTER.map(p => <p key={p.slice(0, 16)}>{p}</p>)}</article>
      </section>
      <section className="block"><h2>Questions</h2><Faq/></section>
    </main>
    <SiteFooter/>
  </div>;
}

/* ---------- App ---------- */
function App() {
  const [member, setMember] = useState<Member|null>(null); const [premium, setPremium] = useState(false); const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ text:string; error?:boolean }|null>(null);
  const [email, setEmail] = useState(''); const [displayName, setDisplayName] = useState(''); const [sent, setSent] = useState('');
  const [signinError, setSigninError] = useState('');
  const [turnstileToken, setTurnstileToken] = useState(''); const [resetNonce, setResetNonce] = useState(0);
  const [tab, setTab] = useState<Tab>('home');
  const [channels, setChannels] = useState<Channel[]>([]); const [locked, setLocked] = useState<Locked[]>([]); const [adminCount, setAdminCount] = useState(0);
  const [channel, setChannel] = useState<string|null>(null); const [messages, setMessages] = useState<Message[]>([]);
  const [thread, setThread] = useState<Message|null>(null); const [replies, setReplies] = useState<Message[]>([]);
  const [adminMessages, setAdminMessages] = useState<Message[]>([]); const [admins, setAdmins] = useState<{ display_name:string; avatar:string }[]>([]);
  const [inbox, setInbox] = useState<Thread[]>([]); const [inboxMember, setInboxMember] = useState<string|null>(null);
  const [inboxInfo, setInboxInfo] = useState<{ display_name:string; avatar:string; bio:string }|null>(null);
  const [notes, setNotes] = useState<Notice[]>([]);
  const [action, setAction] = useState<Message|null>(null); const [photo, setPhoto] = useState<Attachment|null>(null);
  const [profile, setProfile] = useState<'none'|'first'|'edit'>('none'); const [lockedSheet, setLockedSheet] = useState<Locked|null>(null);
  const [searching, setSearching] = useState(false); const [query, setQuery] = useState(''); const [results, setResults] = useState<Array<Message & { slug:string; channel_name:string }>>([]);
  const [letterOpen, setLetterOpen] = useState(false); const [busy, setBusy] = useState(false);
  const needsCheck = Boolean(import.meta.env.VITE_TURNSTILE_SITE_KEY);
  const isAdmin = member?.role === 'admin';
  const say = (text:string, error = false) => { setToast({ text, error }); window.setTimeout(() => setToast(t => t?.text === text ? null : t), 3500); };

  const refreshMe = useCallback(async () => {
    try { const d = await api<{ user:Member; premium:boolean }>('me'); setMember(d.user); setPremium(d.premium); }
    catch { setMember(null); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    const hash = location.hash.match(/^#token=([0-9a-f]{64})$/);
    if (!hash) { refreshMe(); return; }
    history.replaceState(null, '', location.pathname + location.search);
    send('auth/consume', { token:hash[1] }).then(() => refreshMe()).catch(e => { setSigninError(e.message); setLoading(false); });
  }, [refreshMe]);
  useEffect(() => {
    let skipped = false; try { skipped = sessionStorage.getItem('dwn-profile-later') === '1'; } catch { /* optional */ }
    if (member && !member.onboarded && !skipped) setProfile(p => p === 'none' ? 'first' : p);
  }, [member]);

  const refreshChannels = useCallback(async () => {
    if (!member) return;
    // One background request returns channels, unread counts, admin unread and notifications.
    const d = await api<{ channels:Channel[]; locked:Locked[]; premium:boolean; adminUnread:number; notifications:Notice[] }>('sync');
    setChannels(d.channels); setLocked(d.locked || []); setPremium(d.premium); setAdminCount(d.adminUnread || 0); setNotes(d.notifications || []);
  }, [member]);
  const refreshMessages = useCallback(async () => {
    if (!channel) return;
    const d = await api<{ messages:Message[] }>('channels/' + encodeURIComponent(channel) + '/messages'); setMessages(d.messages);
  }, [channel]);
  const liveRef = useRef(false);
  const refreshNotes = refreshChannels;
  const refreshAdmin = useCallback(async () => {
    if (!member) return;
    if (member.role === 'admin') {
      if (inboxMember) { const d = await api<{ member:{ display_name:string; avatar:string; bio:string }; messages:Message[] }>('admin-inbox/' + inboxMember); setInboxInfo(d.member); setAdminMessages(d.messages); }
      else setInbox((await api<{ threads:Thread[] }>('admin-inbox')).threads);
    } else { const d = await api<{ messages:Message[]; admins:{ display_name:string; avatar:string }[] }>('admin-chat'); setAdminMessages(d.messages); setAdmins(d.admins); }
  }, [member, inboxMember]);

  useEffect(() => { if (member) refreshChannels().catch(e => say(e.message, true)); }, [member, refreshChannels]);
  useEffect(() => {
    if (!channel) return;
    setMessages([]); refreshMessages().catch(e => say(e.message, true));
    send('channels/' + encodeURIComponent(channel) + '/read', {}).then(() => refreshChannels()).catch(() => {});
    send('metrics', { kind:'channel_open', channel }).catch(() => {});
  }, [channel, refreshMessages, refreshChannels]);
  useEffect(() => { if (tab === 'admins') refreshAdmin().then(() => refreshChannels()).catch(e => say(e.message, true)); }, [tab, inboxMember, refreshAdmin, refreshChannels]);
  useEffect(() => {
    if (!member) return;
    // Background refresh: one sync every 30 seconds while the app is on screen. An open chat updates
    // instantly through the live connection, so it is only re-fetched here if that connection is down.
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      refreshChannels().catch(() => {});
      if (channel && !liveRef.current) refreshMessages().catch(() => {});
    };
    const t = window.setInterval(tick, 30000);
    const onShow = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow); };
  }, [member, channel, refreshChannels, refreshMessages]);
  useEffect(() => {
    if (!member || tab !== 'admins') return;
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') refreshAdmin().catch(() => {}); }, 20000);
    return () => clearInterval(t);
  }, [member, tab, refreshAdmin]);
  useEffect(() => {
    if (!member || !channel) return;
    let closed = false, socket:WebSocket|undefined, retry:number|undefined, ping:number|undefined, delay = 1000;
    const connect = () => {
      if (closed) return;
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/community/channels/${encodeURIComponent(channel)}/live`);
      socket.onopen = () => { delay = 1000; liveRef.current = true; ping = window.setInterval(() => { if (socket?.readyState === WebSocket.OPEN) socket.send('ping'); }, 45000); };
      socket.onmessage = ev => { if (ev.data === 'pong') return; try { if (JSON.parse(ev.data).type === 'changed') refreshMessages().catch(() => {}); } catch { /* ignore */ } };
      socket.onclose = () => { liveRef.current = false; if (ping) clearInterval(ping); if (!closed) { retry = window.setTimeout(connect, delay); delay = Math.min(delay * 2, 30000); } };
    };
    connect();
    return () => { closed = true; liveRef.current = false; if (retry) clearTimeout(retry); if (ping) clearInterval(ping); socket?.close(); };
  }, [member, channel, refreshMessages]);
  useEffect(() => {
    if (!thread || !channel) return;
    api<{ messages:Message[] }>('channels/' + encodeURIComponent(channel) + '/messages?parent=' + thread.id).then(d => setReplies(d.messages)).catch(e => say(e.message, true));
  }, [thread, channel]);
  useEffect(() => {
    if (!member) return;
    const track = (e:MouseEvent) => { if ((e.target as HTMLElement).closest(`a[href="${MEMBERSHIP}"]`)) send('metrics', { kind:'upgrade_click' }).catch(() => {}); };
    document.addEventListener('click', track); return () => document.removeEventListener('click', track);
  }, [member]);

  async function signIn(e:React.FormEvent) {
    e.preventDefault();
    if (needsCheck && !turnstileToken) { setSigninError('Tick the security check first.'); return; }
    setBusy(true); setSigninError(''); setSent('');
    const website = new FormData(e.currentTarget as HTMLFormElement).get('website');
    let reset = true;
    try {
      const r = await fetch('/api/community/auth/request', { method:'POST', credentials:'same-origin', cache:'no-store', headers:{ 'Content-Type':'application/json' },
        body:JSON.stringify({ email, displayName, turnstileToken, website }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setSent(email);
      // The Cloudflare token works once; keep it when the server rejected the form before using it.
      else { setSigninError(d.error || `Request failed (${r.status})`); reset = r.headers.get('X-Check-Used') === '1' || r.status >= 500; }
    } catch { setSigninError('Network problem. Try again.'); }
    finally { setBusy(false); if (reset) { setTurnstileToken(''); setResetNonce(n => n + 1); } }
  }
  async function postChannel(text:string, file:File|null, parentId?:string) {
    if (!channel) return false;
    setBusy(true);
    try {
      const attachmentIds:string[] = [];
      if (file && !parentId) {
        const r = await fetch('/api/community/channels/' + encodeURIComponent(channel) + '/attachments', { method:'POST', credentials:'same-origin',
          headers:{ 'Content-Type':file.type, 'X-Filename':file.name }, body:file });
        const up = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(up.error || 'Upload failed. Try again.');
        attachmentIds.push(up.attachment.id);
      }
      await send('channels/' + encodeURIComponent(channel) + '/messages', { body:text, clientId:crypto.randomUUID(), parentId, attachmentIds });
      if (parentId) setReplies((await api<{ messages:Message[] }>('channels/' + encodeURIComponent(channel) + '/messages?parent=' + parentId)).messages);
      await refreshMessages();
      return true;
    } catch (e) { say((e as Error).message, true); return false; } finally { setBusy(false); }
  }
  async function postAdmin(text:string) {
    setBusy(true);
    try {
      await send(isAdmin && inboxMember ? 'admin-inbox/' + inboxMember : 'admin-chat', { body:text, clientId:crypto.randomUUID() });
      await refreshAdmin(); return true;
    } catch (e) { say((e as Error).message, true); return false; } finally { setBusy(false); }
  }
  async function react(m:Message, emoji:string) {
    setAction(null);
    try { await send('messages/' + m.id + '/react', { emoji }); await refreshMessages();
      if (thread) setReplies((await api<{ messages:Message[] }>('channels/' + encodeURIComponent(channel!) + '/messages?parent=' + thread.id)).messages); }
    catch (e) { say((e as Error).message, true); }
  }
  async function report(m:Message) {
    setAction(null);
    const reason = prompt('What is the concern? (at least 8 characters)'); if (!reason) return;
    try { await send('messages/' + m.id + '/report', { reason }); say('Report sent to the admins'); } catch (e) { say((e as Error).message, true); }
  }
  async function runSearch(e:React.FormEvent) {
    e.preventDefault();
    try { setResults((await api<{ results:Array<Message & { slug:string; channel_name:string }> }>('search?q=' + encodeURIComponent(query))).results); }
    catch (err) { say((err as Error).message, true); }
  }
  async function logout() { await send('auth/logout', {}).catch(() => {}); setMember(null); setChannels([]); setChannel(null); setTab('home'); }
  function go(next:Tab) { setTab(next); setChannel(null); setThread(null); setInboxMember(null); setSearching(false); }
  function openChannel(slug:string) { setTab('chats'); setChannel(slug); setThread(null); setSearching(false); }
  function openNote(n:Notice) {
    if (!n.read_at) send('notifications/' + n.id + '/read', {}).then(() => refreshNotes()).catch(() => {});
    if (n.kind.startsWith('admin')) go('admins'); else if (n.slug) openChannel(n.slug);
  }

  /* ----- signed out ----- */
  if (loading) return <div className="boot"><span className="wordmark">DR. HAUWA</span><span className="spinner" aria-label="Loading"/></div>;
  if (!member) return <Landing>
    {sent ? <div className="sent"><span className="sent-icon"><Icon name="send" filled size={26}/></span><h2>Check your email</h2>
      <p>We sent a sign-in link to <strong>{sent}</strong>. It works for 15 minutes. Check your spam folder if you do not see it.</p>
      <button className="btn ghost" onClick={() => setSent('')}>Use a different email</button></div>
    : <>
      <h2>Join or sign in</h2>
      <p className="muted">Free to join. We email you a one-time link.</p>
      <form onSubmit={signIn}>
        <label className="field"><span className="label">Email</span><input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com"/></label>
        <label className="field"><span className="label">Display name <small>first time only</small></span><input type="text" minLength={2} maxLength={60} autoComplete="name" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Amara Okafor"/></label>
        <label className="sr-only">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
        <TurnstileField onToken={setTurnstileToken} resetNonce={resetNonce}/>
        {signinError && <p className="inline-error" role="alert">{signinError}</p>}
        <button className="btn primary wide" disabled={busy || (needsCheck && !turnstileToken)}>{busy ? 'Sending…' : 'Email me a sign-in link'}</button>
        {needsCheck && !turnstileToken && <p className="hint">Tick the security check above to continue.</p>}
      </form>
      <p className="fine">No password. Joining does not sign you up for marketing email. <a href="/privacy-policy/">Privacy</a> · <a href="/terms/">Terms</a></p>
    </>}
  </Landing>;

  /* ----- signed in ----- */
  const current = channels.find(c => c.slug === channel);
  const chatUnread = channels.reduce((n, c) => n + c.unread, 0);
  const noteUnread = notes.filter(n => !n.read_at).length;
  const first = member.displayName.split(' ')[0];
  const steps = [
    { done:member.onboarded, label:'Set up your profile', run:() => setProfile('edit') },
    { done:channels.find(c => c.slug === 'welcome')?.last?.author === member.displayName, label:'Introduce yourself in Welcome', run:() => openChannel('welcome') },
    { done:false, label:'Save your seat for the free training', href:TRAINING },
    { done:adminMessages.some(m => m.author_id === member.id), label:'Say hello to the admins', run:() => go('admins') },
  ];
  const doneCount = steps.filter(s => s.done).length;
  const tabs:[Tab, string, string, number][] = [
    ['home', 'Home', 'home', 0], ['chats', 'Chats', 'chat', chatUnread], ['admins', isAdmin ? 'Inbox' : 'Admins', 'shield', adminCount],
    ['activity', 'Activity', 'bell', noteUnread], ['you', 'You', 'user', 0]];
  const inConversation = (tab === 'chats' && !!channel) || (tab === 'admins' && (!isAdmin || !!inboxMember)) || searching;

  function ChannelRow({ c }:{ c:Channel }) {
    const preview = c.last ? `${c.last.author === member!.displayName ? 'You' : c.last.author.split(' ')[0]}: ${c.last.body || (c.last.files ? 'Photo' : '')}` : c.description;
    return <button className={'row chat-row' + (channel === c.slug ? ' selected' : '') + (c.unread ? ' unread' : '')} onClick={() => openChannel(c.slug)}>
      <span className={'channel-avatar' + (c.tier === 'premium' ? ' premium' : '')}>{c.name[0]}</span>
      <span className="row-text"><span className="row-top"><strong>{c.name}</strong><time>{listTime(c.last?.at)}</time></span>
        <span className="row-bottom"><small>{preview}</small>{c.unread > 0 && <b className="count">{c.unread}</b>}</span></span>
    </button>;
  }
  const chatList = <>
    <div className="list-label">Channels</div>
    {channels.filter(c => c.tier === 'free').map(c => <ChannelRow key={c.id} c={c}/>)}
    <div className="list-label">DWN members</div>
    {channels.filter(c => c.tier === 'premium').map(c => <ChannelRow key={c.id} c={c}/>)}
    {locked.map(l => <button key={l.slug} className="row chat-row locked" onClick={() => setLockedSheet(l)}>
      <span className="channel-avatar locked"><Icon name="lock" size={18}/></span>
      <span className="row-text"><span className="row-top"><strong>{l.name}</strong></span><span className="row-bottom"><small>For DWN members</small></span></span></button>)}
  </>;

  function AppBar({ title, sub, back, right, avatar }:{ title:React.ReactNode; sub?:string; back?:()=>void; right?:React.ReactNode; avatar?:React.ReactNode }) {
    return <header className="appbar">
      {back && <button className="icon-btn back" onClick={back} aria-label="Back"><Icon name="back"/></button>}
      {avatar}
      <div className="appbar-title"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {right}
    </header>;
  }
  const searchButton = <button className="icon-btn" onClick={() => { setSearching(true); setResults([]); setQuery(''); }} aria-label="Search messages"><Icon name="search"/></button>;

  let screen:React.ReactNode;
  if (searching) screen = <section className="screen">
    <AppBar title="Search" back={() => setSearching(false)}/>
    <form className="search-bar" onSubmit={runSearch}><Icon name="search" size={18}/><input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search messages" minLength={2} aria-label="Search messages"/></form>
    <div className="scroll">{results.map(r => <button key={r.id} className="row chat-row" onClick={() => openChannel(r.slug)}>
      <Avatar name={r.author_name} code={r.author_avatar} size={44}/>
      <span className="row-text"><span className="row-top"><strong>{r.author_name}</strong><time>{listTime(r.created_at)}</time></span>
        <span className="row-bottom"><small>in {r.channel_name}: {r.body}</small></span></span></button>)}
      {!results.length && <p className="empty-note">Search every channel you can see.</p>}</div>
  </section>;
  else if (tab === 'chats' && channel && current) screen = <section className="screen chat">
    <AppBar title={current.name} sub={current.tier === 'premium' ? 'DWN members channel' : current.description} back={() => setChannel(null)}
      avatar={<span className={'channel-avatar small' + (current.tier === 'premium' ? ' premium' : '')}>{current.name[0]}</span>} right={searchButton}/>
    <div className="pinned"><Icon name="pin" size={16}/><span><strong>Dr. Hauwa</strong> {PINS[current.slug] || current.description}</span></div>
    <div className="scroll wallpaper"><MessageList messages={messages} me={member.id} onOpen={setAction} onImage={setPhoto} onThread={setThread}
      empty={<><strong>No messages yet</strong><p>Start the conversation in {current.name}.</p></>}/></div>
    <Composer placeholder={`Message ${current.name}`} onSend={(t, f) => postChannel(t, f)} allowFiles busy={busy}/>
  </section>;
  else if (tab === 'chats') screen = <section className="screen">
    <AppBar title="Chats" right={searchButton}/>
    <div className="scroll">{chatList}</div>
  </section>;
  else if (tab === 'admins' && isAdmin && !inboxMember) screen = <section className="screen">
    <AppBar title="Admin inbox" sub="Private messages from members"/>
    <div className="scroll">
      {inbox.map(t => <button key={t.member_id} className={'row chat-row' + (t.unread ? ' unread' : '')} onClick={() => setInboxMember(t.member_id)}>
        <Avatar name={t.display_name} code={t.avatar} size={48}/>
        <span className="row-text"><span className="row-top"><strong>{t.display_name}</strong><time>{listTime(t.last_at)}</time></span>
          <span className="row-bottom"><small>{t.last_role === 'admin' ? 'Admin: ' : ''}{t.last_body}</small>{t.unread > 0 && <b className="count">{t.unread}</b>}</span></span></button>)}
      {!inbox.length && <p className="empty-note">When a member messages the admins, the conversation appears here.</p>}
    </div>
  </section>;
  else if (tab === 'admins') {
    const title = isAdmin ? inboxInfo?.display_name || 'Member' : 'DWN admin team';
    screen = <section className="screen chat">
      <AppBar title={title} sub={isAdmin ? 'Private conversation' : 'Private: only you and the admins'} back={isAdmin ? () => setInboxMember(null) : () => go('home')}
        avatar={isAdmin ? <Avatar name={title} code={inboxInfo?.avatar} size={36}/> : <span className="team-avatar"><Icon name="shield" filled size={18}/></span>}/>
      {!isAdmin && <div className="pinned private"><Icon name="lock" size={16}/><span>Ask about membership, access or anything you prefer not to post in a channel. Admins: {admins.map(a => a.display_name).join(', ') || 'the DWN team'}.</span></div>}
      {isAdmin && inboxInfo?.bio && <div className="pinned"><Icon name="user" size={16}/><span>{inboxInfo.bio}</span></div>}
      <div className="scroll wallpaper"><MessageList messages={adminMessages} me={member.id} onImage={setPhoto}
        empty={<><strong>{isAdmin ? 'No messages' : 'Message the admins'}</strong><p>{isAdmin ? 'This conversation is empty.' : 'Your messages here are private. The admin team will reply in this chat.'}</p></>}/></div>
      <Composer placeholder={isAdmin ? 'Reply privately' : 'Message the admins'} onSend={t => postAdmin(t)} allowFiles={false} busy={busy}/>
    </section>;
  }
  else if (tab === 'activity') screen = <section className="screen">
    <AppBar title="Activity"/>
    <div className="scroll">{notes.map(n => <button key={n.id} className={'row note-row' + (n.read_at ? '' : ' unread')} onClick={() => openNote(n)}>
      <span className="note-icon"><Icon name={n.kind.startsWith('admin') ? 'shield' : 'chat'} size={20}/></span>
      <span className="row-text"><span>{n.text}</span><small>{listTime(n.created_at)}</small></span>{!n.read_at && <i className="dot" aria-label="Unread"/>}</button>)}
      {!notes.length && <p className="empty-note">Mentions and replies from the admins show up here.</p>}</div>
  </section>;
  else if (tab === 'you') screen = <section className="screen">
    <AppBar title="You"/>
    <div className="scroll">
      <div className="me-card"><Avatar name={member.displayName} code={member.avatar} size={88}/>
        <h2>{member.displayName}{isAdmin && <AdminBadge/>}</h2><p>{member.bio || 'Add a short bio so members know who you are.'}</p>
        {member.interests.length > 0 && <div className="chips static">{member.interests.map(i => <span key={i}>{i}</span>)}</div>}
        <button className="btn ghost" onClick={() => setProfile('edit')}><Icon name="edit" size={18}/>Edit profile</button></div>
      <div className="list-card">
        <div className="row"><span className="row-icon"><Icon name="star"/></span><span className="row-text"><strong>Membership</strong><small>{premium ? 'DWN member, all channels open' : 'Free member'}</small></span>
          {!premium && <a className="btn small primary" href={MEMBERSHIP} target="_blank" rel="noreferrer" data-offer-id="dwn-membership" data-cta="community_you_membership">Join DWN</a>}</div>
        <button className="row" onClick={() => go('admins')}><span className="row-icon"><Icon name="shield"/></span><span className="row-text"><strong>{isAdmin ? 'Admin inbox' : 'Message the admins'}</strong><small>Private conversation</small></span><Icon name="chevron" size={18}/></button>
        <a className="row" href="/"><span className="row-icon"><Icon name="globe"/></span><span className="row-text"><strong>drhauwaphd.ca</strong><small>Website home</small></span><Icon name="chevron" size={18}/></a>
        <a className="row" href="/privacy-policy/"><span className="row-icon"><Icon name="lock"/></span><span className="row-text"><strong>Privacy</strong></span><Icon name="chevron" size={18}/></a>
        <button className="row danger" onClick={logout}><span className="row-icon"><Icon name="out"/></span><span className="row-text"><strong>Sign out</strong></span></button>
      </div>
      <p className="email-note">Signed in as {member.email}</p>
    </div>
  </section>;
  else screen = <section className="screen">
    <AppBar title={`Hi, ${first}`} sub="DWN community" right={searchButton}/>
    <div className="scroll home">
      <aside className="notice-card"><span className="notice-icon"><Icon name="chat" size={20}/></span>
        <div><strong>{pricing.selfany.title}</strong><p>{pricing.selfany.text}</p>
          <a href={pricing.selfany.guide} target="_blank" rel="noreferrer">{pricing.selfany.guideLabel} <Icon name="external" size={14}/></a></div></aside>
      <article className="note">
        <header><img src="/dr-hauwa-480.webp" alt="" width="48" height="48"/><span><strong className="name-line">Dr. Hauwa<AdminBadge/></strong><small>Founder · pinned welcome</small></span></header>
        {(letterOpen ? LETTER : LETTER.slice(0, 2)).map(p => <p key={p.slice(0, 16)}>{p}</p>)}
        <button className="link-btn" onClick={() => setLetterOpen(!letterOpen)}>{letterOpen ? 'Show less' : 'Read the full note'}</button>
      </article>
      <section className="card">
        <div className="card-head"><h2>Get started</h2><span>{doneCount} of {steps.length}</span></div>
        <div className="progress"><span style={{ width:`${(doneCount / steps.length) * 100}%` }}/></div>
        {steps.map(s => s.href
          ? <a key={s.label} className={'step' + (s.done ? ' done' : '')} href={s.href} target="_blank" rel="noreferrer"><i>{s.done && <Icon name="check" size={14}/>}</i>{s.label}<Icon name="external" size={16}/></a>
          : <button key={s.label} className={'step' + (s.done ? ' done' : '')} onClick={s.run}><i>{s.done && <Icon name="check" size={14}/>}</i>{s.label}<Icon name="chevron" size={16}/></button>)}
      </section>
      <a className="card event" href={TRAINING} target="_blank" rel="noreferrer" data-offer-id="monetization-masterclass" data-cta="community_home_training">
        <span className="event-date"><b>{NEXT_TRAINING.split(' ')[0]}</b>{NEXT_TRAINING.split(' ')[1]?.slice(0, 3)}</span>
        <span className="row-text"><strong>Free quarterly training</strong><small>{NEXT_TRAINING_TIMES}</small></span><span className="btn small primary">Reserve</span></a>
      <section className="list-card">
        <div className="list-label">Recent chats</div>
        {channels.slice(0, 3).map(c => <ChannelRow key={c.id} c={c}/>)}
      </section>
      {!premium && <section className="card plans-card"><div className="card-head"><h2>DWN membership</h2><span>Members-only channels</span></div>
        <p className="muted">{pricing.includes}. Pick a plan; checkout is on Selfany.</p><Plans placement="community_home"/></section>}
      <section className="list-card">
        <div className="list-label">More from Dr. Hauwa</div>
        <a className="row" href="/ai-training/"><span className="row-icon"><Icon name="doc"/></span><span className="row-text"><strong>AI training guide</strong><small>How AI-training work and its platforms work</small></span><Icon name="chevron" size={18}/></a>
        <a className="row" href="/opportunities/"><span className="row-icon"><Icon name="star"/></span><span className="row-text"><strong>Opportunities</strong><small>Free guides, trainings and offers</small></span><Icon name="chevron" size={18}/></a>
        <a className="row" href={FREE_GUIDE} target="_blank" rel="noreferrer" data-offer-id="free-guide" data-cta="community_free_guide"><span className="row-icon"><Icon name="doc"/></span><span className="row-text"><strong>How to Make Money Online</strong><small>Free beginner guide</small></span><Icon name="external" size={18}/></a>
        <a className="row" href={AWN} target="_blank" rel="noreferrer" data-offer-id="african-wealth-network" data-cta="community_awn"><span className="row-icon"><Icon name="globe"/></span><span className="row-text"><strong>African Wealth Network</strong><small>Dr. Hauwa’s classroom for people in Africa</small></span><Icon name="external" size={18}/></a>
        {!premium && <a className="row" href={MEMBERSHIP} target="_blank" rel="noreferrer" data-offer-id="dwn-membership" data-cta="community_home_membership"><span className="row-icon accent"><Icon name="star" filled/></span><span className="row-text"><strong>Join DWN</strong><small>From $27 a month · members-only channels and mentorship</small></span><Icon name="external" size={18}/></a>}
      </section>
      <section><div className="list-label">Questions</div><Faq/></section>
      <SiteFooter/>
    </div>
  </section>;

  return <div className={'app' + (inConversation ? ' in-chat' : '')}>
    <div className="desktop-only"><SiteHeader premium={premium}/></div>
    <div className="layout">
      <aside className="rail" aria-label="Community">
        <div className="rail-head"><strong>DWN Community</strong>{premium ? <span className="tag gold">Member</span> : <span className="tag">Free</span>}</div>
        <nav className="rail-nav">
          {tabs.filter(([t]) => t !== 'chats' && t !== 'you').map(([t, label, icon, n]) => <button key={t} className={tab === t && !searching ? 'active' : ''} onClick={() => go(t)}>
            <Icon name={icon} size={20}/>{label}{n > 0 && <b className="count">{n}</b>}</button>)}
          <button className={searching ? 'active' : ''} onClick={() => { setSearching(true); setResults([]); setQuery(''); }}><Icon name="search" size={20}/>Search</button>
        </nav>
        <div className="rail-list">{chatList}</div>
        <button className={'rail-me' + (tab === 'you' ? ' active' : '')} onClick={() => go('you')}><Avatar name={member.displayName} code={member.avatar} size={34}/>
          <span><strong>{member.displayName}</strong><small>{isAdmin ? 'Admin' : premium ? 'DWN member' : 'Free member'}</small></span></button>
      </aside>
      <main className="pane">{screen}</main>
    </div>
    <nav className="tabbar" aria-label="Community sections">
      {tabs.map(([t, label, icon, n]) => <button key={t} className={tab === t ? 'active' : ''} onClick={() => go(t)} aria-current={tab === t ? 'page' : undefined}>
        <span className="tab-icon"><Icon name={icon} filled={tab === t}/>{n > 0 && <b className="count">{n > 99 ? '99+' : n}</b>}</span>{label}</button>)}
    </nav>

    {toast && <div className={'toast' + (toast.error ? ' error' : '')} role={toast.error ? 'alert' : 'status'}>{toast.text}</div>}

    {action && <Sheet title="Message" onClose={() => setAction(null)}>
      <div className="react-row">{REACTIONS.map(e => <button key={e} onClick={() => react(action, e)} aria-label={`React ${e}`}>{e}</button>)}</div>
      <div className="list-card flat">
        {!action.parent_id && <button className="row" onClick={() => { setThread(action); setAction(null); }}><span className="row-icon"><Icon name="reply"/></span><span className="row-text"><strong>Reply in thread</strong></span></button>}
        {action.body && <button className="row" onClick={() => { navigator.clipboard?.writeText(action.body).then(() => say('Copied')); setAction(null); }}><span className="row-icon"><Icon name="copy"/></span><span className="row-text"><strong>Copy text</strong></span></button>}
        {action.author_id !== member.id && <button className="row danger" onClick={() => report(action)}><span className="row-icon"><Icon name="flag"/></span><span className="row-text"><strong>Report to admins</strong></span></button>}
      </div>
    </Sheet>}

    {thread && <div className="thread-panel" role="dialog" aria-modal="true" aria-label="Thread">
      <section className="screen chat">
        <AppBar title="Thread" sub={current?.name} back={() => setThread(null)}/>
        <div className="scroll wallpaper"><MessageList messages={[thread, ...replies]} me={member.id} onOpen={m => m.id !== thread.id ? setAction(m) : undefined} onImage={setPhoto}
          empty={null}/></div>
        <Composer placeholder="Reply in thread" onSend={t => postChannel(t, null, thread.id)} allowFiles={false} busy={busy}/>
      </section>
    </div>}

    {photo && <div className="viewer" role="dialog" aria-modal="true" aria-label={photo.filename} onClick={() => setPhoto(null)}>
      <div className="viewer-bar" onClick={e => e.stopPropagation()}><button className="icon-btn" onClick={() => setPhoto(null)} aria-label="Close"><Icon name="close"/></button>
        <span>{photo.filename}</span><a className="btn small ghost-light" href={'/api/community/attachments/' + photo.id} download>Download</a></div>
      <img src={'/api/community/attachments/' + photo.id} alt={photo.filename} onClick={e => e.stopPropagation()}/>
    </div>}

    {lockedSheet && <Sheet title={lockedSheet.name} onClose={() => setLockedSheet(null)}>
      <div className="locked-info"><span className="channel-avatar locked big"><Icon name="lock" size={26}/></span>
        <p>{lockedSheet.description}</p><p className="muted">This channel is for DWN members. Your access opens after the team confirms your membership.</p>
        <Plans placement="community_locked"/>
        <button className="btn ghost wide" onClick={() => { setLockedSheet(null); go('admins'); }}>Already paid? Message the admins</button></div>
    </Sheet>}

    {profile !== 'none' && <ProfileSheet member={member} first={profile === 'first'}
      onDone={msg => { setProfile('none'); say(msg); refreshMe(); }}
      onClose={() => { if (profile === 'first') { try { sessionStorage.setItem('dwn-profile-later', '1'); } catch { /* optional */ } } setProfile('none'); }}/>}
  </div>;
}
createRoot(document.getElementById('community-root')!).render(<App/>);
