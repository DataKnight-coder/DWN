import test from 'node:test';
import assert from 'node:assert/strict';
import { sendLeadAlert, isHighIntent, alertRecipients, renderAlert } from '../server/alerts.mjs';

const env = { EMAIL_SENDING_ENABLED: 'true', RESEND_API_KEY: 'k', ADMIN_EMAILS: 'Owner@Example.com, other@example.com' };
const lead = (over = {}) => ({ email: 'a@b.co', firstName: 'Ada', source: 'consultation', requestId: 'r1', interest: '', message: 'Hello <b>', marketingConsent: false, ...over });

test('high-intent leads are recognised', () => {
  assert.equal(isHighIntent(lead()), true);
  assert.equal(isHighIntent(lead({ source: 'free_guide_popup', interest: 'DWN Membership' })), true);
  assert.equal(isHighIntent(lead({ source: 'free_guide_popup', interest: 'AI' })), false);
  assert.equal(isHighIntent(lead({ source: 'newsletter' })), false);
});

test('alerts go to the owners only, with escaped content and the lead as reply-to', async () => {
  const calls = [];
  const stub = async (url, init) => { calls.push(JSON.parse(init.body)); return Response.json({ id: 'x' }); };
  assert.deepEqual(alertRecipients(env), ['owner@example.com', 'other@example.com']);
  assert.equal((await sendLeadAlert(env, lead(), stub)).status, 'sent');
  assert.deepEqual(calls[0].to, ['owner@example.com', 'other@example.com']);
  assert.equal(calls[0].reply_to, 'a@b.co');
  assert.match(calls[0].html, /Hello &lt;b&gt;/); assert.match(renderAlert(lead()).text, /Email: a@b\.co/);
});

test('alerts stay off when disabled, not high intent, or failing, and never throw', async () => {
  const stub = async () => { throw new Error('boom'); };
  assert.equal((await sendLeadAlert({}, lead(), stub)).status, 'off');
  assert.equal((await sendLeadAlert({ ...env, LEAD_ALERTS: 'false' }, lead(), stub)).status, 'off');
  assert.equal((await sendLeadAlert(env, lead({ source: 'free_guide_popup', interest: 'AI' }), stub)).status, 'not_high_intent');
  assert.equal((await sendLeadAlert({ ...env, ADMIN_EMAILS: '' }, lead(), stub)).status, 'no_recipients');
  assert.equal((await sendLeadAlert(env, lead(), stub)).status, 'failed');
});
