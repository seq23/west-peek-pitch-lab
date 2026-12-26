// POST /practice/: the founder profile form when the page script is dead or JavaScript is off.
// Until 23 Dec 2026 that submit got a bare 405 and the founder's details were lost.
//
// Only POST is exported, so GET and HEAD keep serving the static page
// (https://developers.cloudflare.com/pages/functions/api-reference/#onrequests).
//
// The founder goes through the same lead path as the scripted form (storeProfileLead). A plain form
// cannot carry the signed session or a Turnstile token, so this door has its own, tighter guard
// (guardPlainFormLead): same-site check, honeypot, validation, per-IP limit and a small daily ceiling.
// Every answer is a plain page that needs no script. Anything not saved gives the form back with what
// the founder typed; a failure on our side also emails the developer (no founder details in the email).
import { guardPlainFormLead, sanitizeProfileBody } from '../../src/server/security/leadCaptureGuard.mjs';
import { storeProfileLead } from '../../src/server/network/storeProfileLead.mjs';
import { revokeNetworkConsent } from '../../src/server/network/networkConsent.mjs';
import { alarmPlainFormLead, isTestFounder } from '../../src/server/security/stuckAlarm.mjs';
import { profileFormHtml } from '../../src/runtime/profileFormMarkup.mjs';

const HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex',
  'referrer-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
};

function page(status, title, inner) {
  return new Response(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} — West Peek Pitch Lab</title>
  <link rel="icon" href="/assets/brand/west-peek-mark.png" type="image/png" />
  <link rel="stylesheet" href="/assets/styles.css" />
</head>
<body data-route="/practice">
  <header class="site-header session-header"><a class="brand" href="/" aria-label="West Peek Pitch Lab home"><img src="/assets/brand/west-peek-logo.jpg" alt="West Peek Ventures" /><span>Pitch Lab</span></a></header>
  <main>${inner}</main>
</body>
</html>`, { status, headers: HEADERS });
}

// "On the network" only when the network sheet really took the row; otherwise only what is true: received, to be reviewed.
const gotIt = (sheet) => page(200, 'We got it', `<section class="boundary-card" data-plain-form-result="received">${sheet === 'ok' ? '<h1>You are on the founder network.</h1><p>West Peek has your name, email and company because you ticked the founder-network box.</p>' : '<h1>We received your details.</h1><p>You asked to join the West Peek founder network and we received your details. West Peek will review them.</p>'}<p>The practice room itself needs JavaScript. To practice your pitch with AI Scooter, turn JavaScript on or try another browser, then open the practice page again.</p><div class="actions"><a class="button primary" href="/practice/">Open the practice page</a></div><p class="profile-privacy">Want your details changed or removed? Go to <a href="/delete-my-info/">Delete / Update My Info</a>.</p></section>`);

// The box was left unticked: nothing was stored or sent. Said plainly, because the founder may think they signed up.
const notAdded = () => page(200, 'Nothing was sent', `<section class="boundary-card" data-plain-form-result="not-added"><h1>Nothing was sent to West Peek.</h1><p>You did not tick the founder-network box, so West Peek has none of your details and you are not on the network.</p><p>The practice room itself needs JavaScript. To practice your pitch with AI Scooter, turn JavaScript on or try another browser, then open the practice page again.</p><div class="actions"><a class="button primary" href="/practice/">Open the practice page</a></div></section>`);

const tryAgain = (status, message, values) => page(status, 'Not sent yet', `<section class="boundary-card" data-plain-form-result="not-saved"><h1>Your details were not sent yet.</h1></section>${profileFormHtml({ values, error: message })}`);

export async function onRequestPost({ request, env }) {
  const guard = await guardPlainFormLead({ request, env });
  if (!guard.ok && guard.notAdded) {
    if (!(await revokeNetworkConsent(env, guard.values.email))) {
      return tryAgain(503, 'We could not save your details just now. Please press the button again in a few minutes.', guard.values);
    }
    return notAdded();
  }
  let failure = guard.ok ? null : guard;
  if (guard.ok) {
    const body = sanitizeProfileBody(guard.body);
    const { status, answer } = await storeProfileLead({ body, env, claim: guard.claim, context: 'Captured at the Pitch Lab profile gate (plain form, no page script).' });
    if (answer.ok === true && answer.network_added === false) return notAdded();
    if (answer.received) return gotIt(answer.sheet);
    failure = status === 400
      ? { status, message: 'Name, a valid email, and company or project are required.' }
      : { status: 503, message: 'We could not save your details just now. Please press the button again in a few minutes.', alarmId: body.submissionId, code: answer.error_code };
  }
  if (failure.received) return gotIt(failure.sheet);
  if (failure.alarmId) {
    // A TEST founder's failed send is labelled TEST like every other alarm (22 Dec 2026). The daily ceiling is about all callers, so it never is.
    await alarmPlainFormLead(env, { submissionId: failure.alarmId, lastErrorCode: failure.code, isTest: failure.code !== 'DAILY_CEILING' && isTestFounder(guard.values) });
  }
  return tryAgain(failure.status, failure.message, guard.values);
}
