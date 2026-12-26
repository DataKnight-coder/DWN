import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { runBroadcasts, renderBroadcast } from '../server/broadcast.mjs';

function setup(count) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('CREATE TABLE suppressions(email TEXT PRIMARY KEY)');
  sqlite.exec(readFileSync(new URL('../migrations/0010_broadcasts.sql', import.meta.url), 'utf8'));
  const db = { prepare(sql) { let args = []; return { bind(...v) { args = v; return this; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }; },
    async all() { return { results: sqlite.prepare(sql).all(...args) }; } }; },
    async batch(list) { for (const s of list) await s.run(); } };
  sqlite.prepare(`INSERT INTO broadcasts(id,subject,heading,paragraphs_json,cta_label,cta_url,note,reason,send_at,expires_at)
    VALUES('b','S','H','["One\\nTwo"]','Join','https://x.test/j?a=1&b=2','N','R','2026-12-26T18:00:00.000Z','2026-12-26T20:00:00.000Z')`).run();
  for (let i = 0; i < count; i++) sqlite.prepare("INSERT INTO broadcast_recipients(broadcast_id,email,first_name) VALUES('b',?,?)").run(`p${String(i).padStart(3, '0')}@x.test`, `P${i}`);
  const env = { DB: db, EMAIL_SENDING_ENABLED: 'true', RESEND_API_KEY: 'k', EMAIL_POSTAL_ADDRESS: 'Addr' };
  const tally = () => Object.fromEntries(sqlite.prepare('SELECT status,count(*) n FROM broadcast_recipients GROUP BY status').all().map(r => [r.status, r.n]));
  return { sqlite, env, tally };
}
const noWait = async () => {};
const ok = calls => async (_u, o) => { const m = JSON.parse(o.body); calls.push(...m.map(x => x.to[0])); return new Response(JSON.stringify({ data: m.map((_, i) => ({ id: `i${i}` })) }), { status: 200 }); };

test('everyone gets exactly one email, only inside the time window, and unsubscribed people get none', async () => {
  const { sqlite, env, tally } = setup(108); const calls = [];
  sqlite.prepare("INSERT INTO suppressions VALUES('p005@x.test')").run();
  await runBroadcasts(env, new Date('2026-12-26T17:59:00Z'), ok(calls), noWait); assert.equal(calls.length, 0, 'not before send_at');
  await runBroadcasts(env, new Date('2026-12-26T18:00:30Z'), ok(calls), noWait);
  await runBroadcasts(env, new Date('2026-12-26T18:10:30Z'), ok(calls), noWait);
  assert.equal(calls.length, 107); assert.equal(new Set(calls).size, 107); assert.ok(!calls.includes('p005@x.test'));
  assert.deepEqual(tally(), { sent: 107, suppressed: 1 });
});
test('a quota rejection keeps people queued; nothing is sent after the class starts', async () => {
  const { env, tally } = setup(30); const calls = [];
  await runBroadcasts(env, new Date('2026-12-26T18:00:00Z'), async () => new Response('{"name":"daily_quota_exceeded"}', { status: 429 }), noWait);
  assert.deepEqual(tally(), { pending: 30 });
  await runBroadcasts(env, new Date('2026-12-26T20:00:00Z'), ok(calls), noWait); assert.equal(calls.length, 0);
  await runBroadcasts(env, new Date('2026-12-26T18:10:00Z'), ok(calls), noWait); assert.equal(calls.length, 30);
});
test('an unknown outcome is never retried, and nothing sends while email is off', async () => {
  const { env, tally } = setup(3); const calls = [];
  await runBroadcasts({ ...env, EMAIL_SENDING_ENABLED: 'false' }, new Date('2026-12-26T18:00:00Z'), ok(calls), noWait); assert.equal(calls.length, 0);
  await runBroadcasts(env, new Date('2026-12-26T18:00:00Z'), async () => { throw new Error('timeout'); }, noWait);
  await runBroadcasts(env, new Date('2026-12-26T18:10:00Z'), ok(calls), noWait);
  assert.equal(calls.length, 0); assert.deepEqual(tally(), { failed: 3 });
});
test('names are escaped and links survive', () => {
  const m = renderBroadcast({ subject: 'S', heading: 'H', paragraphs_json: '["a\\nb"]', cta_label: 'Join', cta_url: 'https://x.test/?a=1&b=2', reason: 'R' }, '<b>x', 'Addr');
  assert.ok(m.html.includes('Hi &lt;b&gt;x,') && m.html.includes('a<br>b') && m.html.includes('?a=1&amp;b=2')); assert.ok(m.text.includes('?a=1&b=2'));
});
test('uses the whole daily allowance, most certain attendees first, and finishes after an upgrade', async () => {
  const { sqlite, env, tally } = setup(108); const calls = []; let left = 95;
  sqlite.exec("UPDATE broadcast_recipients SET priority=2 WHERE email<'p027'");
  const capped = async (u, o) => { const n = JSON.parse(o.body).length; if (n > left) return new Response('{"name":"daily_quota_exceeded"}', { status: 429 }); left -= n; return ok(calls)(u, o); };
  for (const m of ['00', '10', '20', '30', '40', '50']) await runBroadcasts(env, new Date(`2026-12-26T18:${m}:00Z`), capped, noWait);
  assert.equal(calls.length, 95); assert.deepEqual(tally(), { pending: 13, sent: 95 });
  assert.equal(calls.slice(0, 80).filter(e => e < 'p027').length, 0);
  left = 1000; await runBroadcasts(env, new Date('2026-12-26T19:00:00Z'), capped, noWait);
  assert.equal(new Set(calls).size, 108); assert.equal(calls.length, 108);
});
