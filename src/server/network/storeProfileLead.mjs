// The one lead path for a founder profile, used by the page script's route
// (functions/api/pitch/profile-capture.js) and the no-script form route (functions/practice/index.js).
// Takes an allow-listed body (sanitizeProfileBody) and returns { status, answer }; it also settles the
// submission claim, so a repeat of a stored submission is answered from its record.
import { addFounderToNetworkSheet } from './siteFormIntakeClient.mjs';
import { submitPitchLabProfileLead } from './networkOsClient.mjs';
import { settleSubmission } from '../security/leadCaptureGuard.mjs';
import { consentIsExplicit, recordNetworkConsent, revokeNetworkConsent } from './networkConsent.mjs';

const NOT_SAVED = 'We could not save your details yet. They are kept in this browser and will be sent again.';

export const NOT_ADDED_ANSWER = { ok: true, received: false, network_added: false, message: 'You are not on the West Peek founder network and nothing was sent to West Peek. You can still practise.' };

export async function storeProfileLead({ body, env, claim, context = 'Captured at the Pitch Lab profile gate.' }) {
  // Her legal call, 23 Dec 2026: nobody is added to the founder network, and nothing about them goes
  // to West Peek, unless they ticked the box. The flag comes from the request, so a caller can lie:
  // a missing, forged or old-wording flag changes nothing and sends nothing.
  if (!consentIsExplicit(body?.consent)) {
    // They are told "You are not on the network", so an earlier yes must not add them later.
    await revokeNetworkConsent(env, body?.founder?.email);
    await settleSubmission(claim, { stored: false });
    return { status: 200, answer: { ...NOT_ADDED_ANSWER } };
  }
  // A ticked box with no usable email (the sanitiser blanks a malformed one) is the caller's own mistake:
  // 400 "fix your email", not a retryable 503, and nothing is recorded or sent.
  if (!body?.founder?.email) {
    await settleSubmission(claim, { stored: false });
    return { status: 400, answer: { ok: false, error_code: 'VALIDATION_FAILED', errors: { founder: { email: 'A valid email is needed to add you to the network.' } }, received: false, network_added: false, sheet: 'invalid' } };
  }
  // The yes is written down (and read back) BEFORE anything is sent. If it cannot be stored, nobody
  // is added: refused with a retryable 503, never "added anyway".
  const recorded = await recordNetworkConsent(env, body.founder?.email);
  if (!recorded) {
    console.error('pitch lab network consent not recorded; nobody added');
    await settleSubmission(claim, { stored: false });
    return { status: 503, answer: { ok: false, received: false, network_added: false, error_code: 'CONSENT_NOT_RECORDED', message: NOT_SAVED } };
  }
  // One submission id reaches the sheet as its submission id, so a retry of the same submission is the
  // same sheet submission, and the guard answers a finished one from its record.
  let result; let sheet;
  try {
    // The founder who ticked goes to the master network sheet AND, as before, to the review
    // queue. Owner's rule, 22 Sep 2026: Pitch Lab is a lead generation engine; qualified 23 Dec 2026:
    // only people who opted in. The queue handoff is unchanged.
    [result, sheet] = await Promise.all([
      submitPitchLabProfileLead(body, env),
      addFounderToNetworkSheet(
        { founder: { ...body.founder, company_name: body.founder.companyName }, form: 'pitch_lab_profile', submissionId: body.submissionId ? `pitchlab_${body.submissionId}` : '', context, networkOptIn: true },
        env
      )
    ]);
  } catch (error) {
    console.error('pitch lab profile capture threw', JSON.stringify({ error: String(error).slice(0, 200) }));
    await settleSubmission(claim, { stored: false });
    return { status: 503, answer: { ok: false, received: false, error_code: 'NETWORK_OS_UNAVAILABLE', message: NOT_SAVED } };
  }

  // 400: the caller's own input is wrong, retrying the same data cannot help. Say which fields.
  if (!result.ok && result.error_code === 'VALIDATION_FAILED') {
    await settleSubmission(claim, { stored: false });
    return { status: 400, answer: { ...result, received: false, sheet } };
  }
  if (result.ok) {
    const answer = { ...result, received: true, sheet };
    await settleSubmission(claim, { stored: true, status: 200, body: answer });
    return { status: 200, answer };
  }
  // Network OS did not take it. If the network sheet did, the founder IS on the list: 202 = received,
  // review-queue handoff pending (logged). If neither took it, nothing was received: 503, never 202.
  if (sheet === 'ok') {
    console.error('pitch lab profile review-queue handoff failed; sheet row written', JSON.stringify({ error_code: result.error_code }));
    const answer = { ...result, received: true, message: 'We received your details. West Peek will review it; you can carry on.', sheet };
    await settleSubmission(claim, { stored: true, status: 202, body: answer });
    return { status: 202, answer };
  }
  await settleSubmission(claim, { stored: false });
  return { status: 503, answer: { ...result, received: false, message: NOT_SAVED, sheet } };
}
