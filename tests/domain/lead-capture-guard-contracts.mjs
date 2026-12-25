// Behaviour test for the lead-capture guard (src/server/security/leadCaptureGuard.mjs), driven through
// the real Pages Functions handlers (functions/api/pitch/profile-capture.js and share.js) with Network
// OS, the sheet door and Cloudflare Turnstile stubbed. Every guard has a case that goes red without it:
//   no/forged/expired session -> 401, no Turnstile (or no secret, or Cloudflare down) -> 403,
//   rate limits and the daily ceiling -> 429, limit store down -> 503, oversize body -> 413,
//   field allow-list and caps, formula-safe cells, no upstream error text echoed.
// In every refusal nothing reaches Network OS or the sheet door.
import assert from 'node:assert/strict';
import * as session from '../../functions/api/session.js';
import * as profile from '../../functions/api/pitch/profile-capture.js';
import * as share from '../../functions/api/pitch/share.js';
import * as stuck from '../../functions/api/pitch/lead-stuck.js';
import { stuckAlarmEmail } from '../../src/server/security/stuckAlarm.mjs';
import { sanitizeProfileBody, sanitizeShareBody } from '../../src/server/security/leadCaptureGuard.mjs';
import { addFounderToNetworkSheet } from '../../src/server/network/siteFormIntakeClient.mjs';
import { NETWORK_OPT_IN_VERSION } from '../../src/runtime/networkOptIn.mjs';

const SHEET_URL = 'https://network.example.test/api/intake/site-form';
const QUEUE = 'https://network.example.test/api/intake/pitch-lab';
// A Map-backed stand-in for the PITCH_LAB_LIMITS KV binding (the guard refuses without one).
const kvData = new Map();
const fakeKv = {
  get: async (key) => { const hit = kvData.get(key); return hit && hit.until > Date.now() ? hit.value : null; },
  put: async (key, value, opts = {}) => { kvData.set(key, { value: String(value), until: Date.now() + (opts.expirationTtl || 60) * 1000 }); },
  delete: async (key) => { kvData.delete(key); }
};
const resetMemoryStore = () => kvData.clear();
const env = {
  PITCH_LAB_LIMITS: fakeKv,
  PITCH_LAB_RENDER_SIGNING_SECRET: 's'.repeat(64),
  TURNSTILE_SECRET_KEY: 'turnstile-secret',
  TURNSTILE_SITE_KEY: 'turnstile-site',
  WP_NETWORK_OS_INTAKE_URL: SHEET_URL,
  WP_NETWORK_OS_INTAKE_SECRET: 'x'.repeat(32),
  NETWORK_OS_HANDOFF_ENABLED: 'true',
  NETWORK_OS_PITCH_LAB_PACKET_ENDPOINT: QUEUE,
  NETWORK_OS_PROFILE_CAPTURE_ENABLED: 'true',
  NETWORK_OS_PROFILE_CAPTURE_ENDPOINT: `${QUEUE}-profile`,
  NETWORK_OS_SHARED_SECRET: 'q'.repeat(32),
  // The stuck-alarm email: the forms-mailer service binding (primary) and Resend (backup). Fakes only: no real email goes out.
  FORMS_MAILER_SECRET: 'm'.repeat(32),
  FORMS_MAILER: { fetch: async (url, init) => { alarm.mailer.push({ url: String(url), secret: init.headers['x-forms-mailer-secret'], body: JSON.parse(init.body) }); return alarm.mailerReply(); } }
};
const alarm = { mailer: [], resend: [], mailerReply: () => Response.json({ ok: true }), resendReply: () => Response.json({ id: 'r1' }) };

const upstream = { sheet: [], queue: [], turnstile: 0 };
let queueReply = () => Response.json({ ok: true, intake_id: 'i1', profile_id: 'p1', review_status: 'lead_captured', database_write_status: 'stored', contact_created: false });
let turnstileDown = false;
let turnstileAcceptsAnything = false;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u.includes('turnstile/v0/siteverify')) {
    upstream.turnstile += 1;
    if (turnstileDown) throw new Error('cloudflare unreachable');
    return Response.json({ success: turnstileAcceptsAnything || String(init.body).includes('response=good-human') });
  }
  if (u === 'https://api.resend.com/emails') { alarm.resend.push(JSON.parse(init.body)); return alarm.resendReply(); }
  if (u === SHEET_URL) { upstream.sheet.push(JSON.parse(init.body)); return Response.json({ ok: true }); }
  if (u.startsWith(QUEUE)) { upstream.queue.push(JSON.parse(init.body)); return queueReply(); }
  throw new Error(`unexpected call in test: ${u}`);
};
const writes = () => upstream.sheet.length + upstream.queue.length;

