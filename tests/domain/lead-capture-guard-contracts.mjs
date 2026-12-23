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
import { sanitizeProfileBody, sanitizeShareBody } from '../../src/server/security/leadCaptureGuard.mjs';
import { addFounderToNetworkSheet } from '../../src/server/network/siteFormIntakeClient.mjs';

const SHEET_URL = 'https://network.example.test/api/intake/site-form';
const QUEUE = 'https://network.example.test/api/intake/pitch-lab';
// A Map-backed stand-in for the PITCH_LAB_LIMITS KV binding (the guard refuses without one).
const kvData = new Map();
const fakeKv = {
  get: async (key) => { const hit = kvData.get(key); return hit && hit.until > Date.now() ? hit.value : null; },
  put: async (key, value, opts = {}) => { kvData.set(key, { value: String(value), until: Date.now() + (opts.expirationTtl || 60) * 1000 }); }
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
  NETWORK_OS_SHARED_SECRET: 'q'.repeat(32)
};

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

const consentProfile = { profileCaptureNoticeShown: true, consentVersion: 'pitch-lab-profile-v1', consentedAt: new Date().toISOString(), disclaimersAcknowledged: { ai_disclosure: true, answers_private_until_share: true, no_guaranteed_follow_up: true, network_review_only: true } };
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
  const result = await addFounderToNetworkSheet({ founder: { name: '=HYPERLINK("http://x")', email: 'ok@example.com', company_name: 'C'.repeat(900), website: '@evil' }, form: 'pitch_lab_share', context: '-2+3' }, env, fakeFetch);
  assert.equal(result, 'ok', 'sheet door accepts a valid row');
  assert.equal(sent[0].name, '\'=HYPERLINK("http://x")', 'sheet door makes a leading = text');
  assert.equal(sent[0].company.length, 180, 'sheet door caps the company');
  assert.equal(sent[0].founder_website, "'@evil", 'sheet door makes a leading @ text');
  assert.equal(sent[0].message, "'-2+3", 'sheet door makes a leading - text');
  assert.equal(await addFounderToNetworkSheet({ founder: { email: '-1@example.com' }, form: 'pitch_lab_share' }, env, fakeFetch), 'invalid', 'sheet door refuses an email starting with -');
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
  assert.ok(bad.status === 400 || bad.body?.sheet === 'invalid', `${path} formula email is refused`);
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

// 10. Method guard unchanged.
assert.equal((await profile.onRequest()).status, 405);

console.log('lead capture guard contract PASS');
