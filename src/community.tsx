import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import TurnstileField from './components/TurnstileField';
import offers from '../content/offers.json';
import { NEXT_TRAINING, NEXT_TRAINING_TIMES } from './config/training';
import { CONTACT_EMAIL } from './config/contact';
import './community.css';

type Member = { id:string; email:string; displayName:string; bio:string; interests:string[]; avatar:string; onboarded:boolean };
type Channel = { id:string; slug:string; name:string; description:string; tier:'free'|'premium'; unread:number };
type Reaction = { emoji:string; n:number };
type Attachment = { id:string; filename:string; content_type:string; byte_size:number };
type Message = { id:string; author_id:string; author_name:string; author_avatar?:string; author_bio?:string; parent_id:string|null;
  body:string; created_at:string; replies:number; reactions:Reaction[]; attachments:Attachment[] };
type Notice = { id:string; kind:string; text:string; created_at:string; read_at:string|null; slug:string|null };
type Content = { id:string; kind:string; title:string; body:string; url:string|null; starts_at:string|null; slug:string|null };
type View = 'home' | 'channel';

const offer = (id:string) => offers.find(o => o.id === id)!;
const MEMBERSHIP = offer('dwn-membership').url;
const TRAINING = offer('monetization-masterclass').url;
const AWN = offer('african-wealth-network').url;
const FREE_GUIDE = offer('free-guide').url;