let n = 0;
function visitor() { n += 1; return { ip: `198.51.100.${n}`, ua: `test-browser-${n}` }; }
function req(path, { who, method = 'POST', body, token, headers = {} }) {
  const h = { 'content-type': 'application/json', 'cf-connecting-ip': who.ip, 'user-agent': who.ua, ...headers };
  if (token) h['x-pitch-lab-session'] = token;
  return new Request(`https://pitch.example.test${path}`, { method, headers: h, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
}
async function newToken(who, e = env) {
  const response = await session.onRequestGet({ request: req('/api/session', { who, method: 'GET' }), env: e });
  return (await response.json()).sessionToken;
}
async function post(mod, path, body, who, { token, e = env } = {}) {
  const response = await mod.onRequestPost({ request: req(path, { who, body, token }), env: e });
  return { status: response.status, text: await response.clone().text(), body: await response.json().catch(() => null) };
}

const consentProfile = { profileCaptureNoticeShown: true, consentVersion: 'pitch-lab-profile-v1', networkOptIn: true, networkOptInVersion: NETWORK_OPT_IN_VERSION, consentedAt: new Date().toISOString(), disclaimersAcknowledged: { ai_disclosure: true, answers_private_until_share: true, no_guaranteed_follow_up: true, network_review_only: true } };
const consentShare = { shareWithWestPeek: true, includeDeckFile: false, includePracticeVideo: false, consentVersion: 'pitch-lab-share-v1', consentedAt: new Date().toISOString(), disclaimersAcknowledged: { ai_disclosure: true, no_investment_advice: true, no_guaranteed_follow_up: true, network_review_only: true } };
const card = Object.fromEntries(['oneLinePitch', 'companySummary', 'customer', 'problem', 'solution', 'proofTraction', 'founderEdge', 'whyNow', 'biggestStoryGap', 'biggestObjection', 'suggestedNextRelationships', 'nextSteps'].map((k) => [k, `${k} written clearly enough to pass validation.`]));
const founder = { name: 'TEST Founder', email: 'test-founder@example.com', companyName: 'TEST Co', website: 'https://example.com' };
const profileBody = (extra = {}) => ({ founder, consent: consentProfile, aiPersona: 'AI Scooter', turnstileToken: 'good-human', ...extra });
const shareBody = (extra = {}) => ({ founder, consent: consentShare, storyCard: card, deckContext: {}, profileCapture: {}, aiPersona: 'AI Scooter', turnstileToken: 'good-human', ...extra });
const ENDPOINTS = [[profile, '/api/pitch/profile-capture', profileBody], [share, '/api/pitch/share', shareBody]];

resetMemoryStore();

// 1. Valid founder flow works end to end: one tap, both destinations written.
for (const [mod, path, build] of ENDPOINTS) {
  const who = visitor(); const token = await newToken(who);
  const before = writes();
  const r = await post(mod, path, build(), who, { token });
  assert.equal(r.status, 200, `${path} valid flow must succeed: ${r.text}`);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.sheet, 'ok', `${path} writes the sheet row`);
  assert.equal(writes() - before, 2, `${path} writes the queue and the sheet`);
}

// 1b. Her legal call (23 Dec 2026): nobody is added to the founder network unless they ticked the box.
//     A missing, false, forged or old-wording flag adds nobody, and a consent store that fails adds nobody.
{
  const optInCases = [
    ['unticked', { ...consentProfile, networkOptIn: false }],
    ['flag missing', Object.fromEntries(Object.entries(consentProfile).filter(([k]) => k !== 'networkOptIn'))],
    ['flag is the string "true"', { ...consentProfile, networkOptIn: 'true' }],
    ['old wording version', { ...consentProfile, networkOptInVersion: 'pitch-lab-network-optin-v0' }]
  ];
  for (const [label, consent] of optInCases) {
    const who = visitor(); const token = await newToken(who);
    const before = writes();
    const r = await post(profile, '/api/pitch/profile-capture', profileBody({ consent, founder: { ...founder, email: `no-${n}@example.com` } }), who, { token });
    assert.equal(r.status, 200, `${label}: answered plainly: ${r.text}`);
    assert.equal(r.body.network_added, false, `${label}: says nobody was added`);
    assert.equal(writes(), before, `${label}: nothing reached the queue or the sheet`);
  }
  // Sharing a Story Card without ever having ticked the box: the share is queued (its own consent), the sheet is not.
  {
    const who = visitor(); const token = await newToken(who);
    const lone = { ...founder, email: `never-ticked-${n}@example.com` };
    const before = { sheet: upstream.sheet.length, queue: upstream.queue.length };
    const r = await post(share, '/api/pitch/share', shareBody({ founder: lone }), who, { token });
    assert.equal(r.status, 200, r.text); assert.equal(r.body.sheet, 'not_consented', 'share without the box: not on the sheet');
    assert.equal(upstream.sheet.length, before.sheet, 'share without the box: no sheet row'); assert.equal(upstream.queue.length, before.queue + 1, 'the share itself still reaches the review queue');
  }
  // Ticked, but the consent record cannot be written: refused (503), nobody added, nothing sent.
  {
    const downKv = { ...fakeKv, put: async (k, v, o) => { if (String(k).includes('netconsent')) throw new Error('kv down'); return fakeKv.put(k, v, o); } };
    const who = visitor(); const token = await newToken(who, { ...env, PITCH_LAB_LIMITS: downKv });
    const before = writes();
    const r = await post(profile, '/api/pitch/profile-capture', profileBody({ founder: { ...founder, email: `kvdown-${n}@example.com` } }), who, { token, e: { ...env, PITCH_LAB_LIMITS: downKv } });
    assert.equal(r.status, 503, `consent store down is refused: ${r.text}`); assert.equal(r.body.network_added, false);
    assert.equal(writes(), before, 'consent store down: nothing reached the queue or the sheet');
  }
  // Ticked, the record is written, but cannot be read back later (read failure): the share does not add them.
  {
    const who = visitor(); const token = await newToken(who);
    const person = { ...founder, email: `readfail-${n}@example.com` };
    assert.equal((await post(profile, '/api/pitch/profile-capture', profileBody({ founder: person }), who, { token })).status, 200);
    const who2 = visitor(); const token2 = await newToken(who2);
    const blind = { ...env, PITCH_LAB_LIMITS: { ...fakeKv, get: async (k, o) => { if (String(k).includes('netconsent')) throw new Error('kv read down'); return fakeKv.get(k, o); } } };
    const token3 = await newToken(who2, blind); void token2;
    const before = upstream.sheet.length;
    const r = await post(share, '/api/pitch/share', shareBody({ founder: person }), who2, { token: token3, e: blind });
    assert.equal(r.body?.sheet, 'not_consented', 'consent read fails: not added'); assert.equal(upstream.sheet.length, before, 'consent read fails: no sheet row');
  }
}

// 2. No session, forged session, session of another browser, expired session -> 401 and nothing written.
for (const [mod, path, build] of ENDPOINTS) {
  const who = visitor(); const real = await newToken(who); const other = visitor();
  const [h, e, sid, sig] = real.split('.');
  const cases = {
    'no token': undefined,
    'junk token': 'not-a-token',
    'forged signature': `${h}.${e}.${sid}.${'A'.repeat(sig.length)}`,
    'extended expiry': `${h}.${Number(e) + 99999}.${sid}.${sig}`,
    'token minted for another browser': real
  };
  for (const [label, token] of Object.entries(cases)) {
    const before = writes();
    const r = await post(mod, path, build(), label === 'token minted for another browser' ? other : who, { token });
    assert.equal(r.status, 401, `${path} ${label} must be 401, got ${r.status}`);
    assert.equal(writes(), before, `${path} ${label} must write nothing`);
  }
  const expired = await newToken(who, env);
  const realNow = Date.now; Date.now = () => realNow() + 2 * 3600 * 1000;
  try { const r = await post(mod, path, build(), who, { token: expired }); assert.equal(r.status, 401, `${path} expired session must be 401`); } finally { Date.now = realNow; }
}

// 3. Turnstile: missing, wrong, secret not configured, Cloudflare down -> 403 (fails closed), nothing written.
for (const [mod, path, build] of ENDPOINTS) {
  const who = visitor(); const token = await newToken(who);
  const noSecret = { ...env, TURNSTILE_SECRET_KEY: '' };
  const tokenNoSecret = await newToken(who, noSecret);
  for (const [label, body, e, tok] of [
    ['no challenge token', build({ turnstileToken: undefined }), env, token],
    ['wrong challenge token', build({ turnstileToken: 'bot' }), env, token],
    ['turnstile secret missing', build(), noSecret, tokenNoSecret]
  ]) {
    const before = writes();
    const r = await post(mod, path, body, who, { token: tok, e });
    assert.equal(r.status, 403, `${path} ${label} must be 403, got ${r.status}`);
    assert.equal(writes(), before, `${path} ${label} must write nothing`);
  }
  turnstileAcceptsAnything = true;
  try {
    const before = writes();
    const r = await post(mod, path, build({ turnstileToken: undefined }), who, { token });
    assert.equal(r.status, 403, `${path} a missing challenge token is refused without asking Cloudflare`);
    assert.equal(writes(), before);
  } finally { turnstileAcceptsAnything = false; }
  turnstileDown = true;
  try {
    const before = writes();
    const r = await post(mod, path, build(), who, { token });
    assert.equal(r.status, 403, `${path} with Cloudflare unreachable must refuse`);
    assert.equal(writes(), before);
  } finally { turnstileDown = false; }
}

// 4. Rate limits: per session, per IP, and the daily ceiling -> 429, nothing more written.
{
  const who = visitor(); const token = await newToken(who);
  let last;
  for (let i = 0; i < 4; i += 1) last = await post(share, '/api/pitch/share', shareBody(), who, { token });
  assert.equal(last.status, 429, 'the 4th share from one session in an hour is limited');
  assert.equal(last.body.error_code, 'RATE_LIMITED');
}
for (const [mod, path, build] of ENDPOINTS) {
  const who = visitor(); const before = writes(); let status = 0;
  for (let i = 0; i < 8; i += 1) {
    const token = await newToken(who); // a bot minting a fresh session each time keeps the same IP
    status = (await post(mod, path, build(), who, { token })).status;
    if (status === 429) break;
  }
  assert.equal(status, 429, `${path}: one IP minting fresh sessions is still limited per IP`);
  assert.ok(writes() - before <= 6 * 2, `${path}: no more than the per-IP limit reached the sheet`);
}
{
  resetMemoryStore();
  const small = { ...env, LEAD_DAILY_MAX_WRITES: '2' };
  const results = [];
  for (let i = 0; i < 3; i += 1) { const who = visitor(); results.push((await post(share, '/api/pitch/share', shareBody(), who, { token: await newToken(who, small), e: small })).status); }
  assert.deepEqual(results, [200, 200, 429], 'the daily ceiling stops a spread-out botnet');
}

resetMemoryStore();
// 5. The limit store down -> 503, never let through.
{
  const broken = { ...env, PITCH_LAB_LIMITS: { get: async () => { throw new Error('kv down'); }, put: async () => { throw new Error('kv down'); } } };
  const who = visitor(); const token = await newToken(who, broken); const before = writes();
  const r = await post(share, '/api/pitch/share', shareBody(), who, { token, e: broken });
  assert.equal(r.status, 503, 'rate-limit store outage must refuse');
  assert.equal(writes(), before);
}

// 5b. The limit store binding missing altogether -> 503 and a log line, never counted in memory.
for (const [mod, path, build] of ENDPOINTS) {
  const { PITCH_LAB_LIMITS, ...unbound } = env;
  const who = visitor(); const token = await newToken(who, unbound); const before = writes(); const turnstileBefore = upstream.turnstile;
  const logged = []; const realError = console.error; console.error = (...a) => logged.push(a.join(' '));
  let r; try { r = await post(mod, path, build(), who, { token, e: unbound }); } finally { console.error = realError; }
  assert.equal(r.status, 503, `${path}: no limit-store binding must refuse, not count in memory`);
  assert.equal(r.body.error_code, 'LIMITS_UNAVAILABLE');
  assert.ok(logged.some((l) => l.includes('PITCH_LAB_LIMITS')), `${path}: the missing binding is logged`);
  assert.equal(writes(), before, `${path}: nothing reached Network OS or the sheet`);
  assert.equal(upstream.turnstile, turnstileBefore, `${path}: refused before a single-use Turnstile token is spent`);
}

// 6. Body size and shape.
for (const [mod, path, build] of ENDPOINTS) {
  const who = visitor(); const token = await newToken(who); const before = writes();
  const big = await post(mod, path, build({ filler: 'x'.repeat(40000) }), who, { token });
  assert.equal(big.status, 413, `${path} oversize body is 413`);
  const notJson = await post(mod, path, 'this is not json', who, { token });
  assert.equal(notJson.status, 400, `${path} non-JSON body is 400`);
  const array = await post(mod, path, [1, 2], who, { token });
  assert.equal(array.status, 400, `${path} array body is 400`);
  assert.equal(writes(), before);
}

// 7. Allow-list and caps: nothing the caller adds reaches Network OS or the sheet.
{
  const who = visitor(); const token = await newToken(who);
  const optedIn = await post(profile, '/api/pitch/profile-capture', profileBody(), who, { token });
  assert.equal(optedIn.status, 200, optedIn.text);
  upstream.sheet.length = 0; upstream.queue.length = 0;
  const hostile = shareBody({
    admin: true, role: 'owner', __proto__x: 1,
    aiPersona: 'Evil Persona',
    founder: { ...founder, name: 'N'.repeat(400), companyName: 'C'.repeat(400), website: 'https://e.example/' + 'w'.repeat(400), isAdmin: true },
    consent: { ...consentShare, disclaimersAcknowledged: { ...consentShare.disclaimersAcknowledged, injected_key: true } },
    storyCard: { ...card, oneLinePitch: 'P'.repeat(1500), extraField: 'nope' },
    deckContext: { deck_context_used: true, filename: 'f'.repeat(400), secret: 'nope' },
    profileCapture: { intakeId: 'i'.repeat(400), other: 'nope' }
  });
  const r = await post(share, '/api/pitch/share', hostile, who, { token });
  assert.equal(r.status, 200, r.text);
  const queued = upstream.queue[0]; const sheet = upstream.sheet[0];
  assert.equal(queued.ai_persona, 'AI Scooter', 'persona is fixed server side');
  assert.ok(queued.founder.name.length <= 160 && queued.founder.company_name.length <= 180 && queued.founder.website.length <= 241, 'founder fields are capped');
  assert.ok(queued.packet.one_liner.length <= 1200, 'story card text is capped');
  assert.ok(queued.packet.deck_filename.length <= 240 && queued.profile_capture_intake_id.length <= 180, 'deck and profile ids are capped');
  assert.deepEqual(Object.keys(queued.disclaimers_acknowledged).sort(), ['ai_disclosure', 'network_review_only', 'no_guaranteed_follow_up', 'no_investment_advice'], 'only the four known acknowledgements pass');
  for (const forbidden of ['admin', 'role', 'isAdmin', 'injected_key', 'extraField', 'secret', 'turnstileToken']) assert.ok(!JSON.stringify([queued, sheet]).includes(forbidden), `${forbidden} never reaches Network OS`);
  assert.ok(sheet.name.length <= 160 && sheet.company.length <= 180 && sheet.founder_website.length <= 241, 'sheet fields are capped');
  assert.equal(sheet.company, 'C'.repeat(180), 'company name now reaches the sheet row');
}

// 7b. The allow-lists and the sheet door enforce caps and text-safety on their own (not only through the handler).
{
  const longName = 'N'.repeat(900);
  const p = sanitizeProfileBody({ founder: { name: longName, email: '=cmd@evil.example', companyName: '+SUM(1)' }, consent: {} });
  assert.equal(p.founder.name.length, 160, 'sanitizer caps the name');
  assert.equal(p.founder.email, '', 'an email starting with = + - is dropped');
  assert.equal(p.founder.companyName, "'+SUM(1)", 'sanitizer makes a formula-looking company name text');
  assert.equal(sanitizeShareBody({ storyCard: { oneLinePitch: 'P'.repeat(5000) } }).storyCard.oneLinePitch.length, 1200, 'sanitizer caps story fields');
  const sent = [];
  const fakeFetch = async (_u, init) => { sent.push(JSON.parse(init.body)); return Response.json({ ok: true }); };
  const result = await addFounderToNetworkSheet({ founder: { name: '=HYPERLINK("http://x")', email: 'ok@example.com', company_name: 'C'.repeat(900), website: '@evil' }, form: 'pitch_lab_share', context: '-2+3', networkOptIn: true }, env, fakeFetch);
  assert.equal(result, 'ok', 'sheet door accepts a valid row');
  assert.equal(sent[0].name, '\'=HYPERLINK("http://x")', 'sheet door makes a leading = text');
  assert.equal(sent[0].company.length, 180, 'sheet door caps the company');
  assert.equal(sent[0].founder_website, "'@evil", 'sheet door makes a leading @ text');
  assert.equal(sent[0].message, "'-2+3", 'sheet door makes a leading - text');
  assert.equal(await addFounderToNetworkSheet({ founder: { email: '-1@example.com' }, form: 'pitch_lab_share', networkOptIn: true }, env, fakeFetch), 'invalid', 'sheet door refuses an email starting with -');
}

// 8. Formula injection: a leading = + - @ (or tab / CR) is stored as text.
for (const [mod, path, build] of ENDPOINTS) {
  const who = visitor(); const token = await newToken(who);
  upstream.sheet.length = 0; upstream.queue.length = 0;
  const evil = { name: '=HYPERLINK("http://evil.example","x")', email: founder.email, companyName: '+cmd|calc', website: '@SUM(1+1)' };
  const r = await post(mod, path, build({ founder: evil }), who, { token });
  assert.equal(r.status, 200, r.text);
  const sheet = upstream.sheet[0];
  assert.equal(sheet.name, `'=HYPERLINK("http://evil.example","x")`);
  assert.equal(sheet.company, "'+cmd|calc");
  assert.equal(sheet.founder_website, "'@SUM(1+1)");
  for (const [label, value] of [['name', upstream.queue[0].founder.name], ['company', upstream.queue[0].founder.company_name], ['website', upstream.queue[0].founder.website]]) assert.match(value, /^'/, `${path} queue ${label} stored as text`);
  for (const lead of ['-2+3', '\t=1+1', '\r=1+1']) {
    upstream.sheet.length = 0;
    await post(mod, path, build({ founder: { ...founder, name: `${lead} Name` } }), who, { token: await newToken(who) });
    assert.match(upstream.sheet[0].name, /^'/, `${path} leading ${JSON.stringify(lead.slice(0, 2))} stored as text`);
  }
  upstream.sheet.length = 0;
  const bad = await post(mod, path, build({ founder: { ...founder, email: '=cmd|calc@example.com' } }), who, { token: await newToken(who) });
  assert.notEqual(upstream.sheet.length, 1, `${path} an email starting with = never becomes a sheet row`);
  // deliberate update (23 Dec 2026 legal PR): a malformed email has no stored opt-in, so the share route now answers 'not_consented' (still no row)
  assert.ok(bad.status === 400 || bad.body?.sheet === 'invalid' || bad.body?.sheet === 'not_consented', `${path} formula email is refused`);
}

// 9. No upstream (Google / Network OS) error text reaches the browser.
for (const [mod, path, build] of ENDPOINTS) {
  const who = visitor(); const token = await newToken(who);
  queueReply = () => Response.json({ ok: false, error_code: 'sheets api failed: spreadsheetId 1AbC', message: 'GoogleJsonResponseException: spreadsheet 1AbCdEf permission denied for service-account@proj.iam.gserviceaccount.com' }, { status: 500 });
  try {
    const r = await post(mod, path, build(), who, { token });
    assert.ok(!/google|spreadsheet|gserviceaccount|1AbC/i.test(r.text), `${path} must not echo upstream error text: ${r.text}`);
    assert.equal(r.body.ok, false);
    assert.equal(r.body.error_code, 'NETWORK_OS_REJECTED');
  } finally { queueReply = () => Response.json({ ok: true, intake_id: 'i1', profile_id: 'p1', review_status: 'lead_captured', database_write_status: 'stored', contact_created: false }); }
}

// 10. One submission, stored once. The browser's submissionId is the idempotency key.
const okReply = () => Response.json({ ok: true, intake_id: 'i1', profile_id: 'p1', review_status: 'lead_captured', database_write_status: 'stored', contact_created: false });
const SUB = 'abcd1234abcd1234abcd1234abcd1234';
{
  const who = visitor(); const token = await newToken(who);
  upstream.sheet.length = 0; upstream.queue.length = 0;
  const first = await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: SUB }), who, { token });
  assert.equal(first.status, 200, first.text);
  assert.equal(upstream.sheet[0].submission_id, `pitchlab_${SUB}`, 'the sheet row carries the browser id, so it is one submission downstream too');
  const again = await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: SUB }), who, { token: await newToken(who) });
  assert.equal(again.status, 200); assert.equal(again.body.duplicate, true, 'the retry is answered from the saved result');
  assert.equal(again.body.received, true);
  assert.equal(upstream.sheet.length, 1, 'a retry never writes a second sheet row'); assert.equal(upstream.queue.length, 1, 'nor a second review-queue profile');
  // A founder who retries many times is never rate-limited once her save is done.
  for (let i = 0; i < 8; i += 1) assert.equal((await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: SUB }), who, { token: await newToken(who) })).status, 200, `retry ${i + 1} of a finished save answers, not 429`);
  assert.equal(upstream.sheet.length, 1);
}
// 11. Two taps racing: the second is told "in progress" (409, retryable), never stored beside the first, then answered from the record.
{
  const who = visitor(); const id = 'race1234race1234race1234'; upstream.sheet.length = 0; upstream.queue.length = 0;
  let release; const gate = new Promise((r) => { release = r; });
  queueReply = async () => { await gate; return okReply(); };
  try {
    const t1 = await newToken(who); const t2 = await newToken(who);
    const slow = post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: id }), who, { token: t1 });
    await new Promise((r) => setTimeout(r, 20));
    const racing = await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: id }), who, { token: t2 });
    assert.equal(racing.status, 409); assert.equal(racing.body.error_code, 'IN_PROGRESS');
    assert.equal(upstream.sheet.length, 1, 'only the first reached the sheet');
    release(); assert.equal((await slow).status, 200);
    const after = await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: id }), who, { token: await newToken(who) });
    assert.equal(after.body.duplicate, true); assert.equal(upstream.sheet.length, 1); assert.equal(upstream.queue.length, 1);
  } finally { queueReply = okReply; }
}
// 12. Network OS down but the sheet took it: 202 + received:true (honest: West Peek has it). Both down: 503 received:false and a retry runs.
{
  const who = visitor(); const id = 'half1234half1234half1234'; upstream.sheet.length = 0;
  queueReply = () => Response.json({ ok: false, error_code: 'NETWORK_OS_UNAVAILABLE' }, { status: 503 });
  try {
    const r = await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: id }), who, { token: await newToken(who) });
    assert.equal(r.status, 202, r.text); assert.equal(r.body.received, true); assert.match(r.body.message, /received your details/i);
    const retry = await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: id }), who, { token: await newToken(who) });
    assert.equal(retry.status, 202); assert.equal(retry.body.duplicate, true); assert.equal(upstream.sheet.length, 1, 'the 202 save is not re-sent');
  } finally { queueReply = okReply; }
  const realFetch = globalThis.fetch; const id2 = 'dead1234dead1234dead1234';
  globalThis.fetch = async (url, init) => (String(url) === SHEET_URL ? new Response('down', { status: 500 }) : realFetch(url, init));
  queueReply = () => Response.json({ ok: false, error_code: 'NETWORK_OS_UNAVAILABLE' }, { status: 503 });
  try {
    const r = await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: id2 }), who, { token: await newToken(who) });
    assert.equal(r.status, 503, `nothing stored must never be 202: ${r.text}`); assert.equal(r.body.received, false);
  } finally { globalThis.fetch = realFetch; queueReply = okReply; }
  const later = await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: id2 }), who, { token: await newToken(who) });
  assert.equal(later.status, 200); assert.notEqual(later.body.duplicate, true, 'a failed save does not block its own retry');
}
// 13. A 400 names what to fix and says nothing was received.
{
  const who = visitor();
  const r = await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: 'bad01234bad01234bad01234', founder: { ...founder, email: 'not-an-email' } }), who, { token: await newToken(who) });
  assert.equal(r.status, 400, r.text); assert.equal(r.body.received, false); assert.ok(r.body.errors?.founder?.email, 'the field to fix is named');
}
// 14. A malformed id is ignored (no claim, still saved); the limit store down is refused, never approved.
{
  const who = visitor();
  const r = await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: 'short' }), who, { token: await newToken(who) });
  assert.equal(r.status, 200); assert.equal(r.body.duplicate, undefined);
  const brokenKv = { get: async () => { throw new Error('kv down'); }, put: async () => { throw new Error('kv down'); }, delete: async () => { throw new Error('kv down'); } };
  const w2 = visitor(); const tok = await newToken(w2); const b = writes();
  {
    const down = await post(profile, '/api/pitch/profile-capture', profileBody({ submissionId: 'kvdown12kvdown12kvdown12' }), w2, { token: tok, e: { ...env, PITCH_LAB_LIMITS: brokenKv } });
    assert.equal(down.status, 503, down.text); assert.equal(writes(), b, 'nothing is written when the limit store is down');
  }
}

