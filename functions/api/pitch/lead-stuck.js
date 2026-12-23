// A founder's profile that this browser could not get to West Peek for hours: the browser tells us
// once, so it is never a silent loss. This repo's alert path is the Workers log (the same
// console.error lines the sheet-door failures use): ONE line per submission, `pitch lab lead stuck`,
// carrying the submission id, the attempt count, how long it has waited and the last error code.
// It never carries the founder's name, email or company (those stay in the founder's browser).
// Needs only the signed session (the usual reason a lead is stuck is that the challenge or the
// limit store is refusing). Not a write path: nothing reaches Network OS or the sheet from here.
import { jsonResponse, verifySessionToken, readBody, store, clientIp } from '../../../src/server/security/paidEndpointGuard.mjs';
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

  // An alert errs loud: when the counters cannot be read the line is still written (flagged).
  let dedupe = 'kv';
  try {
    const kv = store(env);
    const hour = Math.floor(Date.now() / 3600000);
    const ipKey = `pl:lead:stuck-ip:${clientIp(request)}:${hour}`;
    const seenKey = `pl:lead:stuck:${id}`;
    if (await kv.get(seenKey)) return jsonResponse({ ok: true, alerted: false, already: true });
    const count = Number(await kv.get(ipKey)) || 0;
    if (count >= PER_IP_PER_HOUR) return jsonResponse({ ok: false, error_code: 'RATE_LIMITED' }, 429);
    await kv.put(ipKey, count + 1, 3600);
    await kv.put(seenKey, '1', SEEN_TTL);
  } catch { dedupe = 'unavailable'; }
  console.error('pitch lab lead stuck', JSON.stringify({ submission_id: id, attempts, waited_hours: waitedHours, last_error_code: lastErrorCode, dedupe }));
  return jsonResponse({ ok: true, alerted: true });
}

export async function onRequest() {
  return jsonResponse({ ok: false, error_code: 'METHOD_NOT_ALLOWED', message: 'Use POST.' }, 405);
}
