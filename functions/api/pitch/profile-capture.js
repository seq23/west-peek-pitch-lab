import { addFounderToNetworkSheet } from '../../../src/server/network/siteFormIntakeClient.mjs';
import { submitPitchLabProfileLead } from '../../../src/server/network/networkOsClient.mjs';
import { guardLeadRequest, sanitizeProfileBody, settleSubmission } from '../../../src/server/security/leadCaptureGuard.mjs';

function json(data, init = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    ...init,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(init.headers || {}) }
  });
}

// What the founder is told, by outcome. The browser keys off status + `received`, never the wording.
const RECEIVED = 'We received your details.';

export async function onRequestPost({ request, env }) {
  // Session + Turnstile + rate limits + body cap come first (src/server/security/leadCaptureGuard.mjs):
  // this endpoint writes into the partners' network sheet, so it is never open to an anonymous caller.
  const guard = await guardLeadRequest({ request, env, endpoint: 'profile_capture' });
  if (!guard.ok) return guard.response;
  const body = sanitizeProfileBody(guard.body);
  // One submission id (made by the browser) reaches the sheet as its submission id, so a retry of the
  // same submission is the same sheet submission, and the guard answers a finished one from its record.
  let result; let sheet;
  try {
    // The founder goes to the master network sheet AND, as before, to the review
    // queue. Owner's rule, 22 Sep 2026: Pitch Lab is a lead generation engine, so
    // these people belong in the network. The queue handoff is unchanged.
    [result, sheet] = await Promise.all([
      submitPitchLabProfileLead(body, env),
      addFounderToNetworkSheet(
        { founder: { ...body.founder, company_name: body.founder.companyName }, form: 'pitch_lab_profile', submissionId: body.submissionId ? `pitchlab_${body.submissionId}` : '', context: 'Captured at the Pitch Lab profile gate.' },
        env
      )
    ]);
  } catch (error) {
    console.error('pitch lab profile capture threw', JSON.stringify({ error: String(error).slice(0, 200) }));
    await settleSubmission(guard.claim, { stored: false });
    return json({ ok: false, received: false, error_code: 'NETWORK_OS_UNAVAILABLE', message: 'We could not save your details yet. They are kept in this browser and will be sent again.' }, { status: 503 });
  }

  // 400: the caller's own input is wrong, retrying the same data cannot help. Say which fields.
  if (!result.ok && result.error_code === 'VALIDATION_FAILED') {
    await settleSubmission(guard.claim, { stored: false });
    return json({ ...result, received: false, sheet }, { status: 400 });
  }
  if (result.ok) {
    const answer = { ...result, received: true, sheet };
    await settleSubmission(guard.claim, { stored: true, status: 200, body: answer });
    return json(answer);
  }
  // Network OS did not take it. If the network sheet did, the founder IS on the list: 202 = received,
  // review-queue handoff pending (logged). If neither took it, nothing was received: 503, never 202.
  if (sheet === 'ok') {
    console.error('pitch lab profile review-queue handoff failed; sheet row written', JSON.stringify({ error_code: result.error_code }));
    const answer = { ...result, received: true, message: `${RECEIVED} West Peek will review it; you can carry on.`, sheet };
    await settleSubmission(guard.claim, { stored: true, status: 202, body: answer });
    return json(answer, { status: 202 });
  }
  await settleSubmission(guard.claim, { stored: false });
  return json({ ...result, received: false, message: 'We could not save your details yet. They are kept in this browser and will be sent again.', sheet }, { status: 503 });
}

export async function onRequest() {
  return json({ ok: false, error_code: 'METHOD_NOT_ALLOWED', message: 'Use POST.' }, { status: 405 });
}
