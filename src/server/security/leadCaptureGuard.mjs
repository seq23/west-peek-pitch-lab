// Guard for the two lead-capture endpoints that write a founder into Network OS and the partners'
// network sheet: POST /api/pitch/profile-capture and POST /api/pitch/share.
//
// Why: until 22 Dec 2026 both took any caller's JSON and signed it into Network OS, so anyone could
// write rows into the sheet (an open relay). Pitch Lab has no login (owner ruling 2026-11-03), so the
// proof that a real browser is posting is:
//   1. the signed, short-lived session token from GET /api/session (HMAC, bound to IP + user agent);
//   2. a Cloudflare Turnstile token (single use, checked server side). Fails CLOSED: if the secret is
//      missing or Cloudflare cannot be reached the request is refused, never approved;
//   3. per-IP, per-session and global daily counters in the PITCH_LAB_LIMITS KV. If the counters
//      cannot be read or written, or the binding is missing altogether, the request is refused
//      (503 + a log line), never let through and never counted in per-isolate memory;
//   4. a strict allow-list of fields with length caps (the caller never chooses persona, consent
//      version keys or extra keys) and a 32 KB body cap.
// A request is counted before any Network OS call, so a bot loop is stopped before it costs a write.
// KV counters are read-then-write, not atomic: a burst can overshoot a limit by a few; Turnstile and
// the daily ceiling bound the rest.

import { hasNetworkConsent, recordNetworkConsent } from '../network/networkConsent.mjs';
import { safeCell } from '../network/siteFormIntakeClient.mjs';
import { jsonResponse, verifySessionToken, readBody, store, clientIp, sha256 } from './paidEndpointGuard.mjs';
import { validateFounderContact } from '../network/pitchLabHandoffContract.mjs';
import { HONEYPOT_FIELD } from '../../runtime/profileFormMarkup.mjs';
import { NETWORK_OPT_IN_FIELD, NETWORK_OPT_IN_VALUE, NETWORK_OPT_IN_VERSION } from '../../runtime/networkOptIn.mjs';

export const LEAD_ENDPOINTS = {
  profile_capture: { maxBodyBytes: 16384, perHourIp: 6, perHourSession: 4, idempotent: true },
  share: { maxBodyBytes: 32768, perHourIp: 6, perHourSession: 3 },
  // The no-script form (POST /practice/). No session and no Turnstile are possible there, so its own
  // daily ceiling is small: a script posing as a browser can add at most this many rows a day.
  profile_plain_form: { maxBodyBytes: 8192, perHourIp: 3, perDay: 40 }
};
const DAILY_CEILING_DEFAULT = 1000;

function getEnv(env, key) { return String(env?.[key] ?? '').trim(); }

export async function verifyLeadTurnstile({ env, token, request, fetchImpl = fetch }) {
  const secret = getEnv(env, 'TURNSTILE_SECRET_KEY');
  if (!secret || !token) return false;
  try {
    const form = new URLSearchParams({ secret, response: String(token), remoteip: clientIp(request) });
    const response = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const data = await response.json();
    return data?.success === true;
  } catch { return false; }
}

const LIMITED = { ok: false, error_code: 'RATE_LIMITED', message: 'Too many submissions from this browser. Your answers are saved here; please try again in a little while.' };

