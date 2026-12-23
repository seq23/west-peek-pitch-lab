// Browser side of the lead-capture guard (functions/api/pitch/profile-capture.js and share.js).
// Pitch Lab has no login, so the proof that a real browser is posting is the same pair the paid
// endpoints use: the signed session from GET /api/session plus a Cloudflare Turnstile token.
//
// The Turnstile widget lives in its own host on <body>, never inside a form: the profile form is
// redrawn the moment the founder taps Continue, and a widget inside it would be destroyed before its
// token was read (the lead was then posted with no token and silently refused). postLead waits for a
// token (asking Turnstile for a new one if the first never arrives, expires or errors), and retries
// once with a fresh session and a fresh token. If it still cannot send, it says so (ok:false) so the
// caller can keep the lead and try again; it never reports success it did not get.
// Docs: https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/

let session = null;
let widgetId = null;
let widgetReady = null;
let currentToken = '';

// Mutable so the contract test can run in milliseconds.
export const leadTiming = { pollMs: 250, rerequestMs: 20000, waitMs: 60000 };

async function loadSession(force = false) {
  if (session && !force) return session;
  try {
    const response = await fetch('/api/session', { headers: { accept: 'application/json' } });
    const body = await response.json();
    session = response.ok && body.sessionToken ? body : null;
  } catch { session = null; }
  return session;
}

function host() {
  let node = document.querySelector('[data-lead-turnstile-host]');
  if (!node) {
    node = document.createElement('div');
    node.setAttribute('data-lead-turnstile-host', '');
    node.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:2147483000;max-width:100vw;';
    document.body.appendChild(node);
  }
  return node;
}

function renderWidget(siteKey) {
  return window.turnstile.render(host(), {
    sitekey: siteKey,
    appearance: 'interaction-only',
    theme: 'auto',
    action: 'lead_capture',
    callback: (token) => { currentToken = token || ''; },
    'expired-callback': () => { currentToken = ''; resetWidget(); },
    'error-callback': () => { currentToken = ''; },
    'timeout-callback': () => { currentToken = ''; resetWidget(); }
  });
}

function resetWidget() {
  currentToken = '';
  try { if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId); } catch { /* widget gone */ }
}

function ensureWidget(siteKey) {
  if (!siteKey) return Promise.resolve(false);
  if (widgetReady) return widgetReady;
  widgetReady = new Promise((resolve) => {
    const done = () => { try { widgetId = renderWidget(siteKey); resolve(true); } catch { widgetReady = null; resolve(false); } };
    if (window.turnstile) { done(); return; }
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true; script.defer = true;
    script.onload = done;
    script.onerror = () => { widgetReady = null; resolve(false); };
    document.head.appendChild(script);
  });
  return widgetReady;
}

// Mount the (normally invisible) widget as soon as the page shows a form, so the token is usually
// ready before the founder taps the button. The argument is accepted for the old call sites and unused.
export async function prepareLeadSession() {
  const current = await loadSession();
  if (current?.turnstileSiteKey) await ensureWidget(current.turnstileSiteKey);
  return current;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Wait for a valid token. Nothing yet after rerequestMs: ask Turnstile for a new one (reset) and keep
// waiting, up to waitMs (a visible challenge can need a tap). Returns '' only when the time is up.
async function waitForToken() {
  if (!session?.turnstileSiteKey) return '';
  if (!(await ensureWidget(session.turnstileSiteKey))) return '';
  const started = Date.now();
  let lastAsk = started;
  while (Date.now() - started < leadTiming.waitMs) {
    let token = currentToken;
    try { if (!token && window.turnstile && widgetId !== null) token = window.turnstile.getResponse(widgetId) || ''; } catch { token = ''; }
    if (token) return token;
    if (Date.now() - lastAsk >= leadTiming.rerequestMs) { resetWidget(); lastAsk = Date.now(); }
    await sleep(leadTiming.pollMs);
  }
  return '';
}

function notSent(errorCode, message) {
  return new Response(JSON.stringify({ ok: false, error_code: errorCode, message }), { status: 503, headers: { 'content-type': 'application/json' } });
}

async function refusedForSession(response) {
  if (response.status === 401) return true;
  if (response.status !== 403) return false;
  const body = await response.clone().json().catch(() => ({}));
  return body?.error_code === 'CHALLENGE_FAILED';
}

// POST JSON with the session header and a Turnstile token. Two tries at most: a missing token, an
// expired session (401) or a refused/used token (403 CHALLENGE_FAILED) is retried once with a fresh
// session and a fresh token. A Turnstile token is single use, so the widget is reset after every try.
// A network error is a thrown error to the caller, as before.
export async function postLead(path, payload) {
  let last = notSent('CHALLENGE_NOT_READY', 'We could not confirm this browser yet. Your answers are saved here and will be sent again.');
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const current = await loadSession(attempt > 0);
    const token = current ? await waitForToken() : '';
    if (!current || !token) { resetWidget(); continue; }
    const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pitch-lab-session': current.sessionToken }, body: JSON.stringify({ ...payload, turnstileToken: token }) });
    resetWidget();
    last = response;
    if (!(await refusedForSession(response))) return response;
  }
  return last;
}

// POST JSON with only the signed session (no challenge): used for the one-time "this lead is stuck"
// report, which writes nothing. Returns the Response, or null when no session could be had.
export async function postWithSession(path, payload) {
  const current = await loadSession(false) || await loadSession(true);
  if (!current) return null;
  return fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pitch-lab-session': current.sessionToken }, body: JSON.stringify(payload) });
}
