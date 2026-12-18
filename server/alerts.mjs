// Internal alert to the site owners when a high-intent lead arrives, so they can reply personally and quickly.
// Goes only to the admin addresses (LEAD_ALERT_EMAILS, else ADMIN_EMAILS), never to the lead. Off when
// LEAD_ALERTS === 'false', or when email sending is not enabled. Never throws, never blocks lead capture.

const FROM_DEFAULT = 'DWN website <hello@mail.drhauwaphd.ca>';
const SOURCE_LABELS = {
  consultation: 'Strategy session / consultation request',
  community: 'Community enquiry',
  ai_training: 'AI training enquiry',
  free_guide_popup: 'Free guide popup',
};
const HIGH_INTENT_INTERESTS = new Set(['Personal Mentorship', 'DWN Membership']);

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function isHighIntent(lead) {
  if (['consultation', 'community', 'ai_training'].includes(lead.source)) return true;
  return lead.source === 'free_guide_popup' && HIGH_INTENT_INTERESTS.has(lead.interest);
}

export function alertRecipients(env) {
  const raw = String(env.LEAD_ALERT_EMAILS || env.ADMIN_EMAILS || '');
  return [...new Set(raw.toLowerCase().split(',').map(item => item.trim()).filter(item => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item)))];
}

export function renderAlert(lead) {
  const label = SOURCE_LABELS[lead.source] || lead.source;
  const rows = [
    ['Name', lead.firstName || '(not given)'], ['Email', lead.email], ['Form', label],
    ['Interest', lead.interest || '(none)'], ['Country', lead.country || ''], ['Message', lead.message || ''],
    ['Agreed to emails', lead.marketingConsent ? 'Yes' : 'No'],
  ].filter(([, value]) => value);
  const subject = `New ${lead.source === 'free_guide_popup' ? 'interested lead' : 'enquiry'}: ${lead.firstName || lead.email}`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:15px;color:#091A16;max-width:520px">
<p style="margin:0 0 12px"><b>${esc(label)}</b>. Reply to them personally while the interest is fresh.</p>
<table style="border-collapse:collapse;width:100%">${rows.map(([key, value]) =>
    `<tr><td style="padding:6px 10px;border-bottom:1px solid #e6e2d8;color:#5b6a63;width:140px">${esc(key)}</td><td style="padding:6px 10px;border-bottom:1px solid #e6e2d8">${esc(value)}</td></tr>`).join('')}</table>
<p style="margin:14px 0 0;color:#5b6a63;font-size:13px">Internal alert from drhauwaphd.ca. It was not sent to the visitor.</p></div>`;
  const text = [`${label}. Reply to them personally while the interest is fresh.`, ...rows.map(([key, value]) => `${key}: ${value}`)].join('\n');
  return { subject, html, text };
}

export async function sendLeadAlert(env, lead, fetchImpl = fetch) {
  try {
    if (env.LEAD_ALERTS === 'false' || env.EMAIL_SENDING_ENABLED !== 'true' || !env.RESEND_API_KEY) return { status: 'off' };
    if (!isHighIntent(lead)) return { status: 'not_high_intent' };
    const to = alertRecipients(env);
    if (!to.length) return { status: 'no_recipients' };
    const message = renderAlert(lead);
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `alert:${lead.requestId}` },
      body: JSON.stringify({ from: env.ALERT_FROM || FROM_DEFAULT, to, reply_to: lead.email, subject: message.subject, html: message.html, text: message.text }),
    });
    return { status: response.ok ? 'sent' : 'failed' };
  } catch (error) {
    console.error('Lead alert failed', error?.message);
    return { status: 'failed' };
  }
}
