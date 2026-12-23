// The founder profile form, in one place, drawn three times:
//   1. in the static /practice/ page (build), so a founder whose page script never runs still sees it;
//   2. by practiceFlow.mjs, which redraws it and takes over the submit;
//   3. on the answer page of the no-script route (functions/practice/index.js), typed values kept.
// method="post" keeps the founder's details in the request body, never in a URL (her ruling 22 Dec 2026).
const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');

// A box people never see (screen readers and the Tab key skip it too). Only a form-filling bot fills it.
export const HONEYPOT_FIELD = 'leave_this_empty';

export function profileFormHtml({ values = {}, error = '', scripted = false } = {}) {
  // With the script, its own messages replace the browser's; without it, the browser's checks stay on.
  return `<section class="profile-gate boundary-card" aria-labelledby="profile-gate-title"><p class="eyebrow">Step 1 — About you</p><h2 id="profile-gate-title">Start your pitch-practice session.</h2><p class="profile-intro">Add the basic context Scooter needs to personalize the room. West Peek receives your pitch answers only if you choose to share the finished Founder Story Card.</p><form data-profile-form method="post" action="/practice/"${scripted ? ' novalidate' : ''}><div class="profile-fields"><label>Name<input name="name" required minlength="2" maxlength="160" autocomplete="name" value="${esc(values.name)}" /></label><label>Work email<input name="email" type="email" required maxlength="254" autocomplete="email" value="${esc(values.email)}" /></label><label>Company or project<input name="companyName" required minlength="2" maxlength="180" autocomplete="organization" value="${esc(values.companyName)}" /></label><label>Website <span class="optional-label">Optional</span><input name="website" maxlength="240" autocomplete="url" value="${esc(values.website)}" /></label></div><div class="sr-only" aria-hidden="true"><label>Leave this box empty<input name="${HONEYPOT_FIELD}" tabindex="-1" autocomplete="off" value="" /></label></div><p class="field-error" data-profile-error role="alert"${error ? '' : ' hidden'}>${esc(error)}</p><p class="profile-privacy" data-founder-network-notice>We add your name, email and company to the West Peek founder network so we can invite you to events and make introductions. Leave any time from any email or at Delete / Update My Info.</p><div class="actions"><button class="button primary button-large" type="submit">Continue to your first question</button></div><p class="profile-privacy" data-profile-sync-status>Pitch answers are not shared at this step.</p></form></section>`;
}
