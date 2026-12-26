// One-off service emails to a fixed list of people who registered for something (a class reminder, for example).
// The list and the text are rows in D1. Runs from the cron endpoint and does nothing unless email sending is on.
// Nobody is emailed twice: a row is claimed before sending, only a definite rejection returns it to the queue,
// and each batch carries an idempotency key. Nothing is sent after expires_at.
const FROM_DEFAULT = 'Dr. Hauwa | Diaspora Wealth Network <hello@mail.drhauwaphd.ca>';
const REPLY_TO_DEFAULT = 'hello@drhauwaphd.ca';
const UNSUBSCRIBE_URL = 'https://drhauwaphd.ca/#unsubscribe';
const BATCH = 20;
const MAX_BATCHES = 9;
const MAX_ATTEMPTS = 5;

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function renderBroadcast(b, firstName, postalAddress) {
  const name = String(firstName || '').trim() || 'there';
  const paragraphs = [`Hi ${name},`, ...JSON.parse(b.paragraphs_json)];
  const lines = value => esc(value).replace(/\n/g, '<br>');
  const html = `<!doctype html><html lang="en-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(b.subject)}</title></head>
<body style="margin:0;padding:0;background:#F4F1EA;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#091A16;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F4F1EA;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="background:#0E3328;padding:20px 28px;color:#F4F1EA;font-size:18px;font-weight:800;">DR. HAUWA <span style="color:#D4F670;">|</span> Diaspora Wealth Network</td></tr>
<tr><td style="padding:32px 28px 8px;"><h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:#0E3328;">${esc(b.heading)}</h1>
${paragraphs.map(p => `<p style="margin:0 0 14px;font-size:16px;line-height:1.6;">${lines(p)}</p>`).join('\n')}</td></tr>
<tr><td style="padding:8px 28px 24px;"><a href="${esc(b.cta_url)}" style="display:inline-block;background:#D4F670;color:#0E3328;font-weight:700;font-size:16px;text-decoration:none;padding:14px 28px;border-radius:999px;">${esc(b.cta_label)}</a>
${b.note ? `<p style="margin:18px 0 0;font-size:15px;line-height:1.6;color:#3b4a43;">${lines(b.note)}</p>` : ''}</td></tr>
<tr><td style="padding:18px 28px 26px;border-top:1px solid #e6e2d8;font-size:12px;line-height:1.6;color:#5b6a63;">${esc(b.reason)}<br>${esc(postalAddress)} · <a href="${UNSUBSCRIBE_URL}" style="color:#0E3328;">Unsubscribe</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = [...paragraphs, `${b.cta_label}: ${b.cta_url}`, b.note || '', `${b.reason}\n${postalAddress}\nUnsubscribe: ${UNSUBSCRIBE_URL}`].filter(Boolean).join('\n\n');
  return { subject: b.subject, html, text };
}

async function digest(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return [...bytes].slice(0, 16).map(x => x.toString(16).padStart(2, '0')).join('');
}

export async function runBroadcasts(env, now = new Date(), fetchImpl = fetch, pause = ms => new Promise(r => setTimeout(r, ms))) {
  const totals = { sent: 0, failed: 0 };
  if (env.EMAIL_SENDING_ENABLED !== 'true' || !env.RESEND_API_KEY || !String(env.EMAIL_POSTAL_ADDRESS || '').trim()) return totals;
  const db = env.DB, at = now.toISOString();
  const { results: due } = await db.prepare(`SELECT * FROM broadcasts b WHERE status='ready' AND send_at<=? AND expires_at>?
    AND EXISTS (SELECT 1 FROM broadcast_recipients r WHERE r.broadcast_id=b.id AND r.status='pending') ORDER BY send_at`).bind(at, at).all();
  let batches = 0, size = BATCH;
  for (const b of due || []) {
    await db.prepare(`UPDATE broadcast_recipients SET status='suppressed' WHERE broadcast_id=? AND status='pending'
      AND email IN (SELECT lower(email) FROM suppressions)`).bind(b.id).run();
    while (batches < MAX_BATCHES) {
      if (batches) await pause(600);
      batches++;
      const { results: people } = await db.prepare(`UPDATE broadcast_recipients SET status='sending',attempts=attempts+1
        WHERE broadcast_id=?1 AND email IN (SELECT email FROM broadcast_recipients WHERE broadcast_id=?1 AND status='pending'
        ORDER BY priority,email LIMIT ${size}) RETURNING email,first_name,attempts`).bind(b.id).all();
      if (!people?.length) break;
      people.sort((x, y) => (x.email < y.email ? -1 : 1));
      // One statement per batch: the free plan caps D1 queries per run.
      const finish = (status, info, ids = [], refund = 0) => {
        const rows = JSON.stringify(people.map((p, i) => ({ e: p.email, id: ids[i] || null })));
        return db.prepare(`UPDATE broadcast_recipients SET status=CASE WHEN ?1='pending' AND attempts-?6>=${MAX_ATTEMPTS} THEN 'failed' ELSE ?1 END,attempts=attempts-?6,
          error=?2,sent_at=?3,provider_id=(SELECT json_extract(j.value,'$.id') FROM json_each(?4) j WHERE json_extract(j.value,'$.e')=email)
          WHERE broadcast_id=?5 AND email IN (SELECT json_extract(value,'$.e') FROM json_each(?4))`)
          .bind(status, info, status === 'sent' ? at : null, rows, b.id, refund).run();
      };
      let response, result;
      try {
        response = await fetchImpl('https://api.resend.com/emails/batch', {
          method: 'POST',
          headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json',
            'Idempotency-Key': `bc:${b.id}:${await digest(people.map(p => p.email).join(','))}` },
          body: JSON.stringify(people.map(p => ({ from: env.EMAIL_FROM || FROM_DEFAULT, to: [p.email], reply_to: env.EMAIL_REPLY_TO || REPLY_TO_DEFAULT,
            ...renderBroadcast(b, p.first_name, env.EMAIL_POSTAL_ADDRESS),
            headers: { 'List-Unsubscribe': `<mailto:hello@drhauwaphd.ca?subject=Unsubscribe>, <${UNSUBSCRIBE_URL}>` } }))),
        });
        result = await response.json().catch(() => ({}));
      } catch (error) {
        // Unknown outcome: do not requeue, so nobody can receive a second copy.
        await finish('failed', `unknown outcome: ${String(error?.message).slice(0, 150)}`);
        totals.failed += people.length;
        break;
      }
      const quota = response.headers.get('x-resend-daily-quota');
      const info = response.ok ? `ok; daily quota used: ${quota ?? 'not reported'}` : `${response.status} ${String(result.name || '')}: ${String(result.message || '').slice(0, 150)}`;
      await db.prepare('UPDATE broadcasts SET last_info=? WHERE id=?').bind(`${at} ${info}`, b.id).run();
      if (response.ok) {
        await finish('sent', null, (result.data || []).map(x => x.id));
        totals.sent += people.length;
      } else {
        // Over a limit: nobody in the batch was sent. Try fewer people to use what is left of the day's
        // allowance; anyone remaining stays queued (without losing an attempt) for the next run.
        const limited = response.status === 429;
        await finish('pending', info, [], limited ? 1 : 0);
        size = Math.floor(size / 2);
        if (!limited || !size) { totals.failed += people.length; return totals; }
      }
    }
  }
  return totals;
}
