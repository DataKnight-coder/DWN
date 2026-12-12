import test from 'node:test';
import assert from 'node:assert/strict';
import { pushLead, tagsFor, contactBody, highlevelEnabled, suppressInHighLevel } from '../server/highlevel.mjs';

test('unsubscribe sync marks the contact do-not-email, and does nothing when off', async () => {
  const calls = [];
  const f = async (url, init) => { calls.push({ url, body: init.body }); return { ok: true, json: async () => ({ contact: { id: 'c9' } }) }; };
  const on = { HIGHLEVEL_ENABLED: 'true', HIGHLEVEL_TOKEN: 't', HIGHLEVEL_LOCATION_ID: 'loc' };
  assert.equal(await suppressInHighLevel({}, 'a@example.com', f), 'skipped');
  assert.equal(calls.length, 0);
  assert.equal(await suppressInHighLevel(on, 'a@example.com', f), 'sent');
  assert.ok(calls[0].body.includes('"OPTED_OUT"') && calls[0].body.includes('"active"'));
  assert.ok(calls[1].url.endsWith('/contacts/c9/tags'));
  assert.equal(await suppressInHighLevel(on, 'a@example.com', async () => { throw new Error('x'); }), 'failed');
});

const lead = { email: 'a@example.com', firstName: 'Ada', source: 'free_guide_popup', interest: 'Real Estate',
  landingPage: '/blog/x', marketingConsent: true,
  attribution: { utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: 'lead_home_f1' } };
const env = { HIGHLEVEL_ENABLED: 'true', HIGHLEVEL_TOKEN: 't', HIGHLEVEL_LOCATION_ID: 'loc' };

test('off by default and without consent nothing is sent', async () => {
  let calls = 0; const f = async () => { calls++; return { ok: true, json: async () => ({}) }; };
  assert.equal(highlevelEnabled({}), false);
  assert.equal(await pushLead({}, lead, f), 'skipped');
  assert.equal(await pushLead(env, { ...lead, marketingConsent: false }, f), 'skipped');
  assert.equal(calls, 0);
});

test('tags and fields follow the lead', () => {
  assert.deepEqual(tagsFor(lead), ['source-website', 'source-popup', 'source-meta-ad', 'interest-real-estate']);
  const body = contactBody(lead, 'loc');
  assert.equal(body.email, 'a@example.com');
  assert.equal(body.customFields.length, 5);
  assert.equal(body.tags, undefined);
  assert.ok(!JSON.stringify(body).includes('phone'));
});

test('suppressed people are never sent', async () => {
  const db = { prepare: () => ({ bind: () => ({ first: async () => ({ email: 'a@example.com' }) }) }) };
  let calls = 0; const f = async () => { calls++; return { ok: true, json: async () => ({}) }; };
  assert.equal(await pushLead({ ...env, DB: db }, lead, f), 'suppressed');
  assert.equal(calls, 0);
});

test('a HighLevel failure never throws', async () => {
  const boom = async () => { throw new Error('network'); };
  assert.equal(await pushLead(env, lead, boom), 'failed');
  const bad = async () => ({ ok: false, status: 500 });
  assert.equal(await pushLead(env, lead, bad), 'failed');
});

test('a new consented lead creates a contact then an opportunity', async () => {
  const urls = [];
  const f = async url => { urls.push(url); return { ok: true, json: async () => ({ new: true, contact: { id: 'c1' } }) }; };
  assert.equal(await pushLead(env, lead, f), 'sent');
  assert.equal(urls.length, 3);
  assert.ok(urls[0].endsWith('/contacts/upsert') && urls[1].endsWith('/contacts/c1/tags') && urls[2].endsWith('/opportunities/upsert'));
});

test('a returning contact keeps its tags and gets no second pipeline card', async () => {
  const calls = [];
  const f = async (url, init) => { calls.push({ url, body: init.body }); return { ok: true, json: async () => ({ new: false, contact: { id: 'c1' } }) }; };
  assert.equal(await pushLead(env, lead, f), 'sent');
  assert.equal(calls.length, 2);
  assert.ok(!calls[0].body.includes('"tags"'), 'upsert must not send tags (it would overwrite them)');
  assert.ok(calls[1].url.endsWith('/contacts/c1/tags'));
});
