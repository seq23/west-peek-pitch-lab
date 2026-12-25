// Behaviour test for the browser side of the lead guard (src/runtime/leadSession.mjs and
// profileLeadSync.mjs), run in Node with a stand-in document, Turnstile widget and localStorage.
// The founder's profile must never be sent without a valid token, never be sent twice on one token,
// retry once with a fresh session and token, and never be dropped silently when it cannot be sent.
import assert from 'node:assert/strict';

const storage = new Map();
globalThis.localStorage = { getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
const hosts = [];
globalThis.document = {
  querySelector: (sel) => (sel === '[data-lead-turnstile-host]' ? hosts[0] || null : null),
  createElement: () => ({ style: {}, setAttribute() {}, attrs: {} }),
  head: { appendChild: () => { throw new Error('turnstile api.js should already be loaded in this test'); } },
  body: { appendChild: (node) => { hosts.push(node); } }
};
// Fake Turnstile: tokenPlan is a list of delays (ms) after render/reset at which the next token arrives; null = never.
const ts = { renders: 0, resets: 0, plan: [], opts: null, issued: 0 };
function scheduleToken() {
  const delay = ts.plan.length ? ts.plan.shift() : 0;
  if (delay === null) return;
  const opts = ts.opts; // a token belongs to the widget instance that asked for it
  setTimeout(() => { ts.issued += 1; opts.callback(`token-${ts.issued}`); }, delay);
}
globalThis.window = {
  turnstile: {
    render: (_host, opts) => { ts.renders += 1; ts.opts = opts; scheduleToken(); return 'w1'; },
    reset: () => { ts.resets += 1; scheduleToken(); },
    getResponse: () => ''
  }
};

let sessionFetches = 0; let posts = []; let postReplies = [];
globalThis.fetch = async (url, init = {}) => {
  if (String(url) === '/api/session') { sessionFetches += 1; return Response.json({ sessionToken: `sess-${sessionFetches}`, turnstileSiteKey: 'site' }); }
  posts.push({ url: String(url), session: init.headers['x-pitch-lab-session'], body: JSON.parse(init.body) });
  const reply = postReplies.shift() || { status: 200, body: { ok: true } };
  if (reply.throws) throw new Error('offline');
  return new Response(JSON.stringify(reply.body), { status: reply.status });
};
function reset(plan, replies) {
  ts.plan = [...plan]; ts.resets = 0; ts.renders = 0; ts.issued = 0; posts = []; postReplies = [...replies]; sessionFetches = 0; storage.clear(); hosts.length = 0;
}
async function fresh(tag) {
  const mod = await import(`../../src/runtime/leadSession.mjs?${tag}`);
  Object.assign(mod.leadTiming, { pollMs: 5, rerequestMs: 60, waitMs: 400 });
  return mod;
}
const lead = { founder: { name: 'TEST Founder', email: 'test@example.com', companyName: 'TEST Co' } };

// 1. Token not ready when the founder taps: postLead waits for it and sends once, with that token.
{
  reset([40], []); const m = await fresh('a'); await m.prepareLeadSession();
  const response = await m.postLead('/api/pitch/profile-capture', lead);
  assert.equal(response.status, 200);
  assert.equal(posts.length, 1, 'one send');
  assert.ok(/^token-\d+$/.test(posts[0].body.turnstileToken), 'sent with the token that arrived, not an empty one');
  assert.equal(posts[0].session, 'sess-1');
  assert.equal(ts.resets, 1, 'the used single-use token is reset');
}
// 2. The widget lives on <body>, not in a form that gets redrawn: it is mounted once, in a host node.
{
  assert.equal(hosts.length, 1, 'one body-level host');
  assert.equal(ts.renders, 1);
}
// 3. The token never arrives: nothing is posted, the widget is asked again, and the caller is told it was NOT sent.
{
  reset(Array(50).fill(null), []); const m = await fresh('b'); await m.prepareLeadSession();
  const response = await m.postLead('/api/pitch/profile-capture', lead);
  assert.equal(posts.length, 0, 'never posted without a token');
  assert.equal(response.ok, false);
  assert.equal((await response.json()).error_code, 'CHALLENGE_NOT_READY');
  assert.ok(ts.resets > 2, 'a new token was re-requested while waiting, not only reset after each try');
}
// 4. A first token that never comes but a re-request that does: the lead goes out on the second.
{
  reset([null, 30], []); const m = await fresh('c'); await m.prepareLeadSession(); const t0 = Date.now();
  const response = await m.postLead('/api/pitch/profile-capture', lead);
  assert.ok(Date.now() - t0 < 300, 'the re-requested token was used within the first wait, not after giving up');
  assert.equal(response.status, 200);
  assert.equal(posts.length, 1);
  assert.ok(posts[0].body.turnstileToken);
}
// 5. Token expires while waiting: the expired token is dropped and the fresh one is used.
{
  reset([10, 40], []); const m = await fresh('d'); await m.prepareLeadSession();
  await new Promise((r) => setTimeout(r, 20)); const expired = `token-${ts.issued}`; ts.opts['expired-callback']();
  const response = await m.postLead('/api/pitch/profile-capture', lead);
  assert.equal(response.status, 200);
  assert.notEqual(posts[0].body.turnstileToken, expired, 'the expired token was not sent');
  assert.ok(posts[0].body.turnstileToken, 'a fresh token was sent');
}
// 6. Expired session (401): retried ONCE with a fresh session and a fresh token; success is returned.
{
  reset([0, 0], [{ status: 401, body: { ok: false, error_code: 'SESSION_REQUIRED' } }, { status: 200, body: { ok: true } }]); const m = await fresh('e'); await m.prepareLeadSession();
  const response = await m.postLead('/api/pitch/profile-capture', lead);
  assert.equal(response.status, 200);
  assert.equal(posts.length, 2);
  assert.deepEqual(posts.map((p) => p.session), ['sess-1', 'sess-2'], 'second try uses a fresh session');
  assert.notEqual(posts[0].body.turnstileToken, posts[1].body.turnstileToken, 'second try uses a fresh token');
}
// 7. Still refused after the one retry: exactly two sends, the refusal is returned (not hidden).
{
  reset([0, 0, 0], [{ status: 401, body: { ok: false } }, { status: 401, body: { ok: false } }, { status: 200, body: { ok: true } }]); const m = await fresh('f'); await m.prepareLeadSession();
  const response = await m.postLead('/api/pitch/profile-capture', lead);
  assert.equal(posts.length, 2, 'one retry only');
  assert.equal(response.status, 401);
}
// 8. A refused challenge (403 CHALLENGE_FAILED) is retried once; other refusals are not.
{
  reset([0, 0], [{ status: 403, body: { ok: false, error_code: 'CHALLENGE_FAILED' } }, { status: 200, body: { ok: true } }]); const m = await fresh('g'); await m.prepareLeadSession();
  assert.equal((await m.postLead('/x', lead)).status, 200); assert.equal(posts.length, 2);
  reset([0, 0], [{ status: 429, body: { ok: false, error_code: 'RATE_LIMITED' } }]); const m2 = await fresh('h'); await m2.prepareLeadSession();
  assert.equal((await m2.postLead('/x', lead)).status, 429); assert.equal(posts.length, 1, '429 is not retried');
}

// ---- profileLeadSync: a lead that could not be sent is kept and sent again, never dropped silently ----
const sync = await import('../../src/runtime/profileLeadSync.mjs');
const leadSession = await import('../../src/runtime/leadSession.mjs');
Object.assign(leadSession.leadTiming, { pollMs: 5, rerequestMs: 60, waitMs: 120 });
const profile = { name: 'TEST Founder', email: 'test@example.com', companyName: 'TEST Co', website: '' };
const pendingRaw = () => storage.get(sync.STORAGE_PENDING_PROFILE_LEAD_KEY);
{
  // 9. Token never ready (challenge not solved): nothing posted, lead queued, status says it will retry.
  reset(Array(50).fill(null), []);
  const status = await sync.syncProfileCapture(profile);
  assert.equal(posts.length, 0); assert.equal(status.ok, false); assert.equal(status.willRetry, true);
  assert.ok(pendingRaw(), 'the lead is kept in this browser');
  assert.equal(JSON.parse(pendingRaw()).profile.email, 'test@example.com');
}
{
  // 10. Next visit: the queued lead is sent (with its ORIGINAL consent record) and the queue is cleared.
  const originalConsent = JSON.parse(pendingRaw()).consent.consentedAt;
  ts.plan = [0, 0, 0, 0]; posts = []; postReplies = [{ status: 200, body: { ok: true, intake_id: 'i1', profile_id: 'p1' } }];
  await sync.flushPendingProfileLead();
  assert.equal(posts.length, 1);
  assert.equal(posts[0].body.consent.consentedAt, originalConsent, 'consent is not re-stamped');
  assert.equal(pendingRaw(), undefined, 'cleared after a real success');
  assert.equal(JSON.parse(storage.get(sync.STORAGE_PROFILE_CAPTURE_STATUS_KEY)).ok, true);
}
{
  // 10b. Her legal call, 23 Dec 2026: a lead queued BEFORE the opt-in box existed never carried a tick. The next visit must
  // not send it (nobody is added by an old queue); it is dropped.
  ts.plan = [0, 0, 0, 0]; posts = []; postReplies = [{ status: 200, body: { ok: true } }];
  storage.set(sync.STORAGE_PENDING_PROFILE_LEAD_KEY, JSON.stringify({ id: 'legacyqueued0000000000id', profile, consent: { consentedAt: new Date().toISOString() }, queuedAt: new Date().toISOString(), attempts: 0, stuckReported: false }));
  await sync.flushPendingProfileLead();
  assert.equal(posts.length, 0, 'an old queued lead with no tick is never sent');
  assert.equal(pendingRaw(), undefined, 'and it is dropped from this browser');
}
const plan4 = () => [0, 0, 0, 0, 0, 0, 0, 0];
const queuedRec = () => JSON.parse(pendingRaw() || 'null');
for (const [label, reply, queued] of [
  ['network error', { throws: true }, true],
  ['limit store down (503)', { status: 503, body: { ok: false, error_code: 'LIMITS_UNAVAILABLE' } }, true],
  ['unknown 5xx', { status: 500, body: {} }, true],
  ['rate limited (429)', { status: 429, body: { ok: false, error_code: 'RATE_LIMITED' } }, true],
  ['another send in progress (409)', { status: 409, body: { ok: false, error_code: 'IN_PROGRESS' } }, true],
  ['validation (400): retrying cannot help', { status: 400, body: { ok: false, error_code: 'VALIDATION_FAILED' } }, false],
  ['too large (413): retrying cannot help', { status: 413, body: { ok: false, error_code: 'PAYLOAD_TOO_LARGE' } }, false],
  ['202 that does not say received (nothing stored): kept and re-sent', { status: 202, body: { ok: false, error_code: 'NETWORK_OS_UNAVAILABLE' } }, true],
  ['202 received:true (West Peek has it, review pending): not re-sent', { status: 202, body: { ok: false, received: true, error_code: 'NETWORK_OS_UNAVAILABLE' } }, false]
]) {
  reset(plan4(), [reply, reply, reply]);
  await sync.syncProfileCapture(profile);
  assert.equal(Boolean(pendingRaw()), queued, `${label}: queued=${queued}`);
}

// 11. 400: the founder is told which fields to fix, never "try again".
{
  reset(plan4(), [{ status: 400, body: { ok: false, error_code: 'VALIDATION_FAILED', errors: { founder: { email: 'bad' } } } }]);
  const status = await sync.syncProfileCapture(profile);
  assert.equal(status.rejected, true); assert.deepEqual(status.fix, ['email']);
  const text = sync.describeCaptureStatus(status);
  assert.match(text, /check your email/i); assert.doesNotMatch(text, /try again|will retry|sent again/i);
}
// 12. 202 + received:true: says it was received, and is never described as "try again" or "saved in this browser".
{
  reset(plan4(), [{ status: 202, body: { ok: false, received: true } }]);
  const status = await sync.syncProfileCapture(profile);
  assert.equal(status.ok, true); assert.equal(status.reviewPending, true);
  const text = sync.describeCaptureStatus(status);
  assert.match(text, /received your details/i); assert.doesNotMatch(text, /try again|not reached|in this browser/i);
  assert.equal(JSON.parse(storage.get(sync.STORAGE_PROFILE_CAPTURE_STATUS_KEY)).ok, true);
}
// 12b. Membership is claimed only when the server says the network sheet took the row.
for (const [sheet, member] of [['ok', true], ['not_configured', false], ['failed', false]]) {
  reset(plan4(), [{ status: 200, body: { ok: true, received: true, sheet } }]);
  const text = sync.describeCaptureStatus(await sync.syncProfileCapture(profile));
  assert.equal(/You are on the West Peek founder network/.test(text), member, `sheet ${sheet}: ${text}`);
}
// 13. A real failure says plainly that it has not reached West Peek and that it will be sent again.
{
  reset(plan4(), [{ status: 503, body: { ok: false } }]);
  const status = await sync.syncProfileCapture(profile);
  assert.match(sync.describeCaptureStatus(status), /not reached West Peek yet.*sent again automatically/i);
  assert.doesNotMatch(sync.describeCaptureStatus(status), /received your details|saved to west peek/i);
}
// 14. Idempotency key: every send of one submission carries the same id, across taps and visits.
{
  reset(plan4(), [{ status: 503, body: {} }, { status: 503, body: {} }, { status: 200, body: { ok: true } }]);
  await sync.syncProfileCapture(profile);
  const id = queuedRec().id;
  assert.match(id, /^[A-Za-z0-9_-]{16,64}$/, 'the id fits what the server accepts');
  await sync.syncProfileCapture({ ...profile, email: ' TEST@example.com ' }); // second tap, same person, formatting differs
  await sync.flushPendingProfileLead();                                      // next visit
  assert.equal(posts.length, 3);
  assert.deepEqual([...new Set(posts.map((p) => p.body.submissionId))], [id], 'one id on every send');
  assert.equal(pendingRaw(), undefined, 'cleared once received');
}
// 15. Double tap while the first send is in flight: one POST, both callers get the one answer.
{
  reset(plan4(), [{ status: 200, body: { ok: true } }]);
  const [a, b] = await Promise.all([sync.syncProfileCapture(profile), sync.syncProfileCapture(profile)]);
  assert.equal(posts.length, 1, 'a second tap while sending does not send again');
  assert.equal(a.ok, true); assert.equal(b.ok, true);
}
// 16. Race: a slow old send finishing must not delete a NEWER profile queued meanwhile.
{
  reset(plan4(), [{ status: 200, body: { ok: true } }]);
  const other = { name: 'TEST Second', email: 'second@example.com', companyName: 'TEST Two', website: '' };
  const realFetch = globalThis.fetch; let release;
  const gate = new Promise((r) => { release = r; });
  globalThis.fetch = async (url, init) => { if (String(url) !== '/api/session') await gate; return realFetch(url, init); };
  try {
    const first = sync.syncProfileCapture(profile);
    await new Promise((r) => setTimeout(r, 30));
    // The founder edits and submits a different profile, queueing it, while the first is still sending.
    storage.set(sync.STORAGE_PENDING_PROFILE_LEAD_KEY, JSON.stringify({ id: 'newerprofile00000000id', profile: other, consent: {}, queuedAt: new Date().toISOString(), attempts: 1, stuckReported: false }));
    release(); await first;
  } finally { globalThis.fetch = realFetch; }
  assert.equal(queuedRec()?.id, 'newerprofile00000000id', 'the newer queued profile survived the old send finishing');
}
// 17. Stuck: reported once, only after 5 failed sends AND an hour; never before; the report holds no personal details.
{
  const stuckPosts = () => posts.filter((p) => p.url === '/api/pitch/lead-stuck');
  reset(plan4(), [{ status: 503, body: {} }]);
  await sync.syncProfileCapture(profile); // attempt 1, fresh
  const rec = queuedRec();
  const age = (attempts, hours) => storage.set(sync.STORAGE_PENDING_PROFILE_LEAD_KEY, JSON.stringify({ ...queuedRec(), attempts, queuedAt: new Date(Date.now() - hours * 3600 * 1000).toISOString() }));
  age(4, 0.2); postReplies = [{ status: 503, body: {} }]; await sync.flushPendingProfileLead(); // attempt 5, only 12 minutes old
  assert.equal(stuckPosts().length, 0, 'five tries inside the hour is not stuck yet');
  age(2, 3); postReplies = [{ status: 503, body: {} }]; await sync.flushPendingProfileLead(); // 3 hours old but only attempt 3
  assert.equal(stuckPosts().length, 0, 'an hour with fewer than five tries is not stuck yet');
  age(4, 3); postReplies = [{ status: 503, body: {} }, { status: 200, body: { ok: true, alerted: true } }]; await sync.flushPendingProfileLead();
  assert.equal(stuckPosts().length, 1, 'five tries and an hour: reported');
  const report = stuckPosts()[0];
  assert.equal(report.body.submissionId, rec.id);
  assert.doesNotMatch(JSON.stringify(report.body), /test@example\.com|TEST Founder|TEST Co/, 'no personal details in the stuck report');
  assert.equal(queuedRec().stuckReported, true, 'the lead stays queued (never dropped) and is marked reported');
  postReplies = [{ status: 503, body: {} }]; await sync.flushPendingProfileLead();
  assert.equal(stuckPosts().length, 1, 'reported once, not on every later try');
  assert.ok(pendingRaw(), 'still kept after the report');
}
console.log('lead session contracts passed');
