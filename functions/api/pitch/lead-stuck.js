// A founder's profile that this browser could not get to West Peek for hours: the browser tells us
// once, so it is never a silent loss. Two alerts: the Workers log line `pitch lab lead stuck`, and
// the stuck-alarm EMAIL to the developer's two inboxes (src/server/security/stuckAlarm.mjs), both
// carrying only the submission id, the attempt count, how long it has waited and the last error code.
// Neither carries the founder's name, email or company (those stay in the founder's browser).
// The email goes once per submission (marker kept only after a channel said ok, so a failed send is
// retried by the browser) and at most MAIL_PER_HOUR emails an hour in all; past that the log line
// still names the submission. Mail not configured or refused = 502, never "alerted".
// Needs only the signed session (the usual reason a lead is stuck is that the challenge or the
// limit store is refusing). Not a write path: nothing reaches Network OS or the sheet from here.
import { jsonResponse, verifySessionToken, readBody, store, clientIp } from '../../../src/server/security/paidEndpointGuard.mjs';
import { sendStuckAlarm, STUCK_MAIL_PER_HOUR as MAIL_PER_HOUR } from '../../../src/server/security/stuckAlarm.mjs';
import { sanitizeSubmissionId } from '../../../src/server/security/leadCaptureGuard.mjs';

const MAX_BODY = 1024;
const PER_IP_PER_HOUR = 5;
const SEEN_TTL = 30 * 86400;

export async function onRequestPost({ request, env }) {
  const read = await readBody(request, MAX_BODY);
  if (read.tooLarge) return jsonResponse({ ok: false, error_code: 'PAYLOAD_TOO_LARGE' }, 413);
  if (!read.value) return jsonResponse({ ok: false, error_code: 'INVALID_JSON' }, 400);
  const session = await verifySessionToken({ request, env });
  if (!session.ok) return jsonResponse({ ok: false, error_code: 'SESSION_REQUIRED' }, 401);
  const id = sanitizeSubmissionId(read.value.submissionId);
  if (!id) return jsonResponse({ ok: false, error_code: 'INVALID_SUBMISSION_ID' }, 400);

  const attempts = Math.min(10000, Math.max(0, Math.floor(Number(read.value.attempts) || 0)));
  const queuedMs = Date.parse(String(read.value.queuedAt || '').slice(0, 40));
  const waitedHours = Number.isFinite(queuedMs) ? Math.min(24 * 365, Math.max(0, Math.round((Date.now() - queuedMs) / 3600000))) : null;
  const lastErrorCode = String(read.value.lastErrorCode || '').replace(/[^A-Z0-9_]/g, '').slice(0, 40);

  // An alert errs loud: when the counters cannot be read the line is still written and the email still sent (flagged).
  let dedupe = 'kv';
  let kv = null;
  let seenKey = '';
  let mailKey = '';
  let mailCount = 0;
  try {
    kv = store(env);
    const hour = Math.floor(Date.now() / 3600000);
    const ipKey = `pl:lead:stuck-ip:${clientIp(request)}:${hour}`;
    seenKey = `pl:lead:stuck:${id}`;
    mailKey = `pl:lead:stuck-mail:${hour}`;
    if (await kv.get(seenKey)) return jsonResponse({ ok: true, alerted: false, already: true });
    const count = Number(await kv.get(ipKey)) || 0;
    if (count >= PER_IP_PER_HOUR) return jsonResponse({ ok: false, error_code: 'RATE_LIMITED' }, 429);
    await kv.put(ipKey, count + 1, 3600);
    mailCount = Number(await kv.get(mailKey)) || 0;
  } catch { dedupe = 'unavailable'; kv = null; }
  const fields = { submissionId: id, attempts, waitedHours, lastErrorCode };
  console.error('pitch lab lead stuck', JSON.stringify({ submission_id: id, attempts, waited_hours: waitedHours, last_error_code: lastErrorCode, dedupe }));
  if (kv && mailCount >= MAIL_PER_HOUR) {
    console.error('pitch lab lead stuck email held: hourly cap reached', JSON.stringify({ submission_id: id }));
    try { await kv.put(seenKey, '1', SEEN_TTL); } catch { /* the log line above already names it */ }
    return jsonResponse({ ok: true, alerted: true, emailed: false });
  }
  const mail = await sendStuckAlarm(env, fields);
  if (!mail.sent) {
    console.error('pitch lab lead stuck email NOT sent', JSON.stringify({ submission_id: id, configured: mail.configured, results: mail.results.map((r) => r.detail) }));
    return jsonResponse({ ok: false, error_code: mail.configured ? 'ALERT_EMAIL_FAILED' : 'ALERT_EMAIL_NOT_CONFIGURED' }, 502);
  }
  if (kv) { try { await kv.put(seenKey, '1', SEEN_TTL); await kv.put(mailKey, mailCount + 1, 3600); } catch { /* next report may email again: loud, not silent */ } }
  return jsonResponse({ ok: true, alerted: true, emailed: true });
}

export async function onRequest() {
  return jsonResponse({ ok: false, error_code: 'METHOD_NOT_ALLOWED', message: 'Use POST.' }, 405);
}