async function countAgainstLimits(env, endpoint, sid, request, nowMs) {
  const policy = LEAD_ENDPOINTS[endpoint];
  const kv = store(env);
  const hour = Math.floor(nowMs / 3600000);
  const day = new Date(nowMs).toISOString().slice(0, 10);
  const ceiling = policy.perDay || Number(getEnv(env, 'LEAD_DAILY_MAX_WRITES')) || DAILY_CEILING_DEFAULT;
  const checks = [
    [`pl:lead:day:${endpoint}:${day}`, ceiling, 86400],
    [`pl:lead:ip:${endpoint}:${clientIp(request)}:${hour}`, policy.perHourIp, 3600],
    ...(sid ? [[`pl:lead:sid:${endpoint}:${sid}:${hour}`, policy.perHourSession, 3600]] : [])
  ];
  try {
    const counts = [];
    for (const [key, limit, ttl] of checks) {
      const count = Number(await kv.get(key)) || 0;
      if (count >= limit) return jsonResponse(LIMITED, 429, { 'retry-after': ttl === 86400 ? '3600' : '600' });
      counts.push([key, count, ttl]);
    }
    for (const [key, count, ttl] of counts) await kv.put(key, count + 1, ttl);
    return null;
  } catch {
    return jsonResponse({ ok: false, error_code: 'LIMITS_UNAVAILABLE', message: 'Submissions are paused for a moment. Your answers are saved here; please try again shortly.' }, 503);
  }
}

// The counters live in the PITCH_LAB_LIMITS KV. A missing binding (a deploy that lost it) must refuse,
// not quietly count in per-isolate memory, where every isolate starts at zero and the limits stop limiting.
function limitStoreBound(env) {
  const kv = env?.PITCH_LAB_LIMITS;
  return Boolean(kv) && typeof kv.get === 'function' && typeof kv.put === 'function';
}

