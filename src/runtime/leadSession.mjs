// Browser side of the lead-capture guard (functions/api/pitch/profile-capture.js and share.js).
// Pitch Lab has no login, so the proof that a real browser is posting is the same pair the paid
// endpoints use: the signed session from GET /api/session plus a Cloudflare Turnstile token.
// prepareLeadSession(form) mounts the (normally invisible) Turnstile widget inside the form as
// soon as the page shows it, so the token is ready by the time the founder taps the button.

let session = null;
let widgetId = null;

async function loadSession(force = false) {
  if (session && !force) return session;
  try {
    const response = await fetch('/api/session', { headers: { accept: 'application/json' } });
    const body = await response.json();
    session = response.ok && body.sessionToken ? body : null;
  } catch { session = null; }
  return session;
}

function mount(siteKey, form) {
  if (!form || widgetId !== null || form.querySelector('[data-lead-turnstile-slot]')) return;
  const slot = document.createElement('div');
  slot.setAttribute('data-lead-turnstile-slot', '');
  form.appendChild(slot);
  const render = () => { widgetId = window.turnstile.render(slot, { sitekey: siteKey, appearance: 'interaction-only', action: 'lead_capture' }); };
  if (window.turnstile) { render(); return; }
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async = true; script.defer = true; script.onload = render;
  document.head.appendChild(script);
}

export async function prepareLeadSession(form) {
  const current = await loadSession();
  if (current?.turnstileSiteKey) mount(current.turnstileSiteKey, form);
  return current;
}

async function turnstileToken() {
  if (!session?.turnstileSiteKey) return '';
  for (let i = 0; i < 30; i += 1) {
    const token = window.turnstile && widgetId !== null ? window.turnstile.getResponse(widgetId) : '';
    if (token) return token;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return '';
}

// POST JSON with the session header and a Turnstile token. A 401 (expired session) is retried once
// with a fresh session; a Turnstile token is single use, so it is reset after every attempt.
export async function postLead(path, payload) {
  let response = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const current = await loadSession(attempt > 0);
    const body = { ...payload, turnstileToken: await turnstileToken() };
    response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pitch-lab-session': current?.sessionToken || '' }, body: JSON.stringify(body) });
    try { if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId); } catch { /* widget gone */ }
    if (response.status !== 401) return response;
  }
  return response;
}
