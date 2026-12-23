// The stuck-lead alarm email (rule stuck-alarm: the developer's two inboxes, a subject starting
// "🔴 STUCK — NEEDS YOU:", a red banner). Same shape as West Peek OS's stuckAlarm.ts, rebuilt here
// because this repo cannot import it. The email holds ONLY the submission id, the try count, the
// hours waited and the last error code: never the founder's name, email, company or website.
//
// Two ways out, tried in this order for each address (the pattern of the join site's lead alarm):
//   1. the west-peek-forms-mailer Worker (service binding FORMS_MAILER + secret FORMS_MAILER_SECRET),
//   2. Resend (EMAIL_API_KEY + EMAIL_FROM), the backup.
// Nothing here ever reports "sent" unless a channel said ok.

/** The developer's two inboxes (owner ruling 14 Dec 2026: her two developer addresses may be in repos). */
export const DEVELOPER_ALARM_TO = Object.freeze(['seq.taylor@gmail.com', 'sequoia@westpeek.ventures']);
export const STUCK_SUBJECT_PREFIX = '🔴 STUCK — NEEDS YOU:';
const MAILER_URL = 'https://forms-mailer.internal';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clean = (v) => String(v ?? '').trim();

export function stuckAlarmEmail({ submissionId, attempts, waitedHours, lastErrorCode }) {
  const id = clean(submissionId).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  const tries = attempts === 1 ? '1 try' : `${Number(attempts) || 0} tries`;
  const waited = Number.isFinite(waitedHours) ? `${waitedHours} hour${waitedHours === 1 ? '' : 's'}` : 'an unknown time';
  const code = clean(lastErrorCode).replace(/[^A-Z0-9_]/g, '').slice(0, 40) || 'none reported';
  // A go-live or drill report carries an id starting TEST: the subject, banner and first line say so, so nobody mistakes it for a real stuck founder.
  const isTest = id.startsWith('TEST');
  const subject = `${isTest ? 'TEST — ' : ''}${STUCK_SUBJECT_PREFIX} a founder's Pitch Lab profile is not reaching West Peek`;
  const text = [
    ...(isTest ? ['THIS IS A TEST. Nothing is stuck and no founder is waiting.', ''] : []),
    "STUCK. A founder's Pitch Lab profile could not be sent to West Peek from their browser. It is waiting on you, the developer.",
    '',
    `Submission id: ${id}`,
    `Tries: ${tries}. Waited: ${waited}. Last error code: ${code}.`,
    '',
    'The founder still has the profile in their browser and it keeps trying. Their name and email are not in this email on purpose.',
    'Look at the Workers log line "pitch lab lead stuck" for the Pitch Lab Pages project, then the profile-capture route (the error code says which guard refused).'
  ].join('\n');
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:640px">
<div style="background:#c62828;color:#ffffff;padding:18px 20px;border-radius:6px 6px 0 0;font-size:22px;font-weight:800;letter-spacing:.5px">${isTest ? 'TEST — ' : ''}🔴 STUCK — NEEDS YOU</div>
${isTest ? '<div style="background:#fff3cd;color:#5c4400;padding:10px 20px;font-weight:700;border:3px solid #c62828;border-top:0">THIS IS A TEST. Nothing is stuck and no founder is waiting.</div>' : ''}
<div style="border:3px solid #c62828;border-top:0;padding:16px 20px;border-radius:0 0 6px 6px">
<p style="font-size:17px;margin:0 0 12px;color:#b71c1c"><strong>A founder's Pitch Lab profile could not be sent to West Peek.</strong> It is waiting on you, the developer.</p>
<p style="margin:0 0 8px"><strong>Submission id:</strong> ${esc(id)}</p>
<p style="margin:0 0 8px"><strong>Tries:</strong> ${esc(tries)}. <strong>Waited:</strong> ${esc(waited)}. <strong>Last error code:</strong> ${esc(code)}.</p>
<p style="margin:12px 0 0">The founder still has the profile in their browser and it keeps trying. Their name and email are not in this email on purpose. Look for the Workers log line <code>pitch lab lead stuck</code> on the Pitch Lab Pages project, then the profile-capture route.</p>
</div></div>`;
  return { subject, text, html };
}

function mailerReady(env) {
  return Boolean(env?.FORMS_MAILER && typeof env.FORMS_MAILER.fetch === 'function' && clean(env.FORMS_MAILER_SECRET));
}
function resendReady(env) {
  const key = clean(env?.EMAIL_API_KEY);
  return Boolean(key && !/^(DISABLED|REPLACE)/.test(key) && clean(env?.EMAIL_FROM));
}

async function viaMailer(env, to, mail) {
  try {
    const res = await env.FORMS_MAILER.fetch(`${MAILER_URL}/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forms-mailer-secret': clean(env.FORMS_MAILER_SECRET) },
      body: JSON.stringify({ to, subject: mail.subject, text: mail.text, html: mail.html })
    });
    return res.ok ? 'ok' : `mailer ${res.status}`;
  } catch (err) { return `mailer ${String(err?.message || err).slice(0, 80)}`; }
}
async function viaResend(env, to, mail, fetchImpl) {
  try {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${clean(env.EMAIL_API_KEY)}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: clean(env.EMAIL_FROM), to: [to], subject: mail.subject, text: mail.text, html: mail.html, headers: { 'X-Priority': '1', Importance: 'high' } })
    });
    return res.ok ? 'ok' : `resend ${res.status}`;
  } catch (err) { return `resend ${String(err?.message || err).slice(0, 80)}`; }
}

/**
 * Sends the alarm to every developer address. Returns { sent, configured, results }:
 * sent is true only when at least one address got it through a channel that answered ok.
 * configured is false when neither channel has its secrets (the caller says so, loudly).
 */
export async function sendStuckAlarm(env, fields, fetchImpl = globalThis.fetch) {
  const mail = stuckAlarmEmail(fields);
  const channels = [];
  if (mailerReady(env)) channels.push((to) => viaMailer(env, to, mail));
  if (resendReady(env)) channels.push((to) => viaResend(env, to, mail, fetchImpl));
  if (!channels.length) return { sent: false, configured: false, results: [] };
  const results = [];
  for (const to of DEVELOPER_ALARM_TO) {
    let outcome = 'not tried';
    for (const channel of channels) { outcome = await channel(to); if (outcome === 'ok') break; }
    results.push({ ok: outcome === 'ok', detail: outcome === 'ok' ? 'ok' : outcome });
  }
  return { sent: results.some((r) => r.ok), configured: true, results };
}
