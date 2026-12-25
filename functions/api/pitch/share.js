import { addFounderToNetworkSheet } from '../../../src/server/network/siteFormIntakeClient.mjs';
import { submitPitchLabShare } from '../../../src/server/network/networkOsClient.mjs';
import { hasNetworkConsent, revokeNetworkConsent } from '../../../src/server/network/networkConsent.mjs';
import { guardLeadRequest, sanitizeShareBody } from '../../../src/server/security/leadCaptureGuard.mjs';

function json(data, init = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    ...init,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(init.headers || {}) }
  });
}

export async function onRequestPost({ request, env }) {
  // Session + Turnstile + rate limits + body cap first: this endpoint writes into the partners' sheet.
  const guard = await guardLeadRequest({ request, env, endpoint: 'share' });
  if (!guard.ok) return guard.response;
  const body = sanitizeShareBody(guard.body);
  // The review queue is what the share consent box covers. The network sheet is a different thing: a
  // person goes on it only if they ticked the founder-network box at the profile step (her legal call,
  // 23 Dec 2026). The box is checked on OUR side (a stored record for this email); a read that fails
  // counts as "did not tick", never as "ticked".
  // A profile the founder has since saved with the box unticked (networkOptOut) withdraws an earlier yes.
  if (body.consent.networkOptOut) await revokeNetworkConsent(env, body.founder.email);
  const onNetwork = !body.consent.networkOptOut && await hasNetworkConsent(env, body.founder.email);
  const [result, sheet] = await Promise.all([
    submitPitchLabShare(body, env),
    onNetwork
      ? addFounderToNetworkSheet(
        { founder: { ...body.founder, company_name: body.founder.companyName }, form: 'pitch_lab_share', context: 'Shared a Founder Story Packet through Pitch Lab.', networkOptIn: true },
        env
      )
      : Promise.resolve('not_consented')
  ]);

  if (!result.ok) return json({ ...result, sheet }, { status: result.error_code === 'VALIDATION_FAILED' ? 400 : 503 });
  return json({ ...result, sheet });
}

export async function onRequest() {
  return json({ ok: false, error_code: 'METHOD_NOT_ALLOWED', message: 'Use POST.' }, { status: 405 });
}
