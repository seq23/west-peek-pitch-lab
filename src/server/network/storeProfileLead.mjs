// The one lead path for a founder profile, used by the page script's route
// (functions/api/pitch/profile-capture.js) and the no-script form route (functions/practice/index.js).
// Takes an allow-listed body (sanitizeProfileBody) and returns { status, answer }; it also settles the
// submission claim, so a repeat of a stored submission is answered from its record.
import { addFounderToNetworkSheet } from './siteFormIntakeClient.mjs';
import { submitPitchLabProfileLead } from './networkOsClient.mjs';
import { settleSubmission } from '../security/leadCaptureGuard.mjs';

const NOT_SAVED = 'We could not save your details yet. They are kept in this browser and will be sent again.';

export async function storeProfileLead({ body, env, claim, context = 'Captured at the Pitch Lab profile gate.' }) {
  // One submission id reaches the sheet as its submission id, so a retry of the same submission is the
  // same sheet submission, and the guard answers a finished one from its record.
  let result; let sheet;
  try {
    // The founder goes to the master network sheet AND, as before, to the review
    // queue. Owner's rule, 22 Sep 2026: Pitch Lab is a lead generation engine, so
    // these people belong in the network. The queue handoff is unchanged.
    [result, sheet] = await Promise.all([
      submitPitchLabProfileLead(body, env),
      addFounderToNetworkSheet(
        { founder: { ...body.founder, company_name: body.founder.companyName }, form: 'pitch_lab_profile', submissionId: body.submissionId ? `pitchlab_${body.submissionId}` : '', context },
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
