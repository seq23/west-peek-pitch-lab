// Behaviour test for the no-script profile form (POST /practice/, functions/practice/index.js), driven
// through the real handler with Network OS, the sheet door and the mailer stubbed.
import assert from 'node:assert/strict';
import { createPlainFormHarness, FOUNDER } from '../helpers/plainFormHarness.mjs';
import { onRequestPost } from '../../functions/practice/index.js';
import * as route from '../../functions/practice/index.js';
import { hasNetworkConsent } from '../../src/server/network/networkConsent.mjs';

const H = createPlainFormHarness();
console.error = () => {}; // the refusals below log on purpose
let n = 0;
async function submit(fields = FOUNDER, { ip = `198.51.100.${(n += 1)}`, headers = {}, env = H.env } = {}) {
  const request = new Request('https://pitch.example.test/practice/', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://pitch.example.test', 'sec-fetch-site': 'same-origin', 'cf-connecting-ip': ip, ...headers }, body: new URLSearchParams(fields).toString() });
  const response = await onRequestPost({ request, env });
  return { status: response.status, headers: response.headers, html: await response.text() };
}
const saved = (r) => r.html.includes('data-plain-form-result="received"');

// 1. A real founder: stored in the queue and the sheet, plain page, never cached.
let r = await submit();
assert.equal(r.status, 200); assert.ok(saved(r)); assert.match(r.html, /We got it/);
assert.equal(H.queue.length, 1); assert.equal(H.sheet.length, 1);
assert.equal(H.queue[0].founder.email, FOUNDER.email); assert.equal(H.queue[0].consent.profile_capture_notice_shown, true);
assert.equal(H.sheet[0].form, 'pitch_lab_profile'); assert.equal(H.sheet[0].company, FOUNDER.companyName);
assert.equal(r.headers.get('cache-control'), 'no-store'); assert.ok(!/<script/i.test(r.html));
// 2. A refresh of the same submission is answered from the record: nothing is written twice.
r = await submit({ ...FOUNDER, email: FOUNDER.email.toUpperCase() });
assert.ok(saved(r)); assert.equal(H.queue.length, 1); assert.equal(H.sheet.length, 1);

// 3. Refusals write nothing and give the form back with what was typed (escaped).
H.reset();
r = await submit({ ...FOUNDER, leave_this_empty: 'x' });
assert.equal(r.status, 400); assert.ok(!saved(r)); assert.ok(r.html.includes(`value="${FOUNDER.email}"`));
r = await submit({ ...FOUNDER, email: 'nope', name: '"><script>alert(1)</script>' });
assert.equal(r.status, 400); assert.ok(!/<script/i.test(r.html)); assert.match(r.html, /value="&quot;&gt;&lt;script/);
for (const headers of [{ origin: 'https://evil.example' }, { 'sec-fetch-site': 'cross-site' }]) {
  r = await submit(FOUNDER, { headers }); assert.equal(r.status, 403); assert.ok(!r.html.includes(FOUNDER.email));
}
r = await submit(FOUNDER, { headers: { 'content-type': 'text/plain' } }); assert.equal(r.status, 415);
r = await submit({ ...FOUNDER, website: 'x'.repeat(9000) }); assert.equal(r.status, 413);
assert.equal(H.writes(), 0); assert.equal(H.mail.length, 0, 'a caller mistake never alarms');

// 4. Limits: 3 an hour per IP, 40 a day in all; the daily ceiling alarms once.
for (let i = 0; i < 3; i += 1) assert.ok(saved(await submit({ ...FOUNDER, email: `ip${i}@example.com` }, { ip: '203.0.113.9' })));
r = await submit({ ...FOUNDER, email: 'ip4@example.com' }, { ip: '203.0.113.9' });
assert.equal(r.status, 429); assert.equal(H.mail.length, 0);
for (let i = 3; i < 40; i += 1) assert.ok(saved(await submit({ ...FOUNDER, email: `day${i}@example.com` })), `row ${i + 1} of the day`);
for (let i = 0; i < 2; i += 1) { r = await submit({ ...FOUNDER, email: `over${i}@example.com` }); assert.equal(r.status, 429); }
assert.equal(H.queue.length, 40); assert.equal(H.mail.length, 2, 'one alarm, to the two developer inboxes');

// 5. Our side down: honest 503, form kept, alarm without founder details, and a later retry works.
H.reset(); H.state.down = true;
r = await submit(); assert.equal(r.status, 503); assert.ok(!saved(r)); assert.ok(r.html.includes(`value="${FOUNDER.email}"`));
assert.equal(H.mail.length, 2); assert.ok(!JSON.stringify(H.mail).includes(FOUNDER.email)); assert.ok(!JSON.stringify(H.mail).includes(FOUNDER.name));
assert.match(H.mail[0].text, /Nothing retries by itself/);
await submit(); assert.equal(H.mail.length, 2, 'the same stuck submission emails once');
H.state.down = false;
r = await submit(); assert.ok(saved(r)); assert.equal(H.queue.length, 1);
// 5a. The alarm for a failed send reads TEST exactly like stuckAlarm's drill report when the typed name or company
// starts with TEST (22 Dec 2026 confusion), and a real founder's alarm is unchanged. Both ways, through the real route.
const testMail = (m) => m.subject.startsWith('TEST — 🔴 STUCK — NEEDS YOU:') && m.text.startsWith('THIS IS A TEST.') && /TEST — 🔴 STUCK — NEEDS YOU<\/div>/.test(m.html);
const anyTest = (m) => /TEST/.test(`${m.subject}${m.text}${m.html}`);
for (const [label, who] of [
  ['name', { name: 'TEST Founder', companyName: 'Acme Robotics' }],
  ['company', { name: 'Pat Real', companyName: 'TEST Co' }]
]) {
  H.reset(); H.state.down = true;
  r = await submit({ ...FOUNDER, ...who, email: `t-${label}@example.com` }); assert.equal(r.status, 503);
  assert.equal(H.mail.length, 2, `${label}: still emails both inboxes`);
  assert.ok(H.mail.every(testMail), `${label}: a TEST founder's alarm says TEST in subject, first line and banner: ${H.mail[0]?.subject}`);
  assert.ok(!JSON.stringify(H.mail).includes(`t-${label}@example.com`) && !JSON.stringify(H.mail).includes(who.name), `${label}: still no founder details`);
}
for (const who of [{ name: 'Pat Real', companyName: 'Acme Robotics' }, { name: 'Testa Rossi', companyName: 'TESTAROSSA Motors' }, { name: 'Pat Real', companyName: 'Contest Co' }]) {
  H.reset(); H.state.down = true;
  r = await submit({ ...FOUNDER, ...who, email: 'real@example.com' }); assert.equal(r.status, 503);
  assert.equal(H.mail.length, 2);
  assert.ok(H.mail.every((m) => !anyTest(m) && m.subject.startsWith('🔴 STUCK — NEEDS YOU:')), `a real founder (${who.name} / ${who.companyName}) keeps the plain alarm: ${H.mail[0]?.subject}`);
}
// The forged route: a founder cannot switch the label with a form field, only by what they type as their name or company.
H.reset(); H.state.down = true;
r = await submit({ ...FOUNDER, name: 'Pat Real', companyName: 'Acme Robotics', isTest: 'true', test: '1', plainForm: 'TEST' }, {});
assert.ok(H.mail.every((m) => !anyTest(m)), 'extra form fields never label the alarm TEST');
// The daily ceiling is about everyone, so a TEST founder tripping it is still labelled as the real ceiling alarm.
H.reset();
for (let i = 0; i < 40; i += 1) await submit({ ...FOUNDER, email: `cap${i}@example.com` });
await submit({ ...FOUNDER, email: 'capover@example.com' });
assert.equal(H.mail.length, 2); assert.ok(H.mail.every((m) => !anyTest(m)), 'the daily-ceiling alarm never says TEST');
H.reset();
// 6. Limit store missing: refused (fail closed), nothing written.
H.reset();
r = await submit({ ...FOUNDER, email: 'nokv@example.com' }, { env: { ...H.env, PITCH_LAB_LIMITS: undefined } });
assert.equal(r.status, 503); assert.equal(H.writes(), 0);
// 6a. A deploy with Network OS and the sheet switched off (the Cloudflare preview): nothing can be stored,
// so the founder is told "not sent yet" (503) with their typing kept, never "We got it".
H.reset();
const { WP_NETWORK_OS_INTAKE_URL, WP_NETWORK_OS_INTAKE_SECRET, NETWORK_OS_HANDOFF_ENABLED, NETWORK_OS_PROFILE_CAPTURE_ENABLED, ...previewEnv } = H.env;
r = await submit({ ...FOUNDER, email: 'preview@example.com' }, { env: previewEnv });
assert.equal(r.status, 503); assert.ok(!saved(r), 'never "We got it" when nothing can be stored');
assert.ok(r.html.includes('Your details were not sent yet.') && r.html.includes('value="preview@example.com"'));
assert.equal(H.writes(), 0);
// 6b. A browser that sends neither Origin nor Sec-Fetch-Site: only its Referer says where the form was.
async function submitWithReferer(referer) {
  const headers = { 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': `203.0.113.${(n += 1)}` };
  if (referer !== undefined) headers.referer = referer;
  const response = await onRequestPost({ request: new Request('https://pitch.example.test/practice/', { method: 'POST', headers, body: new URLSearchParams({ ...FOUNDER, email: `ref${n}@example.com` }).toString() }), env: H.env });
  return { status: response.status, html: await response.text() };
}
H.reset();
r = await submitWithReferer('https://pitch.example.test/practice/'); assert.ok(saved(r), 'same-site Referer is accepted'); assert.equal(H.queue.length, 1);
for (const bad of [undefined, 'https://evil.example/practice/', 'not a url', 'https://pitch.example.test.evil.example/practice/']) {
  r = await submitWithReferer(bad); assert.equal(r.status, 403, `Referer ${bad} refused`);
}
assert.equal(H.queue.length, 1, 'nothing stored for a missing, foreign or malformed Referer');
// 6c. Her legal call: an UNTICKED box (missing, empty, forged value) adds nobody and sends nothing to West Peek.
H.reset();
const { network_opt_in: _tick, ...UNTICKED } = FOUNDER;
for (const [label, fields] of [['missing', UNTICKED], ['empty', { ...UNTICKED, network_opt_in: '' }], ['wrong value', { ...UNTICKED, network_opt_in: 'true' }], ['forged on', { ...UNTICKED, network_opt_in: 'on' }]]) {
  r = await submit({ ...fields, email: `unticked-${label.replace(/ /g, '')}@example.com` });
  assert.equal(r.status, 200, `${label}: a plain answer`);
  assert.ok(r.html.includes('data-plain-form-result="not-added"'), `${label}: says plainly nothing was sent`);
  assert.ok(!saved(r), `${label}: never says We got it`);
  assert.equal(H.writes(), 0, `${label}: nothing reaches the queue or the sheet`);
}
// 6d. Ticked, but the consent record cannot be stored: refused, nobody added, the form keeps their answers.
H.reset();
const failingConsent = { ...H.env, PITCH_LAB_LIMITS: { get: H.env.PITCH_LAB_LIMITS.get, delete: H.env.PITCH_LAB_LIMITS.delete, put: async (k, v) => { if (String(k).includes('netconsent')) throw new Error('kv down'); return H.env.PITCH_LAB_LIMITS.put(k, v); } } };
r = await submit({ ...FOUNDER, email: 'consentdown@example.com' }, { env: failingConsent });
assert.equal(r.status, 503, 'consent store down: refused'); assert.ok(!saved(r)); assert.equal(H.sheet.length, 0, 'consent store down: not added to the sheet');
// 6e. An unticked resubmit takes an earlier yes back.
H.reset();
const leaver = { ...FOUNDER, email: 'leaver@example.com' };
assert.ok(saved(await submit(leaver)));
assert.equal(await hasNetworkConsent(H.env, leaver.email), true);
const { network_opt_in: _leaving, ...leaverUnticked } = leaver;
await submit(leaverUnticked);
assert.equal(await hasNetworkConsent(H.env, leaver.email), false, 'unticked: the stored yes no longer counts');
assert.ok(saved(await submit(leaver)));
assert.equal(await hasNetworkConsent(H.env, leaver.email), true, 'reticking restores consent');
assert.equal(H.writes(), 2, 'reticking does not resend the original lead');

for (let i = 0; i < 3; i += 1) {
  assert.equal((await submit(UNTICKED, { ip: '203.0.113.10' })).status, 200);
}
assert.equal((await submit(leaverUnticked, { ip: '203.0.113.10' })).status, 429);
assert.equal(await hasNetworkConsent(H.env, leaver.email), true, 'rate-limited withdrawal preserves consent');

const unreadableConsent = { ...H.env, PITCH_LAB_LIMITS: {
  ...H.env.PITCH_LAB_LIMITS,
  get: async (key) => {
    if (key.startsWith('pl:netconsent:')) throw new Error('consent read unavailable');
    return H.env.PITCH_LAB_LIMITS.get(key);
  }
} };
assert.equal((await submit(leaverUnticked, { env: failingConsent })).status, 503);
assert.equal(await hasNetworkConsent(H.env, leaver.email), true);
assert.equal((await submit(leaverUnticked, { env: unreadableConsent })).status, 200);
assert.equal(await hasNetworkConsent(H.env, leaver.email), false, 'withdrawal survives a failed consent read');

// 6f. "On the founder network" only when the sheet row was written; otherwise received, to be reviewed,
// on the first answer and on a refresh of the same submission.
H.reset();
const { WP_NETWORK_OS_INTAKE_URL: _url, ...noSheet } = H.env;
for (const attempt of ['first', 'refresh']) {
  r = await submit({ ...FOUNDER, email: 'nosheet@example.com' }, { env: noSheet });
  assert.ok(saved(r), attempt); assert.doesNotMatch(r.html, /You are on the founder network/, `${attempt}: no sheet row, no membership claim`);
  assert.match(r.html, /West Peek will review them/);
}
for (const attempt of ['first', 'refresh']) {
  r = await submit({ ...FOUNDER, email: 'onsheet@example.com' });
  assert.match(r.html, /You are on the founder network/, `${attempt}: sheet row written`);
}
// 7. GET stays the static page: only POST is exported.
assert.deepEqual(Object.keys(route), ['onRequestPost']);

console.log('plain form lead contracts passed');