// 15. /api/pitch/lead-stuck: a log line AND an alarm email to the developer's two inboxes, once per stuck
// submission, no personal details, signed session only. Fakes only: no real email is sent.
{
  const lines = []; const realError = console.error; console.error = (...a) => { lines.push(a.map(String).join(' ')); };
  const stuckLines = () => lines.filter((l) => l.startsWith('pitch lab lead stuck') && !/email/.test(l));
  const forgotten = ['TEST Founder', 'test-founder@example.com', 'TEST Co'];
  try {
    const who = visitor(); const token = await newToken(who);
    const report = (b, o = {}) => post(stuck, '/api/pitch/lead-stuck', b, o.who || who, { token: 'token' in o ? o.token : token, e: o.e });
    const good = { submissionId: 'stuck1234stuck1234stuck1', attempts: 6, queuedAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(), lastErrorCode: 'LIMITS_UNAVAILABLE', name: 'TEST Founder', email: 'test-founder@example.com', companyName: 'TEST Co' };
    assert.equal((await report(good, { token: undefined })).status, 401, 'no session, no report');
    assert.equal(lines.length, 0); assert.equal(alarm.mailer.length, 0, 'no session, no email');
    assert.equal((await report({ ...good, submissionId: 'x' })).status, 400, 'bad id refused');
    assert.equal(alarm.mailer.length, 0, 'a refused report sends no email');
    const r1 = await report(good); assert.equal(r1.status, 200); assert.equal(r1.body.alerted, true); assert.equal(r1.body.emailed, true);
    const logged = stuckLines();
    assert.equal(logged.length, 1); assert.match(logged[0], /stuck1234stuck1234stuck1/); assert.match(logged[0], /"attempts":6/); assert.match(logged[0], /"waited_hours":5/);
    assert.doesNotMatch(logged[0], /TEST Founder|test-founder|TEST Co|@/, 'no personal details in the alert line');
    // The email: both developer inboxes, the glaring subject, the red banner, the id and counts, no personal details.
    assert.equal(alarm.mailer.length, 2, 'one email per developer address');
    assert.deepEqual(alarm.mailer.map((m) => m.body.to).sort(), ['seq.taylor@gmail.com', 'sequoia@westpeek.ventures']);
    for (const m of alarm.mailer) {
      assert.equal(m.secret, 'm'.repeat(32), 'the mailer is called with its secret');
      assert.ok(m.body.subject.startsWith('🔴 STUCK — NEEDS YOU:'), m.body.subject);
      assert.match(m.body.html, /#c62828/); assert.match(m.body.html, /🔴 STUCK — NEEDS YOU/);
      for (const part of [m.body.subject, m.body.text, m.body.html]) {
        for (const f of forgotten) assert.ok(!part.includes(f), `no founder detail (${f}) in the alarm email`);
      }
      assert.match(m.body.text, /stuck1234stuck1234stuck1/); assert.match(m.body.text, /6 tries/); assert.match(m.body.text, /5 hours/); assert.match(m.body.text, /LIMITS_UNAVAILABLE/);
    }
    const r2 = await report(good); assert.equal(r2.body.alerted, false); assert.equal(stuckLines().length, 1, 'once per submission'); assert.equal(alarm.mailer.length, 2, 'no second email for the same submission');
    // Abuse: one address cannot flood the alarm, and all addresses together cannot send more than 4 emails an hour.
    const flood = visitor(); const ft = await newToken(flood); let refused = 0; let held = 0;
    for (let i = 0; i < 8; i += 1) { const r = await post(stuck, '/api/pitch/lead-stuck', { ...good, submissionId: `flood${String(i).padStart(2, '0')}flood${String(i).padStart(2, '0')}flood` }, flood, { token: ft }); if (r.status === 429) refused += 1; if (r.body?.emailed === false) held += 1; }
    assert.ok(refused >= 1, 'one address cannot flood the alert log');
    assert.ok(held >= 1, 'past the hourly cap the report is logged but not emailed');
    assert.ok(alarm.mailer.length <= 4 * 2, `at most 4 alarm emails an hour (saw ${alarm.mailer.length / 2})`);
    // KV down: still logs AND still emails (an alarm errs loud), flagged.
    const brokenKv = { get: async () => { throw new Error('kv down'); }, put: async () => { throw new Error('kv down'); }, delete: async () => { throw new Error('kv down'); } };
    const w3 = visitor(); const t3 = await newToken(w3); const before3 = alarm.mailer.length;
    const r3 = await post(stuck, '/api/pitch/lead-stuck', { ...good, submissionId: 'kvdownstuck1234kvdown' }, w3, { token: t3, e: { ...env, PITCH_LAB_LIMITS: brokenKv } });
    assert.equal(r3.body.alerted, true); assert.ok(lines.some((l) => /kvdownstuck1234kvdown/.test(l) && /"dedupe":"unavailable"/.test(l)), 'an unreadable counter still alerts, flagged');
    assert.equal(alarm.mailer.length, before3 + 2, 'an unreadable counter still sends the email');

    // Outage: each way the email can fail ends refused (502), never "alerted", and the report can be retried.
    resetMemoryStore();
    const w4 = visitor(); const t4 = await newToken(w4);
    const lost = { ...good, submissionId: 'mailfail1234mailfail1234' };
    const send4 = (e) => post(stuck, '/api/pitch/lead-stuck', lost, w4, { token: t4, e });
    alarm.mailerReply = () => new Response('boom', { status: 500 }); const mailer0 = alarm.mailer.length; const resend0 = alarm.resend.length;
    const viaBackup = await send4({ ...env, EMAIL_API_KEY: 're_test_key', EMAIL_FROM: 'Pitch Lab <pitchlab@example.test>' });
    assert.equal(viaBackup.status, 200, 'the mailer failing falls back to Resend'); assert.equal(viaBackup.body.emailed, true);
    assert.equal(alarm.mailer.length - mailer0, 2); assert.equal(alarm.resend.length - resend0, 2, 'Resend carried it to both addresses');
    assert.ok(alarm.resend.every((r) => r.subject.startsWith('🔴 STUCK — NEEDS YOU:') && !forgotten.some((f) => JSON.stringify(r).includes(f))));
    resetMemoryStore(); alarm.resendReply = () => new Response('nope', { status: 401 });
    const bothDown = await send4({ ...env, EMAIL_API_KEY: 're_test_key', EMAIL_FROM: 'Pitch Lab <pitchlab@example.test>' });
    assert.equal(bothDown.status, 502, bothDown.text); assert.equal(bothDown.body.error_code, 'ALERT_EMAIL_FAILED'); assert.notEqual(bothDown.body.alerted, true);
    assert.ok(lines.some((l) => /email NOT sent/.test(l) && /mailkey|mailfail1234mailfail1234/.test(l)), 'a failed email is logged');
    alarm.mailerReply = () => Response.json({ ok: true }); alarm.resendReply = () => Response.json({ id: 'r2' });
    const retry = await send4(env); assert.equal(retry.status, 200, 'a failed email leaves the submission unmarked, so the browser retry sends it'); assert.equal(retry.body.emailed, true);
    resetMemoryStore();
    const w5 = visitor(); const t5 = await newToken(w5); const mailer1 = alarm.mailer.length;
    const unconfigured = await post(stuck, '/api/pitch/lead-stuck', { ...good, submissionId: 'noconfig1234noconfig12' }, w5, { token: t5, e: { ...env, FORMS_MAILER: undefined, FORMS_MAILER_SECRET: '', EMAIL_API_KEY: 'DISABLED_UNLESS_EMAIL_PROVIDER_SELECTED' } });
    assert.equal(unconfigured.status, 502); assert.equal(unconfigured.body.error_code, 'ALERT_EMAIL_NOT_CONFIGURED'); assert.equal(alarm.mailer.length, mailer1);
    assert.ok(lines.some((l) => /noconfig1234noconfig12/.test(l)), 'the log line still names it when no email channel is configured');
    // A thrown mailer (network) is also a refusal, not a crash.
    resetMemoryStore(); const w6 = visitor(); const t6 = await newToken(w6);
    const thrown = await post(stuck, '/api/pitch/lead-stuck', { ...good, submissionId: 'thrown1234thrown1234th' }, w6, { token: t6, e: { ...env, FORMS_MAILER: { fetch: async () => { throw new Error('service binding down'); } } } });
    assert.equal(thrown.status, 502); assert.equal(thrown.body.error_code, 'ALERT_EMAIL_FAILED');
  } finally { console.error = realError; }
}

// 15b. A drill report (id starts TEST) says TEST in the subject, banner and first line, so it is never read as a real
// stuck founder (22 Dec 2026: the go-live alarm landed with TEST only in the body). A real id is labelled exactly as before.
{
  const test = stuckAlarmEmail({ submissionId: 'TEST-golive-1234567890', attempts: 3, waitedHours: 2, lastErrorCode: 'X' });
  assert.ok(test.subject.startsWith('TEST — '), `a TEST id starts the subject with "TEST — ": ${test.subject}`);
  assert.ok(test.subject.includes('🔴 STUCK — NEEDS YOU:'), 'the usual stuck prefix still follows');
  assert.ok(test.text.startsWith('THIS IS A TEST.'), 'the text opens with the TEST line');
  assert.match(test.html, /TEST — 🔴 STUCK — NEEDS YOU<\/div>/, 'the red banner says TEST');
  const real = stuckAlarmEmail({ submissionId: 'a1b2c3d4e5f6a7b8c9d0', attempts: 3, waitedHours: 2, lastErrorCode: 'X' });
  assert.ok(real.subject.startsWith('🔴 STUCK — NEEDS YOU:'), 'a real id keeps the plain stuck subject');
  assert.doesNotMatch(real.subject + real.text + real.html, /TEST/, 'a real report never mentions TEST');
  // Through the real route: the email that would reach the two inboxes.
  resetMemoryStore(); alarm.mailer.length = 0; alarm.mailerReply = () => Response.json({ ok: true });
  const w = visitor(); const t = await newToken(w);
  const sent = await post(stuck, '/api/pitch/lead-stuck', { submissionId: 'TEST-route-drill-123456', attempts: 2, queuedAt: new Date(Date.now() - 3600 * 1000).toISOString(), lastErrorCode: 'DRILL' }, w, { token: t });
  assert.equal(sent.status, 200, sent.text); assert.equal(alarm.mailer.length, 2);
  assert.ok(alarm.mailer.every((m) => m.body.subject.startsWith('TEST — ') && /TEST — 🔴 STUCK/.test(m.body.html)), 'the routed TEST email says TEST in subject and banner');
  resetMemoryStore(); alarm.mailer.length = 0;
}

// 15c. A later untick takes an earlier tick back: the next share adds nobody to the sheet.
{
  resetMemoryStore();
  const person = { ...founder, email: 'test-untick@example.com' };
  const sheetFor = async (mod, path, body) => {
    const who = visitor(); const token = await newToken(who); upstream.sheet.length = 0;
    const r = await post(mod, path, body, who, { token });
    assert.equal(r.status, 200, r.text);
    return upstream.sheet.length;
  };
  const tick = () => sheetFor(profile, '/api/pitch/profile-capture', profileBody({ founder: person }));
  const shareAs = (extra = {}) => sheetFor(share, '/api/pitch/share', shareBody({ founder: person, consent: { ...consentShare, ...extra } }));
  assert.equal(await tick(), 1);
  assert.equal(await shareAs(), 1, 'ticked: the share reaches the sheet');
  assert.equal(await shareAs({ networkOptOut: true }), 0, 'shared after unticking: no sheet row');
  assert.equal(await shareAs(), 0, 'and the old yes is gone');
  assert.equal(await tick(), 1);
  assert.equal(await sheetFor(profile, '/api/pitch/profile-capture', profileBody({ founder: person, consent: { ...consentProfile, networkOptIn: false } })), 0);
  assert.equal(await shareAs(), 0, 'told "not on the network": a later share adds nobody');
}

// 16. Method guard unchanged.
assert.equal((await profile.onRequest()).status, 405);

console.log('lead capture guard contract PASS');
