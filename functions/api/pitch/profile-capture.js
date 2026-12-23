import { guardLeadRequest, sanitizeProfileBody } from '../../../src/server/security/leadCaptureGuard.mjs';
import { storeProfileLead } from '../../../src/server/network/storeProfileLead.mjs';

function json(data, init = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    ...init,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(init.headers || {}) }
  });
}

// What the founder is told, by outcome: the browser keys off status + `received`, never the wording.
export async function onRequestPost({ request, env }) {
  // Session + Turnstile + rate limits + body cap come first (src/server/security/leadCaptureGuard.mjs):
  // this endpoint writes into the partners' network sheet, so it is never open to an anonymous caller.
  const guard = await guardLeadRequest({ request, env, endpoint: 'profile_capture' });
  if (!guard.ok) return guard.response;
  const { status, answer } = await storeProfileLead({ body: sanitizeProfileBody(guard.body), env, claim: guard.claim });
  return json(answer, { status });
}

export async function onRequest() {
  return json({ ok: false, error_code: 'METHOD_NOT_ALLOWED', message: 'Use POST.' }, { status: 405 });
}