const api = async <T,>(path:string, options:RequestInit={}):Promise<T> => {
  const response = await fetch(`/api/community/${path}`, { credentials:'same-origin', cache:'no-store', ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data as T;
};
const send = <T,>(path:string, body:object, method='POST') =>
  api<T>(path, { method, headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) });
const time = (value:string) => new Date(value).toLocaleString(undefined, { dateStyle:'medium', timeStyle:'short' });

/* ---------- Avatars: preset styles, no photo upload needed ---------- */
const PALETTES = [
  ['#0E3328', '#3E7B55'], ['#14324A', '#2E8B8B'], ['#5B2245', '#C25A7C'], ['#7A3E12', '#E0894A'], ['#123C69', '#4FA3D9'],
  ['#4D5B23', '#B9A65A'], ['#2D2A6E', '#7A6BD8'], ['#0F5132', '#5CC497'], ['#7B2F1E', '#D9A441'], ['#22282E', '#6B7C8C'],
];
const ICONS = ['🌍', '✦', '🌿', '🦁', '🌺', '💡', '📈', '🏡', '🎓', '🚀'];
function initials(name:string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}
function hashPalette(name:string) { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % PALETTES.length; }
function Avatar({ name, code, size = 40 }:{ name:string; code?:string; size?:number }) {
  const [p, i] = code && /^[0-9]:[0-9i]$/.test(code) ? code.split(':') : [String(hashPalette(name)), 'i'];
  const [a, b] = PALETTES[Number(p)];
  const label = i === 'i' ? initials(name) : ICONS[Number(i)];
  return <span className="avatar" aria-hidden="true"
    style={{ width:size, height:size, fontSize:size * (i === 'i' ? 0.38 : 0.5), background:`linear-gradient(135deg, ${a}, ${b})` }}>{label}</span>;
}

/* ---------- Site chrome (matches the static pages) ---------- */
function SiteHeader({ member, premium, onProfile, onLogout }:{ member?:Member|null; premium?:boolean; onProfile?:()=>void; onLogout?:()=>void }) {
  const [menu, setMenu] = useState(false);
  return <header className="site-header">
    <div className="header-inner">
      <a className="wordmark" href="/" aria-label="Dr. Hauwa home">DR. HAUWA</a>
      <nav aria-label="Primary navigation" className={menu ? 'open' : ''}>
        <a href="/about/">About</a>
        <a href="/opportunities/">Opportunities</a>
        <a href="/diaspora-wealth-network/">DWN</a>
        <a href="/ai-training/">AI training</a>
        <a href="/community/" aria-current="page">Community</a>
        <a href="/blog/">Blog</a>
      </nav>
      <div className="header-actions">
        {!premium && <a className="header-cta" href={MEMBERSHIP} data-offer-id="dwn-membership" data-cta="community_header_membership" target="_blank" rel="noreferrer">Become a member</a>}
        {member && <div className="me-menu">
          <button type="button" className="me-button" onClick={onProfile} aria-label="Edit your profile"><Avatar name={member.displayName} code={member.avatar} size={36}/></button>
          <button type="button" className="ghost small" onClick={onLogout}>Sign out</button>
        </div>}
        <button type="button" className="menu-toggle" aria-expanded={menu} aria-label="Site menu" onClick={() => setMenu(!menu)}>☰</button>
      </div>
    </div>
  </header>;
}

function SiteFooter() {
  return <footer className="site-footer">
    <div className="footer-brand">
      <strong>DR. HAUWA</strong>
      <p>Career, business and wealth education for immigrants and diaspora professionals.</p>
      <div className="socials">
        <a href="https://www.facebook.com/drhauwaphd" target="_blank" rel="noreferrer" aria-label="Facebook">FB</a>
        <a href="https://www.instagram.com/drhauwaphd" target="_blank" rel="noreferrer" aria-label="Instagram">IG</a>
        <a href="https://vt.tiktok.com/ZSQhPTGCW/" target="_blank" rel="noreferrer" aria-label="TikTok">TT</a>
      </div>
    </div>
    <nav aria-label="Explore">
      <b>Explore</b>
      <a href="/">Home</a><a href="/about/">About Dr. Hauwa</a><a href="/opportunities/">Opportunities</a>
      <a href="/ai-training/">AI training</a><a href="/blog/">Guides</a>
    </nav>
    <nav aria-label="Membership">
      <b>Community</b>
      <a href="/community/">DWN community</a>
      <a href="/diaspora-wealth-network/">DWN membership</a>
      <a href={TRAINING} target="_blank" rel="noreferrer">Free quarterly training</a>
      <a href={AWN} target="_blank" rel="noreferrer">African Wealth Network</a>
      <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
    </nav>
    <nav aria-label="Legal">
      <b>Legal</b>
      <a href="/privacy-policy/">Privacy</a><a href="/terms/">Terms</a><a href="/disclaimer/">Disclaimer</a><a href="/#unsubscribe">Stop DWN emails</a>
    </nav>
    <p className="copyright">© {new Date().getFullYear()} Dr. Hauwa · Diaspora Wealth Network</p>
  </footer>;
}

/* ---------- Shared content ---------- */
const WELCOME_LETTER = [
  'Welcome to the DWN community. I am so glad you are here.',
  'I started in Canada working in a Walmart freezer, even though I had a PhD. I thought a job was the whole plan. I had to figure out careers, business and property the hard way, often with no one to ask. I built this space so that you do not have to do it alone.',
  'Here you can ask questions, share what you are learning and meet immigrants, diaspora professionals and entrepreneurs who are building their next chapter too. I teach what I have learned and what official sources say. No hype, and nobody here will promise you results.',
  'Start by introducing yourself in #Welcome: where you are, what you do, and one thing you want to build this year. I cannot wait to meet you.',
];
const CHANNEL_PINS:Record<string,string> = {
  welcome: 'Introduce yourself: where you are, what you do, and one thing you want to build this year. Then say hello to two other members.',
  general: 'Ask questions, share what you are learning and help each other. Be kind, be specific, and share knowledge, not guarantees.',
  opportunities: 'Share opportunities you have checked yourself. Add the official link and say who it is for. No spam, referral-farming or get-rich-quick posts.',
  'digital-income': 'Member space for digital income skills. Share what you are testing, what worked, what did not, and the official rules you found.',
  'ai-business': 'Practical AI and business workflows. Share prompts, tools and processes, and always check platform terms before you rely on them.',
  'real-estate': 'Property education for DWN members. Rules differ by province, state and country, so always confirm with official sources and licensed professionals.',
};
const FAQ = [
  ['What is the DWN community?', 'A private space by Dr. Hauwa for immigrants, diaspora professionals and entrepreneurs to ask questions, share what they are learning and connect. Free channels are open to everyone who signs in. DWN members also get exclusive channels.'],
  ['Is it free to join?', 'Yes. The Welcome, General and Opportunities channels are free. The Digital Income, AI & Business and Real Estate channels are part of DWN membership, which is paid. You see the price at checkout on Selfany.'],
  ['How do I sign in? Is there a password?', 'No password. Enter your email and we send you a one-time sign-in link that works for 15 minutes. You stay signed in on that device for up to 30 days.'],
  ['What does DWN membership add?', 'The premium channels, plus the DWN membership itself: community education and mentorship across 18 income pathways. Check the Selfany offer page for the current terms.'],
  ['I paid for DWN. When do premium channels unlock?', 'Premium access is switched on after the team confirms your payment. Sign in with the same email you used on Selfany. If it has not unlocked, email ' + CONTACT_EMAIL + '.'],
  ['Can I share photos and files?', 'Yes. Use the paperclip to add a JPEG, PNG, WebP or PDF up to 5 MB. Only members who can see that channel can open it.'],
  ['Who can see my posts and profile?', 'Only signed-in members. The community is hidden from search engines, and premium channels are visible only to DWN members.'],
  ['Will joining add me to marketing emails?', 'No. We only email you sign-in links and important account messages. Marketing emails need your separate consent.'],
  ['What are the community rules?', 'Be respectful. Share knowledge, not guarantees. No spam, selling in messages or sharing other people’s personal information. Use Report on any message that worries you, and the team will review it.'],
  ['Does the community guarantee income or a job?', 'No. Education, mentorship and community can support your decisions, but results depend on your situation and effort.'],
  ['How do I update or delete my account?', 'Click your avatar at the top to edit your name, bio and avatar. To delete your account, email ' + CONTACT_EMAIL + ' from the address you signed in with.'],
];

function FaqSection() {
  return <section className="faq" aria-labelledby="faq-title">
    <div className="faq-intro">
      <p className="eyebrow">FAQ</p>
      <h2 id="faq-title">Questions, answered</h2>
      <p>Everything you need to know about the DWN community. Still curious? Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
    </div>
    <div className="faq-list">
      {FAQ.map(([q, a], index) => <details key={q} open={index === 0}>
        <summary><span>{q}</span><i aria-hidden="true"/></summary>
        <p>{a}</p>
      </details>)}
    </div>
  </section>;
}

function GrowLinks({ premium }:{ premium?:boolean }) {
  return <section className="grow" aria-labelledby="grow-title">
    <p className="eyebrow">Keep growing</p>
    <h2 id="grow-title">More from Dr. Hauwa</h2>
    <div className="grow-grid">
      <a className="grow-card feature" href={TRAINING} target="_blank" rel="noreferrer" data-offer-id="monetization-masterclass" data-cta="community_training">
        <small>Free · {NEXT_TRAINING}</small><strong>Free quarterly training</strong>
        <span>{NEXT_TRAINING_TIMES}</span><em>Reserve your spot ↗</em>
      </a>
      <a className="grow-card" href="/ai-training/"><small>Guide</small><strong>AI training work</strong><span>How AI-training jobs work, the platforms, and how to avoid scams.</span><em>Explore →</em></a>
      <a className="grow-card" href="/opportunities/"><small>Free resources</small><strong>Opportunities</strong><span>Every free guide, training and offer in one place.</span><em>See all →</em></a>
      {!premium && <a className="grow-card dark" href={MEMBERSHIP} target="_blank" rel="noreferrer" data-offer-id="dwn-membership" data-cta="community_grow_membership">
        <small>Membership</small><strong>Join DWN</strong><span>Unlock the premium channels, mentorship and 18 income pathways.</span><em>Become a member ↗</em></a>}
      <a className="grow-card" href={AWN} target="_blank" rel="noreferrer" data-offer-id="african-wealth-network" data-cta="community_awn">
        <small>For Africa</small><strong>African Wealth Network</strong><span>Dr. Hauwa’s classroom for people in Africa.</span><em>Join AWN ↗</em></a>
      <a className="grow-card" href={FREE_GUIDE} target="_blank" rel="noreferrer" data-offer-id="free-guide" data-cta="community_free_guide">
        <small>Free</small><strong>How to Make Money Online</strong><span>A free beginner guide to practical online income options.</span><em>Download ↗</em></a>
    </div>
  </section>;
}

function WelcomeLetter({ compact }:{ compact?:boolean }) {
  return <article className={'letter' + (compact ? ' compact' : '')}>
    <img src="/dr-hauwa-480.webp" alt="Dr. Hauwa" width="96" height="96"/>
    <div>
      <p className="eyebrow">A note from the founder</p>
      {WELCOME_LETTER.map(p => <p key={p.slice(0, 20)}>{p}</p>)}
      <p className="signature">Dr. Hauwa Christiana Amiebenomo, PhD<br/><small>Founder, Diaspora Wealth Network</small></p>
    </div>
  </article>;
}

/* ---------- Profile form (pop-up after joining, and from the avatar) ---------- */
const INTERESTS = ['Careers', 'AI training', 'Digital income', 'Business', 'Real estate', 'Cybersecurity', 'Credit & money', 'Networking'];
function ProfileForm({ member, first, onSaved, onSkip }:{ member:Member; first:boolean; onSaved:()=>void; onSkip:()=>void }) {
  const [name, setName] = useState(member.displayName);
  const [bio, setBio] = useState(member.bio);
  const [avatar, setAvatar] = useState(member.avatar || `${hashPalette(member.displayName)}:i`);
  const [interests, setInterests] = useState<string[]>(member.interests);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [palette, icon] = avatar.split(':');
  const toggle = (value:string) => setInterests(list => list.includes(value) ? list.filter(v => v !== value) : list.length < 5 ? [...list, value] : list);
  async function save(e:React.FormEvent) {
    e.preventDefault(); setSaving(true); setError('');
    try { await send('me', { displayName:name, bio, avatar, interests }, 'PATCH'); onSaved(); }
    catch (err) { setError((err as Error).message); } finally { setSaving(false); }
  }
  return <form className="profile-form" onSubmit={save}>
    {first && <div className="profile-hero"><p className="eyebrow">Welcome to DWN</p><h2>Let the community get to know you</h2>
      <p>Pick an avatar and add a short bio. It takes 30 seconds, and you can change it any time.</p></div>}
    <div className="avatar-preview"><Avatar name={name || member.displayName} code={avatar} size={88}/>
      <div><strong>{name || 'Your name'}</strong><span>{bio || 'Your short bio appears here.'}</span></div></div>
    <fieldset><legend>Avatar colour</legend><div className="swatches">
      {PALETTES.map(([a, b], index) => <button type="button" key={a} aria-label={`Colour ${index + 1}`} aria-pressed={palette === String(index)}
        style={{ background:`linear-gradient(135deg, ${a}, ${b})` }} onClick={() => setAvatar(`${index}:${icon}`)}/>)}
    </div></fieldset>
    <fieldset><legend>Avatar style</legend><div className="icons">
      <button type="button" aria-pressed={icon === 'i'} onClick={() => setAvatar(`${palette}:i`)}>{initials(name || member.displayName)}</button>
      {ICONS.map((symbol, index) => <button type="button" key={symbol} aria-pressed={icon === String(index)} onClick={() => setAvatar(`${palette}:${index}`)}>{symbol}</button>)}
    </div></fieldset>
    <label>Display name<input value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={60} required/></label>
    <label>Short bio <small>{bio.length}/240</small>
      <textarea value={bio} onChange={e => setBio(e.target.value)} maxLength={240} rows={3}
        placeholder="e.g. Nurse in Calgary, learning real estate and building a side business."/></label>
    <fieldset><legend>What are you interested in? <small>(up to 5)</small></legend><div className="chips">
      {INTERESTS.map(value => <button type="button" key={value} aria-pressed={interests.includes(value)} onClick={() => toggle(value)}>{value}</button>)}
    </div></fieldset>
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className="form-actions">
      <button type="button" className="ghost" onClick={onSkip}>{first ? 'Skip for now' : 'Cancel'}</button>
      <button className="primary" disabled={saving}>{saving ? 'Saving…' : first ? 'Save and enter the community' : 'Save profile'}</button>
    </div>
  </form>;
}

/* ---------- Signed-out landing page ---------- */
function Landing({ children }:{ children:React.ReactNode }) {
  return <>
    <SiteHeader/>
    <main id="main" className="landing">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow light">Diaspora Wealth Network · Community</p>
          <h1>Find your people.<br/><em>Build your next chapter.</em></h1>
          <p className="lede">Join free conversations with immigrants, diaspora professionals and entrepreneurs, led by Dr. Hauwa. DWN members also get exclusive premium channels.</p>
          <ul className="perks">
            <li><b>✓</b> Free channels for questions, introductions and opportunities</li>
            <li><b>✓</b> A welcome from Dr. Hauwa and a clear place to start</li>
            <li><b>✓</b> No password. Private and hidden from search engines</li>
          </ul>
          <div className="founder"><img src="/dr-hauwa-480.webp" alt="" width="52" height="52"/><span><b>Dr. Hauwa, PhD</b><br/>Founder, Diaspora Wealth Network</span></div>
        </div>
        <div className="auth-card">{children}</div>
      </section>
      <section className="inside">
        <p className="eyebrow">Inside the community</p>
        <h2>Six channels, one supportive space</h2>
        <div className="channel-grid">
          {[['Welcome', 'Introduce yourself and find your way around.', 'free'], ['General', 'Questions, introductions and community discussion.', 'free'],
            ['Opportunities', 'Useful opportunities and learning resources.', 'free'], ['Digital Income', 'Member discussions about digital income skills.', 'premium'],
            ['AI & Business', 'Practical AI and business workflows.', 'premium'], ['Real Estate', 'Property education and discussion.', 'premium']]
            .map(([name, description, tier]) => <div key={name} className={'channel-card ' + tier}>
              <span className="tier">{tier === 'free' ? 'Free' : '✦ DWN members'}</span><strong># {name}</strong><p>{description}</p></div>)}
        </div>
      </section>
      <section className="letter-section"><WelcomeLetter/></section>
      <GrowLinks/>
      <FaqSection/>
    </main>
    <SiteFooter/>
  </>;
}

/* ---------- App ---------- */
function App() {
  const [member, setMember] = useState<Member|null>(null); const [premium, setPremium] = useState(false);
  const [loading, setLoading] = useState(true); const [notice, setNotice] = useState(''); const [error, setError] = useState('');
  const [email, setEmail] = useState(''); const [displayName, setDisplayName] = useState('');
  const [turnstileToken, setTurnstileToken] = useState(''); const [resetNonce, setResetNonce] = useState(0);
  const [channels, setChannels] = useState<Channel[]>([]); const [channel, setChannel] = useState(''); const [view, setView] = useState<View>('home');
  const [messages, setMessages] = useState<Message[]>([]); const [thread, setThread] = useState<Message|null>(null);
  const [replies, setReplies] = useState<Message[]>([]); const [draft, setDraft] = useState(''); const [replyDraft, setReplyDraft] = useState('');
  const [file, setFile] = useState<File|null>(null); const [preview, setPreview] = useState(''); const fileInput = useRef<HTMLInputElement>(null);
  const [sidebar, setSidebar] = useState(false); const [panel, setPanel] = useState<'none'|'search'|'notifications'|'profile'|'onboarding'>('none');
  const [lightbox, setLightbox] = useState<Attachment|null>(null);
  const [query, setQuery] = useState(''); const [searchResults, setSearchResults] = useState<Array<Message & { slug:string; channel_name:string }>>([]);
  const [notifications, setNotifications] = useState<Notice[]>([]); const [content, setContent] = useState<Content[]>([]);
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const needsCheck = Boolean(import.meta.env.VITE_TURNSTILE_SITE_KEY);

  const refreshMe = useCallback(async () => {
    try { const data = await api<{ user:Member; premium:boolean }>('me'); setMember(data.user); setPremium(data.premium); }
    catch { setMember(null); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    const hash = location.hash.match(/^#token=([0-9a-f]{64})$/);
    if (!hash) { refreshMe(); return; }
    history.replaceState(null, '', location.pathname + location.search);
    send<{ ok:boolean }>('auth/consume', { token:hash[1] }).then(() => refreshMe())
      .catch(e => { setError(e.message); setLoading(false); });
  }, [refreshMe]);
  // Profile pop-up the first time a member arrives (skipping hides it for this visit only).
  useEffect(() => {
    let skipped = false; try { skipped = sessionStorage.getItem('dwn-onboarding-skipped') === '1'; } catch { /* optional */ }
    if (member && !member.onboarded && !skipped) setPanel(current => current === 'none' ? 'onboarding' : current);
  }, [member]);

  const refreshChannels = useCallback(async () => {
    if (!member) return;
    const data = await api<{ channels:Channel[]; premium:boolean }>('channels');
    setChannels(data.channels); setPremium(data.premium);
    setChannel(current => data.channels.some(c => c.slug === current) ? current : data.channels[0]?.slug || '');
  }, [member]);
  const refreshMessages = useCallback(async () => {
    if (!channel) return;
    const data = await api<{ messages:Message[] }>('channels/' + encodeURIComponent(channel) + '/messages'); setMessages(data.messages);
  }, [channel]);
  const refreshNotices = useCallback(async () => {
    if (!member) return;
    const [n, c] = await Promise.all([api<{ notifications:Notice[] }>('notifications'), api<{ content:Content[] }>('content')]);
    setNotifications(n.notifications); setContent(c.content);
  }, [member]);
  useEffect(() => { if (member) { refreshChannels().catch(e => setError(e.message)); refreshNotices().catch(() => {}); } }, [member, refreshChannels, refreshNotices]);
  useEffect(() => {
    if (!channel || view !== 'channel') return;
    refreshMessages().catch(e => setError(e.message));
    send('channels/' + encodeURIComponent(channel) + '/read', {}).catch(() => {});
    send('metrics', { kind:'channel_open', channel }).catch(() => {});
  }, [channel, view, refreshMessages]);
  useEffect(() => { bottom.current?.scrollIntoView({ block:'end' }); }, [messages.length, channel, view]);
  useEffect(() => {
    if (!member) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') { refreshChannels().catch(() => {}); if (view === 'channel') refreshMessages().catch(() => {}); refreshNotices().catch(() => {}); }
    }, 15000);
    return () => clearInterval(timer);
  }, [member, view, refreshChannels, refreshMessages, refreshNotices]);
  useEffect(() => {
    if (!member) return;
    const track = (event:MouseEvent) => {
      if ((event.target as HTMLElement).closest(`a[href="${MEMBERSHIP}"]`)) send('metrics', { kind:'upgrade_click' }).catch(() => {});
    };
    document.addEventListener('click', track); return () => document.removeEventListener('click', track);
  }, [member]);
  useEffect(() => {
    if (!member || !channel || view !== 'channel') return;
    let closed = false; let socket:WebSocket|undefined; let retry:number|undefined; let delay = 1000; let ping:number|undefined;
    const connect = () => {
      if (closed) return;
      const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${scheme}//${location.host}/api/community/channels/${encodeURIComponent(channel)}/live`);
      socket.onopen = () => { delay = 1000; ping = window.setInterval(() => { if (socket?.readyState === WebSocket.OPEN) socket.send('ping'); }, 30000); };
      socket.onmessage = event => {
        if (event.data === 'pong') return;
        try { const data = JSON.parse(event.data); if (data.type === 'changed') { refreshMessages().catch(() => {}); refreshChannels().catch(() => {}); } }
        catch { /* Ignore invalid relay events. */ }
      };
      socket.onclose = () => { if (ping) clearInterval(ping); if (!closed) { retry = window.setTimeout(connect, delay); delay = Math.min(delay * 2, 30000); } };
    };
    connect();
    return () => { closed = true; if (retry) clearTimeout(retry); if (ping) clearInterval(ping); socket?.close(); };
  }, [member, channel, view, refreshMessages, refreshChannels]);
  useEffect(() => {
    if (!thread) return;
    api<{ messages:Message[] }>('channels/' + encodeURIComponent(channel) + '/messages?parent=' + thread.id).then(d => setReplies(d.messages)).catch(e => setError(e.message));
  }, [thread, channel]);
  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) { setPreview(''); return; }
    const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url);
  }, [file]);

  async function signIn(e:React.FormEvent) {
    e.preventDefault();
    if (needsCheck && !turnstileToken) { setError('Tick the security check box first.'); return; }
    setBusy(true); setError(''); setNotice('');
    const website = new FormData(e.currentTarget as HTMLFormElement).get('website');
    // The Cloudflare token works once. Keep it when the server rejected the form before using it
    // (for example a missing display name), so the visitor only fixes the field instead of re-ticking the box.
    let reset = true;
    try {
      const response = await fetch('/api/community/auth/request', { method:'POST', credentials:'same-origin', cache:'no-store',
        headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ email, displayName, turnstileToken, website }) });
      const data = await response.json().catch(() => ({}));
      if (response.ok) setNotice(data.message);
      else { setError(data.error || `Request failed (${response.status})`); reset = response.headers.get('X-Check-Used') === '1' || response.status >= 500; }
    } catch { setError('Network problem. Please try again.'); }
    finally { setBusy(false); if (reset) { setTurnstileToken(''); setResetNonce(n => n + 1); } }
  }
  function pickFile(next:File|null) {
    setError('');
    if (!next) { setFile(null); return; }
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(next.type)) { setError('Only JPEG, PNG, WebP and PDF files are allowed.'); return; }
    if (next.size > 5 * 1024 * 1024) { setError('That file is over 5 MB. Please choose a smaller one.'); return; }
    setFile(next);
  }
  function clearFile() { setFile(null); if (fileInput.current) fileInput.current.value = ''; }
  async function post(body:string, parentId?:string) {
    const withFile = !!file && !parentId;
    if (!body.trim() && !withFile) return;
    setBusy(true); setError('');
    try {
      const attachmentIds:string[] = [];
      if (withFile && file) {
        const response = await fetch('/api/community/channels/' + encodeURIComponent(channel) + '/attachments', {
          method:'POST', credentials:'same-origin', headers:{ 'Content-Type':file.type, 'X-Filename':file.name }, body:file });
        const upload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(upload.error || 'Upload failed. Please try again.');
        attachmentIds.push(upload.attachment.id);
      }
      await send('channels/' + encodeURIComponent(channel) + '/messages', { body, clientId:crypto.randomUUID(), parentId, attachmentIds });
      if (withFile) clearFile();
      if (parentId) {
        setReplyDraft('');
        const d = await api<{ messages:Message[] }>('channels/' + encodeURIComponent(channel) + '/messages?parent=' + parentId); setReplies(d.messages);
      } else { setDraft(''); await refreshMessages(); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function react(message:Message, emoji:string) {
    try {
      await send('messages/' + message.id + '/react', { emoji }); await refreshMessages();
      if (thread) { const d = await api<{ messages:Message[] }>('channels/' + encodeURIComponent(channel) + '/messages?parent=' + thread.id); setReplies(d.messages); }
    } catch (e) { setError((e as Error).message); }
  }
  async function report(message:Message) {
    const reason = prompt('Please explain the concern (at least 8 characters):'); if (!reason) return;
    try { await send('messages/' + message.id + '/report', { reason }); setNotice('Report sent to the moderation team.'); } catch (e) { setError((e as Error).message); }
  }
  async function search() {
    try { const d = await api<{ results:Array<Message & { slug:string; channel_name:string }> }>('search?q=' + encodeURIComponent(query)); setSearchResults(d.results); }
    catch (e) { setError((e as Error).message); }
  }
  async function logout() { await send('auth/logout', {}).catch(() => {}); setMember(null); setChannels([]); setMessages([]); setView('home'); }
  function openChannel(slug:string) { setChannel(slug); setView('channel'); setSidebar(false); setThread(null); }
  function closeOnboarding() { try { sessionStorage.setItem('dwn-onboarding-skipped', '1'); } catch { /* optional */ } setPanel('none'); }

  function MessageView({ message }:{ message:Message }) {
    return <article className="message">
      <Avatar name={message.author_name} code={message.author_avatar} size={42}/>
      <div className="message-content">
        <div className="message-head"><strong title={message.author_bio || ''}>{message.author_name}</strong><time dateTime={message.created_at}>{time(message.created_at)}</time></div>
        {message.body && <p>{message.body}</p>}
        {message.attachments?.length > 0 && <div className="attachments">{message.attachments.map(a => a.content_type.startsWith('image/')
          ? <button type="button" key={a.id} className="image-attachment" onClick={() => setLightbox(a)} aria-label={`Open image ${a.filename}`}>
              <img src={'/api/community/attachments/' + a.id} alt={a.filename} loading="lazy"/></button>
          : <a key={a.id} className="file-attachment" href={'/api/community/attachments/' + a.id} download>📄 {a.filename} <small>{Math.ceil(a.byte_size / 1024)} KB</small></a>)}</div>}
        <div className="actions">
          {message.reactions.map(r => <button key={r.emoji} className="reacted" onClick={() => react(message, r.emoji)} aria-label={`React ${r.emoji}`}>{r.emoji} {r.n}</button>)}
          {['👍', '❤️', '👏', '🎉'].filter(e => !message.reactions.some(r => r.emoji === e)).map(e => <button key={e} onClick={() => react(message, e)} aria-label={`React ${e}`}>{e}</button>)}
          {!message.parent_id && <button onClick={() => setThread(message)}>💬 Reply{message.replies ? ` · ${message.replies}` : ''}</button>}
          <button onClick={() => report(message)}>Report</button>
        </div>
      </div>
    </article>;
  }

  if (loading) return <div className="loading-screen"><span className="spinner" aria-hidden="true"/>Opening the DWN community…</div>;

  if (!member) return <Landing>
    <h2>Join the community</h2>
    <p className="muted">Free to join. We email you a one-time sign-in link.</p>
    {notice && <p className="notice success" role="status">✉️ {notice} Check your inbox (and spam folder).</p>}
    {error && <p className="notice error" role="alert">{error}</p>}
    <form onSubmit={signIn}>
      <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com"/></label>
      <label>Display name <small>(needed the first time you join)</small><input type="text" minLength={2} maxLength={60} autoComplete="name" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="e.g. Amara Okafor"/></label>
      <label className="sr-only">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
      <TurnstileField onToken={setTurnstileToken} resetNonce={resetNonce}/>
      <button className="primary big" disabled={busy || (needsCheck && !turnstileToken)}>{busy ? 'Sending…' : 'Email me a sign-in link'}</button>
      {needsCheck && !turnstileToken && <p className="hint">Tick the security check box above to continue.</p>}
    </form>
    <p className="fine">No password needed. Your link is valid for 15 minutes. Joining does not opt you in to marketing email. <a href="/privacy-policy/">Privacy</a> · <a href="/terms/">Terms</a></p>
  </Landing>;

  const selected = channels.find(c => c.slug === channel);
  const unread = notifications.filter(n => !n.read_at).length;
  const steps = [
    { done: member.onboarded, label: 'Complete your profile', action: () => setPanel('profile') },
    { done: false, label: 'Introduce yourself in #Welcome', action: () => openChannel('welcome') },
    { done: false, label: `Reserve the free training (${NEXT_TRAINING})`, href: TRAINING },
    { done: false, label: 'Explore the AI training guide', href: '/ai-training/' },
  ];

  return <>
    <a href="#conversation" className="skip">Skip to messages</a>
    <SiteHeader member={member} premium={premium} onProfile={() => setPanel('profile')} onLogout={logout}/>
    <div className="shell">
      <aside className={'sidebar ' + (sidebar ? 'open' : '')} aria-label="Community channels">
        <div className="side-title"><strong>DWN Community</strong>{premium ? <span className="badge gold">✦ Member</span> : <span className="badge">Free</span>}</div>
        <button className={'channel ' + (view === 'home' ? 'active' : '')} onClick={() => { setView('home'); setSidebar(false); }}><span>🏠 Start here</span></button>
        <h2>Channels</h2>
        {channels.filter(c => c.tier === 'free').map(c => <button key={c.id} className={'channel ' + (view === 'channel' && channel === c.slug ? 'active' : '')} onClick={() => openChannel(c.slug)}>
          <span># {c.name}</span>{c.unread > 0 && <small>{c.unread}</small>}</button>)}
        <h2>DWN Premium</h2>
        {channels.filter(c => c.tier === 'premium').map(c => <button key={c.id} className={'channel ' + (view === 'channel' && channel === c.slug ? 'active' : '')} onClick={() => openChannel(c.slug)}>
          <span>✦ {c.name}</span>{c.unread > 0 && <small>{c.unread}</small>}</button>)}
        {!premium && <>{['Digital Income', 'AI & Business', 'Real Estate'].map(name => <a key={name} className="channel locked" href={MEMBERSHIP} target="_blank" rel="noreferrer" data-offer-id="dwn-membership" data-cta="community_locked_channel"><span>🔒 {name}</span></a>)}
          <a className="side-upgrade" href={MEMBERSHIP} target="_blank" rel="noreferrer" data-offer-id="dwn-membership" data-cta="community_upgrade">Unlock premium with DWN ↗</a></>}
        <div className="side-bottom">
          <button className="channel" onClick={() => setPanel('search')}>🔍 Search</button>
          <button className="channel" onClick={() => setPanel('notifications')}>🔔 Notifications{unread ? <small>{unread}</small> : null}</button>
        </div>
      </aside>
      {sidebar && <div className="scrim" onClick={() => setSidebar(false)} aria-hidden="true"/>}

      <main className="main" id="conversation">
        <header className="top">
          <button className="mobile-toggle" onClick={() => setSidebar(!sidebar)} aria-label="Show channels">☰</button>
          <div className="top-title"><h1>{view === 'home' ? 'Start here' : <># {selected?.name || 'Community'}</>}</h1>
            <p>{view === 'home' ? `Welcome, ${member.displayName.split(' ')[0]}` : selected?.description}</p></div>
          <button className="icon-button" onClick={() => setPanel('search')} aria-label="Search">🔍</button>
          <button className="icon-button" onClick={() => setPanel('notifications')} aria-label="Notifications">🔔{unread ? <small>{unread}</small> : null}</button>
        </header>
        {error && <p className="notice error floating" role="alert">{error} <button className="link" onClick={() => setError('')}>Dismiss</button></p>}
        {notice && <p className="notice success floating" role="status">{notice} <button className="link" onClick={() => setNotice('')}>Dismiss</button></p>}

        {view === 'home' ? <div className="home">
          <section className="home-hero">
            <div><p className="eyebrow light">You are in</p><h2>Welcome to DWN, {member.displayName.split(' ')[0]} 👋</h2>
              <p>This is your home in the community. Read Dr. Hauwa’s note, finish the checklist, then jump into the conversation.</p>
              <button className="accent" onClick={() => openChannel('welcome')}>Say hello in #Welcome →</button></div>
            <Avatar name={member.displayName} code={member.avatar} size={96}/>
          </section>
          <div className="home-grid">
            <WelcomeLetter compact/>
            <section className="checklist" aria-labelledby="checklist-title">
              <h2 id="checklist-title">Your first steps</h2>
              <ol>{steps.map(step => <li key={step.label} className={step.done ? 'done' : ''}>
                <span className="tick" aria-hidden="true">{step.done ? '✓' : ''}</span>
                {step.href ? <a href={step.href} target={step.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">{step.label}</a>
                  : <button className="link" onClick={step.action}>{step.label}</button>}
              </li>)}</ol>
              {content.length > 0 && <><h3>What’s happening</h3>{content.slice(0, 3).map(c => <article key={c.id} className="card">
                <strong>{c.title}</strong><small> · {c.kind}</small><p>{c.body}</p>{c.url && <a href={c.url} target="_blank" rel="noreferrer">Open ↗</a>}</article>)}</>}
            </section>
          </div>
          <GrowLinks premium={premium}/>
          <FaqSection/>
          <SiteFooter/>
        </div> : <>
          <div className="conversation">
            <div className="pinned"><img src="/dr-hauwa-480.webp" alt="" width="40" height="40"/>
              <div><span className="pin-label">📌 Pinned by Dr. Hauwa</span><p>{CHANNEL_PINS[channel] || selected?.description}</p></div></div>
            {messages.length ? messages.map(m => <MessageView key={m.id} message={m}/>)
              : <div className="empty"><span>💬</span><strong>No messages yet</strong><p>Be the first to start the conversation in #{selected?.name}.</p></div>}
            <div ref={bottom}/>
          </div>
          <form className="composer" onSubmit={e => { e.preventDefault(); post(draft); }}>
            {file && <div className="file-chip">{preview ? <img src={preview} alt=""/> : <span className="pdf">PDF</span>}
              <span>{file.name}<small>{Math.ceil(file.size / 1024)} KB</small></span>
              <button type="button" onClick={clearFile} aria-label="Remove attachment">✕</button></div>}
            <div className="composer-box">
              <label className="attach" title="Attach image or PDF (5 MB max)"><span aria-hidden="true">📎</span><span className="sr-only">Attach image or PDF</span>
                <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => pickFile(e.target.files?.[0] || null)}/></label>
              <label htmlFor="message-input" className="sr-only">Message {selected?.name}</label>
              <textarea id="message-input" value={draft} onChange={e => setDraft(e.target.value)} maxLength={4000} rows={1}
                placeholder={`Message #${selected?.name || 'community'}`}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); post(draft); } }}/>
              <button className="send" disabled={busy || (!draft.trim() && !file)} aria-label="Send">{busy ? '…' : '➤'}</button>
            </div>
            <small className="composer-note">Enter to send · Shift+Enter for a new line · Be respectful. Share knowledge, not guarantees.</small>
          </form>
        </>}
      </main>

      <aside className="right">
        <div className="profile-card">
          <Avatar name={member.displayName} code={member.avatar} size={64}/>
          <strong>{member.displayName}</strong>
          <p>{member.bio || 'Add a short bio so members know who you are.'}</p>
          {member.interests.length > 0 && <div className="chips static">{member.interests.map(i => <span key={i}>{i}</span>)}</div>}
          <button className="ghost small" onClick={() => setPanel('profile')}>Edit profile</button>
        </div>
        <a className="side-card" href={TRAINING} target="_blank" rel="noreferrer"><small>Free training</small><strong>{NEXT_TRAINING}</strong><span>{NEXT_TRAINING_TIMES}</span><em>Reserve ↗</em></a>
        {!premium && <div className="upgrade"><p className="eyebrow light">DWN membership</p><h2>Go further with DWN</h2>
          <p>Unlock the premium channels, mentorship and education across 18 income pathways.</p>
          <a href={MEMBERSHIP} target="_blank" rel="noreferrer" data-offer-id="dwn-membership" data-cta="community_rail_membership">Become a member ↗</a></div>}
        <a className="side-card" href={AWN} target="_blank" rel="noreferrer"><small>For Africa</small><strong>African Wealth Network</strong><span>Dr. Hauwa’s classroom for people in Africa.</span><em>Join AWN ↗</em></a>
      </aside>
    </div>

    {lightbox && <div className="dialog-backdrop" role="presentation" onClick={() => setLightbox(null)}>
      <div className="lightbox" role="dialog" aria-modal="true" aria-label={lightbox.filename} onClick={e => e.stopPropagation()}>
        <img src={'/api/community/attachments/' + lightbox.id} alt={lightbox.filename}/>
        <div><span>{lightbox.filename}</span><a href={'/api/community/attachments/' + lightbox.id} download>Download</a><button onClick={() => setLightbox(null)}>Close</button></div>
      </div></div>}

    {thread && <div className="dialog-backdrop" role="presentation" onClick={() => setThread(null)}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Thread replies" onClick={e => e.stopPropagation()}>
        <header><h2>Thread</h2><button aria-label="Close thread" onClick={() => setThread(null)}>×</button></header>
        <MessageView message={thread}/>{replies.map(r => <MessageView key={r.id} message={r}/>)}
        <form className="reply" onSubmit={e => { e.preventDefault(); post(replyDraft, thread.id); }}>
          <label>Reply<textarea value={replyDraft} onChange={e => setReplyDraft(e.target.value)} maxLength={4000}/></label>
          <button className="primary" disabled={busy || !replyDraft.trim()}>Reply</button></form>
      </div></div>}

    {panel !== 'none' && <div className="dialog-backdrop" role="presentation" onClick={() => panel === 'onboarding' ? closeOnboarding() : setPanel('none')}>
      <div className={'dialog' + (panel === 'onboarding' || panel === 'profile' ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={panel} onClick={e => e.stopPropagation()}>
        {panel !== 'onboarding' && <header><h2>{panel === 'search' ? 'Search community' : panel === 'notifications' ? 'Notifications' : 'Your profile'}</h2>
          <button aria-label="Close" onClick={() => setPanel('none')}>×</button></header>}
        {panel === 'search' && <><form className="search" onSubmit={e => { e.preventDefault(); search(); }}>
          <label className="sr-only" htmlFor="search-input">Search messages</label>
          <input id="search-input" value={query} onChange={e => setQuery(e.target.value)} minLength={2} placeholder="Search messages…" autoFocus/>
          <button className="primary">Search</button></form>
          <div className="search-results">{searchResults.map(r => <button key={r.id} onClick={() => { openChannel(r.slug); setPanel('none'); }}>
            <Avatar name={r.author_name} code={r.author_avatar} size={32}/><span><strong>#{r.channel_name} · {r.author_name}</strong><p>{r.body}</p></span></button>)}</div></>}
        {panel === 'notifications' && (notifications.length ? notifications.map(n => <article key={n.id} className="card"><strong>{n.text}</strong>
          <small> · {time(n.created_at)}</small><div className="card-actions">
          {!n.read_at && <button className="ghost small" onClick={async () => { await send('notifications/' + n.id + '/read', {}); refreshNotices(); }}>Mark read</button>}
          {n.slug && <button className="ghost small" onClick={() => { openChannel(n.slug!); setPanel('none'); }}>Open channel</button>}</div></article>)
          : <p className="muted">You are all caught up.</p>)}
        {(panel === 'profile' || panel === 'onboarding') && <ProfileForm member={member} first={panel === 'onboarding'}
          onSaved={() => { setPanel('none'); setNotice(panel === 'onboarding' ? 'Welcome! Your profile is ready.' : 'Profile saved.'); refreshMe(); }}
          onSkip={() => panel === 'onboarding' ? closeOnboarding() : setPanel('none')}/>}
      </div></div>}
  </>;
}
createRoot(document.getElementById('community-root')!).render(<App/>);