// Returns { ok: true, body } (the raw JSON, still to be allow-listed) or { ok: false, response }.
export async function guardLeadRequest({ request, env = {}, endpoint, fetchImpl = fetch, nowMs = Date.now() }) {
  const policy = LEAD_ENDPOINTS[endpoint];
  if (!policy) throw new Error(`Unknown lead endpoint: ${endpoint}`);
  if (!limitStoreBound(env)) {
    console.error(`lead guard: PITCH_LAB_LIMITS KV binding is missing; refusing ${endpoint} (fail closed)`);
    return { ok: false, response: jsonResponse({ ok: false, error_code: 'LIMITS_UNAVAILABLE', message: 'Submissions are paused for a moment. Your answers are saved here; please try again shortly.' }, 503) };
  }
  const read = await readBody(request, policy.maxBodyBytes);
  if (read.tooLarge) return { ok: false, response: jsonResponse({ ok: false, error_code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' }, 413) };
  if (!read.value) return { ok: false, response: jsonResponse({ ok: false, error_code: 'INVALID_JSON', message: 'Request body must be valid JSON.' }, 400) };

  const session = await verifySessionToken({ request, env, nowMs });
  if (!session.ok) return { ok: false, response: jsonResponse({ ok: false, error_code: 'SESSION_REQUIRED', message: 'Please refresh the page and try again. Your answers are saved here.' }, 401) };
  if (!(await verifyLeadTurnstile({ env, token: read.value.turnstileToken, request, fetchImpl }))) {
    return { ok: false, response: jsonResponse({ ok: false, error_code: 'CHALLENGE_FAILED', message: 'We could not confirm this browser. Please refresh the page and try again. Your answers are saved here.' }, 403) };
  }
  // A repeat of a submission that already went through is answered from the stored result before any
  // limit is counted: a founder retrying on bad Wi-Fi must not be rate-limited out of a save that worked.
  const claimed = policy.idempotent ? await claimSubmission(env, endpoint, sanitizeSubmissionId(read.value.submissionId)) : { ok: true, claim: null };
  if (!claimed.ok) return { ok: false, response: claimed.response };
  const limited = await countAgainstLimits(env, endpoint, session.sid, request, nowMs);
  if (limited) { await settleSubmission(claimed.claim, { stored: false }); return { ok: false, response: limited }; }
  return { ok: true, body: read.value, claim: claimed.claim };
}

// ---- the no-script form (POST /practice/) -------------------------------------------------------
// A plain HTML form cannot send the session header or solve Turnstile. What stands in for them: the
// browser's own same-site headers, the honeypot, validation before anything is counted, 3 an hour per
// IP and policy.perDay in all. A caller can forge the headers, so the daily ceiling is the real bound.
function sameSite(request) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  const origin = request.headers.get('origin');
  if (origin) return origin === new URL(request.url).origin;
  if (site === 'same-origin') return true;
  // Older browsers send neither Origin nor Sec-Fetch-Site on a form POST: the Referer is all they offer.
  const referer = request.headers.get('referer');
  if (!referer) return false;
  try { return new URL(referer).origin === new URL(request.url).origin; } catch { return false; }
}
const PLAIN = {
  notOurs: 'We could not confirm this came from the Pitch Lab page. Please fill in the form below.',
  tooLarge: 'That was too long to send. Please shorten it and try again.',
  honeypot: 'A hidden box on the form was filled in, often by an autofill tool. Please press the button again.',
  invalid: 'Name, a valid email, and company or project are required.',
  limited: 'Too many tries from this connection. Please press the button again in an hour.',
  down: 'We could not save your details just now. Please press the button again in a few minutes.'
};

// Returns { ok: true, body, claim, values } or { ok: false, status, message, values } plus
// received: true (this exact submission is already stored) or alarmId + code (our side failed).
export async function guardPlainFormLead({ request, env = {}, nowMs = Date.now() }) {
  const endpoint = 'profile_plain_form';
  const policy = LEAD_ENDPOINTS[endpoint];
  const refuse = (status, message, extra = {}) => ({ ok: false, status, message, values: {}, ...extra });
  if (!sameSite(request)) return refuse(403, PLAIN.notOurs);
  if (!/^application\/x-www-form-urlencoded\b/i.test(request.headers.get('content-type') || '')) return refuse(415, PLAIN.notOurs);
  if (Number(request.headers.get('content-length') || 0) > policy.maxBodyBytes) return refuse(413, PLAIN.tooLarge);
  const raw = await request.text();
  if (raw.length > policy.maxBodyBytes) return refuse(413, PLAIN.tooLarge);
  const form = new URLSearchParams(raw);
  const values = Object.fromEntries([['name', 160], ['email', 254], ['companyName', 180], ['website', 240]].map(([key, max]) => [key, (form.get(key) || '').slice(0, max)]));
  values.networkOptIn = form.get(NETWORK_OPT_IN_FIELD) === NETWORK_OPT_IN_VALUE; // only so a re-drawn form keeps the tick
  if (form.get(HONEYPOT_FIELD)) return refuse(400, PLAIN.honeypot, { values });
  const founder = founderOf(values);
  if (!validateFounderContact(founder).ok) return refuse(400, PLAIN.invalid, { values });
  // No script means no random id from the browser: the same details are the same submission, so a
  // refresh or a second tap is answered from the first one's record.
  const submissionId = `plain-${await sha256(JSON.stringify(Object.values(founder).map((v) => v.toLowerCase())))}`;
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const down = (alarmId, code) => refuse(503, PLAIN.down, { values, alarmId, code });
  if (!limitStoreBound(env)) return down(submissionId, 'LIMITS_UNAVAILABLE');
  const claimed = values.networkOptIn
    ? await claimSubmission(env, endpoint, submissionId)
    : { ok: true, claim: null };
  let replay;
  if (!claimed.ok) {
    const { status } = claimed.response;
    if (status === 200 || status === 202) {
      const stored = await claimed.response.clone().json().catch(() => null);
      replay = refuse(status, '', { values, received: true, sheet: stored?.sheet });
      if (await hasNetworkConsent(env, founder.email)) return replay;
    } else if (status === 409) return refuse(409, 'Your details are already being saved. Please press the button again in a minute to check.', { values });
    else return down(submissionId, 'LIMITS_UNAVAILABLE');
  }
  const limited = await countAgainstLimits(env, endpoint, '', request, nowMs);
  if (limited) {
    await settleSubmission(claimed.claim, { stored: false });
    if (limited.status !== 429) return down(submissionId, 'LIMITS_UNAVAILABLE');
    // The per-day ceiling turns away real founders, so it alarms (once a day); one IP's limit does not.
    if (limited.headers.get('retry-after') === '3600') return refuse(429, 'We could not take more sign-ups this way today. Please try again tomorrow, or turn JavaScript on and reload the practice page.', { values, alarmId: `plain-form-daily-ceiling-${today}`, code: 'DAILY_CEILING' });
    return refuse(429, PLAIN.limited, { values });
  }
  if (!values.networkOptIn) return refuse(200, '', { values, notAdded: true });
  // A new explicit yes can restore consent without resending a previously stored lead.
  if (replay) {
    if (await recordNetworkConsent(env, founder.email)) return replay;
    return down(submissionId, 'CONSENT_NOT_RECORDED');
  }
  const body = {
    founder: values,
    // The notice sits on the form itself, above the button; these are the values the page script sends.
    consent: { profileCaptureNoticeShown: true, networkOptIn: true, networkOptInVersion: NETWORK_OPT_IN_VERSION, consentVersion: 'pitch-lab-profile-v1', consentedAt: new Date(nowMs).toISOString(), disclaimersAcknowledged: Object.fromEntries(ACK_KEYS.profile.map((key) => [key, true])) },
    submissionId
  };
  return { ok: true, body, claim: claimed.claim, values };
}

// ---- one submission, one profile (idempotency key) ----------------------------------------------
// The browser mints a random id per submission and sends it with every try (retry, second tap, next
// visit). The first try claims it in the PITCH_LAB_LIMITS KV; a later try with the same id gets the
// stored answer back and writes nothing. While the first try is still running a second one is told
// 409 IN_PROGRESS (retryable), never run beside it. A try that stored nothing releases the claim so the
// retry can run. KV is not atomic: the claim is written then read back, which narrows the race but
// cannot close it; the sheet door also upserts by email, so a leaked duplicate costs a second review
// row at worst, never a second contact.
const SUBMISSION_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;
export function sanitizeSubmissionId(value) { return typeof value === 'string' && SUBMISSION_ID_RE.test(value) ? value : ''; }
const CLAIM_TTL = 120;
const DONE_TTL = 7 * 86400;
const claimKey = (endpoint, id) => `pl:lead:idem:${endpoint}:${id}`;
const IN_PROGRESS = { ok: false, error_code: 'IN_PROGRESS', message: 'Your details are already being saved. This page will confirm in a moment.' };

// { ok: true, claim } to go ahead, { ok: false, response } to answer straight away. Fails closed (503).
export async function claimSubmission(env, endpoint, id) {
  if (!id) return { ok: true, claim: null };
  const kv = store(env);
  const key = claimKey(endpoint, id);
  try {
    const seen = await kv.get(key);
    if (seen && String(seen).startsWith('done:')) {
      const saved = JSON.parse(String(seen).slice(5));
      return { ok: false, response: jsonResponse({ ...saved.body, duplicate: true }, saved.status) };
    }
    if (seen) return { ok: false, response: jsonResponse(IN_PROGRESS, 409, { 'retry-after': '5' }) };
    const nonce = `pending:${crypto.randomUUID()}`;
    await kv.put(key, nonce, CLAIM_TTL);
    if ((await kv.get(key)) !== nonce) return { ok: false, response: jsonResponse(IN_PROGRESS, 409, { 'retry-after': '5' }) };
    return { ok: true, claim: { kv, key, nonce } };
  } catch {
    return { ok: false, response: jsonResponse({ ok: false, error_code: 'LIMITS_UNAVAILABLE', message: 'Submissions are paused for a moment. Your answers are saved here; please try again shortly.' }, 503) };
  }
}
// Remember what was answered (stored: true) or let the claim go (stored: false) so a retry can run.
export async function settleSubmission(claim, { stored, status, body }) {
  if (!claim) return;
  try {
    if (stored) await claim.kv.put(claim.key, `done:${JSON.stringify({ status, body })}`, DONE_TTL);
    else await claim.kv.delete(claim.key);
  } catch (error) { console.error('lead idempotency claim not settled', JSON.stringify({ error: String(error).slice(0, 120) })); }
}

// ---- allow-lists ------------------------------------------------------------------------------

function text(value, max) {
  const flat = typeof value === 'string' || typeof value === 'number' ? String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  return safeCell(flat.length > max ? flat.slice(0, max) : flat);
}
const EMAIL_RE = /^[^@\s=+\-][^@\s]*@[^@\s]+\.[^@\s]+$/;
function founderOf(raw) {
  const email = typeof raw?.email === 'string' ? raw.email.trim().toLowerCase().slice(0, 254) : '';
  return {
    name: text(raw?.name, 160),
    email: EMAIL_RE.test(email) ? email : '',
    companyName: text(raw?.companyName, 180),
    website: text(raw?.website, 240)
  };
}
const ACK_KEYS = { profile: ['ai_disclosure', 'answers_private_until_share', 'no_guaranteed_follow_up', 'network_review_only'], share: ['ai_disclosure', 'no_investment_advice', 'no_guaranteed_follow_up', 'network_review_only'] };
function acks(raw, keys) { return Object.fromEntries(keys.map((key) => [key, raw?.[key] === true])); }
function isoOrEmpty(value) { const s = typeof value === 'string' ? value.slice(0, 40) : ''; return s && !Number.isNaN(Date.parse(s)) ? s : ''; }

export function sanitizeProfileBody(body) {
  const c = body?.consent;
  return {
    founder: founderOf(body?.founder),
    consent: {
      profileCaptureNoticeShown: c?.profileCaptureNoticeShown === true,
      // The founder-network opt-in: only the exact boolean true counts, and only with the current wording's version.
      networkOptIn: c?.networkOptIn === true,
      networkOptInVersion: text(c?.networkOptInVersion, 60),
      consentVersion: text(c?.consentVersion, 40),
      consentedAt: isoOrEmpty(c?.consentedAt),
      disclaimersAcknowledged: acks(c?.disclaimersAcknowledged, ACK_KEYS.profile)
    },
    submissionId: sanitizeSubmissionId(body?.submissionId),
    aiPersona: 'AI Scooter'
  };
}

const STORY_KEYS = ['oneLinePitch', 'companySummary', 'customer', 'problem', 'solution', 'proofTraction', 'founderEdge', 'whyNow', 'biggestStoryGap', 'biggestObjection', 'suggestedNextRelationships', 'nextSteps'];
export function sanitizeShareBody(body) {
  const c = body?.consent;
  const card = body?.storyCard;
  const p = body?.profileCapture;
  return {
    founder: founderOf(body?.founder),
    consent: {
      shareWithWestPeek: c?.shareWithWestPeek === true,
      includeDeckFile: c?.includeDeckFile === true,
      includePracticeVideo: c?.includePracticeVideo === true,
      networkOptOut: c?.networkOptOut === true,
      consentVersion: text(c?.consentVersion, 40),
      consentedAt: isoOrEmpty(c?.consentedAt),
      disclaimersAcknowledged: acks(c?.disclaimersAcknowledged, ACK_KEYS.share)
    },
    storyCard: Object.fromEntries(STORY_KEYS.map((key) => [key, text(card?.[key], 1200)])),
    deckContext: { deck_context_used: body?.deckContext?.deck_context_used === true, filename: text(body?.deckContext?.filename, 240) },
    profileCapture: { intakeId: text(p?.intakeId ?? p?.intake_id, 180), profileId: text(p?.profileId ?? p?.profile_id, 180) },
    aiPersona: 'AI Scooter'
  };
}
