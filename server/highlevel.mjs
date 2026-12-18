// Optional mirror of consented leads into HighLevel (LeadConnector). Off unless all three settings exist:
// HIGHLEVEL_ENABLED=true, HIGHLEVEL_TOKEN (private integration token, secret), HIGHLEVEL_LOCATION_ID.
// It never blocks or fails the lead form: errors are logged and ignored. Only people who ticked marketing consent
// (and are not on the suppression list) are sent. The site's own database stays the source of truth.

const API = 'https://services.leadconnectorhq.com';
const VERSION = '2021-07-28';

// Ids of the fields and the pipeline created in the Diaspora Wealth Network HighLevel account (not secrets).
export const HL = {
  pipelineId: 'hnUFFzJixRzQLVLgopEf',
  newLeadStageId: '6bc46652-e4ea-4838-abcd-ace9e4935dfd',
  fields: {
    mainInterest: 'GgGX6Z23L4J594LTkErt',
    sourcePage: 'It2EWKJfYjmffq7S4tG4',
    utmSource: '0JHXtXrHxDlho4frvH38',
    utmMedium: 'l1D6O7wlJZMeopikCozm',
    utmCampaign: 'HEKdEhZTSmE9OkgdHRVI',
    offerOfInterest: '8jgBW5eGzOsRw6YvqTmf',
  },
};

const interestTags = {
  'Digital Income': 'interest-online-income',
  AI: 'interest-ai-skills',
  Cybersecurity: 'interest-careers',
  'Real Estate': 'interest-real-estate',
};

export function highlevelEnabled(env) {
  return env.HIGHLEVEL_ENABLED === 'true' && Boolean(env.HIGHLEVEL_TOKEN) && Boolean(env.HIGHLEVEL_LOCATION_ID);
}

export function tagsFor(lead) {
  const tags = ['source-website'];
  if (lead.source === 'free_guide_popup') tags.push('source-popup');
  if (String(lead.attribution?.utm_source || '').toLowerCase() === 'meta') tags.push('source-meta-ad');
  if (interestTags[lead.interest]) tags.push(interestTags[lead.interest]);
  if (lead.source === 'ai_training') tags.push('interest-ai-skills');
  return [...new Set(tags)];
}

export function contactBody(lead, locationId) {
  const f = HL.fields;
  const values = [
    [f.mainInterest, lead.interest],
    [f.sourcePage, lead.landingPage],
    [f.utmSource, lead.attribution?.utm_source],
    [f.utmMedium, lead.attribution?.utm_medium],
    [f.utmCampaign, lead.attribution?.utm_campaign],
    [f.offerOfInterest, ['DWN Membership', 'Personal Mentorship'].includes(lead.interest) ? lead.interest : ''],
  ];
  return {
    locationId,
    email: lead.email,
    firstName: lead.firstName || undefined,
    source: 'drhauwaphd.ca',
    // No tags here: the upsert would overwrite every tag the contact already has. Tags go through "add tags" below.
    customFields: values.filter(([, value]) => value).map(([id, fieldValue]) => ({ id, fieldValue })),
  };
}

// Tells HighLevel "do not email" for an address that unsubscribed or was suppressed on the website.
// Same guards as pushLead: off unless configured, never throws, never blocks the unsubscribe itself.
export async function suppressInHighLevel(env, email, fetchImpl = fetch) {
  if (!highlevelEnabled(env)) return 'skipped';
  const headers = { Authorization: `Bearer ${env.HIGHLEVEL_TOKEN}`, Version: VERSION, 'Content-Type': 'application/json' };
  try {
    const res = await fetchImpl(`${API}/contacts/upsert`, { method: 'POST', headers, body: JSON.stringify({
      locationId: env.HIGHLEVEL_LOCATION_ID, email,
      dndSettings: { email: { status: 'active', message: 'Unsubscribed on drhauwaphd.ca', code: 'OPTED_OUT' } },
    }) });
    if (!res.ok) { console.error('HighLevel suppression failed', res.status); return 'failed'; }
    const data = await res.json();
    const contactId = data?.contact?.id;
    if (contactId) await fetchImpl(`${API}/contacts/${encodeURIComponent(contactId)}/tags`, { method: 'POST', headers, body: JSON.stringify({ tags: ['unsubscribed'] }) });
    return 'sent';
  } catch (error) {
    console.error('HighLevel suppression failed', error?.message);
    return 'failed';
  }
}

export async function pushLead(env, lead, fetchImpl = fetch) {
  if (!highlevelEnabled(env) || !lead.marketingConsent) return 'skipped';
  if (env.DB) {
    const suppressed = await env.DB.prepare('SELECT email FROM suppressions WHERE email=?').bind(lead.email).first();
    if (suppressed) return 'suppressed';
  }
  const headers = { Authorization: `Bearer ${env.HIGHLEVEL_TOKEN}`, Version: VERSION, 'Content-Type': 'application/json' };
  const locationId = env.HIGHLEVEL_LOCATION_ID;
  try {
    const res = await fetchImpl(`${API}/contacts/upsert`, { method: 'POST', headers, body: JSON.stringify(contactBody(lead, locationId)) });
    if (!res.ok) { console.error('HighLevel contact failed', res.status); return 'failed'; }
    const data = await res.json();
    const contactId = data?.contact?.id;
    if (contactId) {
      // Adds tags without removing the ones already on the contact.
      const tagged = await fetchImpl(`${API}/contacts/${encodeURIComponent(contactId)}/tags`, { method: 'POST', headers, body: JSON.stringify({ tags: tagsFor(lead) }) });
      if (!tagged.ok) console.error('HighLevel tags failed', tagged.status);
    }
    if (contactId && data.new !== false) {
      const opp = await fetchImpl(`${API}/opportunities/upsert`, { method: 'POST', headers, body: JSON.stringify({
        locationId, contactId, pipelineId: HL.pipelineId, pipelineStageId: HL.newLeadStageId,
        name: lead.firstName || lead.email, status: 'open',
      }) });
      if (!opp.ok) console.error('HighLevel opportunity failed', opp.status);
    }
    return 'sent';
  } catch (error) {
    console.error('HighLevel push failed', error?.message);
    return 'failed';
  }
}
