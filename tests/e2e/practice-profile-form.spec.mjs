// The founder-profile form on /practice/, loaded from the BUILT site in a real browser (CI job
// "practice profile form"). Why it exists: on 22 Dec 2026 (20:28 to 22:25 CT) a missing
// `prepareLeadSession` import made the page script throw while it drew the form, the submit handler was
// never attached, and the browser fell back to a native GET that put the founder's name and email in
// the URL. Every contract test passed because none of them loaded the page in a browser.
//
// This spec fails on: any uncaught page error (a missing import is a ReferenceError or a failed module
// load), any console error, a form submit that is not a POST to /api/pitch/profile-capture, and ANY
// request or navigation whose URL carries the founder's name or email. The network is stubbed:
// /api/session, Turnstile and /api/pitch/profile-capture are answered here, nothing is written anywhere.
// Docs: https://playwright.dev/docs/api/class-page (pageerror, console, route, waitForRequest).
import { test, expect } from '@playwright/test';
import { createPlainFormHarness } from '../helpers/plainFormHarness.mjs';
import { onRequestPost } from '../../functions/practice/index.js';

const FOUNDER = { name: 'TEST Founder', email: 'test-founder@example.com', company: 'TEST Co' };
const TURNSTILE_STUB = `window.turnstile = { render(host, opts) { setTimeout(() => opts.callback('test-turnstile-token'), 0); return 'w1'; }, reset() { setTimeout(() => {}, 0); }, getResponse() { return 'test-turnstile-token'; } };`;

test('the profile form POSTs to the capture route with no page errors and nothing personal in any URL', async ({ page }) => {
  const pageErrors = [];
  const consoleErrors = [];
  const allRequests = [];
  const navigations = [];
  const captured = [];
  page.on('pageerror', (error) => pageErrors.push(String(error?.message || error)));
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('request', (request) => allRequests.push({ method: request.method(), url: request.url() }));
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) navigations.push(frame.url()); });

  await page.route('**/api/session', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'session_ready', sessionToken: 'test-session-token', expiresAt: new Date(Date.now() + 3600_000).toISOString(), turnstileSiteKey: 'test-site-key' }) }));
  await page.route('https://challenges.cloudflare.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: TURNSTILE_STUB }));
  await page.route('**/api/pitch/profile-capture', (route) => {
    const request = route.request();
    captured.push({ method: request.method(), url: request.url(), session: request.headers()['x-pitch-lab-session'], body: request.postData() });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, intake_id: 'i-test', profile_id: 'p-test', review_status: 'lead_captured', database_write_status: 'stored' }) });
  });
  // Any other API call is a surprise: fail loudly instead of reaching a real or static-preview 503.
  await page.route('**/api/**', (route) => {
    const url = route.request().url();
    if (/\/api\/(session|pitch\/profile-capture)$/.test(new URL(url).pathname)) return route.fallback();
    return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, unexpected: url }) });
  });
  // The call window loads its LISTEN loop and poster on every session page (not an API call that matters here).
  // An empty 200 keeps the browser from logging a failed resource; the page then shows the photo, as designed.
  await page.route('**/api/avatar/loop/**', (route) => route.fulfill({ status: 200, contentType: route.request().url().endsWith('.jpg') ? 'image/jpeg' : 'video/webm', body: '' }));

  await page.goto('/practice/');
  await expect(page.locator('[data-profile-form]')).toBeVisible();
  await page.getByRole('textbox', { name: /^Name\b/i }).fill(FOUNDER.name);
  await page.getByRole('textbox', { name: /^Email\b/i }).fill(FOUNDER.email);
  await page.getByLabel(/Company or project/i).fill(FOUNDER.company);

  const posted = page.waitForRequest((request) => new URL(request.url()).pathname === '/api/pitch/profile-capture', { timeout: 15_000 });
  await page.getByRole('button', { name: /Continue to your first question/i }).click();
  const request = await posted;

  expect(request.method(), 'the form submit must be a POST, never a GET navigation').toBe('POST');
  expect(captured).toHaveLength(1);
  expect(captured[0].session, 'the signed session header is sent').toBe('test-session-token');
  const body = JSON.parse(captured[0].body);
  expect(body.founder).toMatchObject({ name: FOUNDER.name, email: FOUNDER.email, companyName: FOUNDER.company });
  expect(body.turnstileToken).toBe('test-turnstile-token');
  expect(String(body.submissionId || '')).toMatch(/^[A-Za-z0-9_-]{16,}$/);

  // The page moved on to the saved status, so the app really ran after the submit.
  await expect(page.locator('[data-profile-sync-status]')).toContainText(/Profile saved with West Peek|We received your details/i);

  const leaked = (text) => /test-founder|TEST(\+|%20|\s)Founder|TEST(\+|%20|\s)Co\b/i.test(decodeURIComponent(text.replace(/\+/g, '%20')));
  expect(allRequests.filter((r) => leaked(r.url)), 'no request URL carries the founder name, email or company').toEqual([]);
  expect(navigations.filter((u) => leaked(u) || new URL(u).search), 'the page never navigated to a URL with a query string').toEqual([]);
  expect(new URL(page.url()).search).toBe('');
  expect(allRequests.filter((r) => r.method === 'GET' && /api\/pitch\/profile-capture/.test(r.url))).toEqual([]);
  expect(pageErrors, 'no uncaught page errors (a missing import shows here)').toEqual([]);
  expect(consoleErrors, 'no console errors (a failed module import shows here)').toEqual([]);
});

// The 22 Dec 2026 outage again, on purpose: the page script's submit handler is gone (a clone of the form
// has no listeners, exactly what a script that threw before attaching it leaves behind). The browser's own
// submit must then be a POST with the founder's details in the body and none in any URL.
test('with the page script dead, the native form submit is a POST and never puts the founder in a URL', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => requests.push({ method: request.method(), url: request.url(), body: request.postData() || '' }));
  await page.route('**/api/session', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'session_ready', sessionToken: 'test-session-token', expiresAt: Date.now() + 600000 }) }));
  await page.route('https://challenges.cloudflare.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: TURNSTILE_STUB }));

  await page.goto('/practice/');
  await expect(page.locator('[data-profile-form]')).toBeVisible();
  await page.evaluate(() => { const form = document.querySelector('[data-profile-form]'); form.replaceWith(form.cloneNode(true)); });
  await page.getByRole('textbox', { name: /^Name\b/i }).fill(FOUNDER.name);
  await page.getByRole('textbox', { name: /^Email\b/i }).fill(FOUNDER.email);
  await page.getByLabel(/Company or project/i).fill(FOUNDER.company);
  // Whatever the server answers to the stray POST, only the request itself is under test.
  await page.route((url) => url.pathname === '/practice/' || url.pathname === '/practice', (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 200, contentType: 'text/html', body: '<p>posted</p>' }) : route.fallback()));
  const posted = page.waitForRequest((request) => request.method() !== 'GET' || /[?&](name|email)=/i.test(request.url()), { timeout: 15_000 });
  await page.getByRole('button', { name: /Continue to your first question/i }).click();
  const request = await posted;

  expect(request.method(), 'the dead-script submit must be a POST').toBe('POST');
  expect(new URL(request.url()).search, 'no query string on the form action').toBe('');
  const leaked = (text) => /test-founder|TEST(\+|%20|\s)Founder|TEST(\+|%20|\s)Co\b/i.test(decodeURIComponent(text.replace(/\+/g, '%20')));
  expect(requests.filter((r) => leaked(r.url)), 'no request URL carries the founder name, email or company').toEqual([]);
});

// No script at all. The static preview has no Functions, so the browser's own POST is handed to the real
// handler (functions/practice/index.js) with Network OS stubbed, and its real page goes back to the browser.
async function servePlainForm(page, harness) {
  await page.route((url) => url.pathname === '/practice/', async (route) => {
    const sent = route.request();
    if (sent.method() !== 'POST') return route.fallback();
    const headers = await sent.allHeaders();
    const request = new Request(sent.url(), { method: 'POST', headers: { ...Object.fromEntries(Object.entries(headers).filter(([k]) => !k.startsWith(':'))), 'cf-connecting-ip': '198.51.100.7' }, body: sent.postData() });
    const response = await onRequestPost({ request, env: harness.env });
    return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
  });
}
// A real tap (touch) on the mobile project, a real click on desktop. Both wait for the control to be visible,
// enabled, still and NOT covered by anything else, so a panel sitting over a field or the button fails here
// within 10 s instead of passing. (Enter in the last box used to be pressed instead and hid exactly that.)
const press = (locator) => (test.info().project.name.startsWith('mobile') ? locator.tap({ timeout: 10_000 }) : locator.click({ timeout: 10_000 }));
const sendButton = (page) => page.getByRole('button', { name: /Continue to your first question/i });
const send = (page) => press(sendButton(page));
async function fillAndSend(page) {
  const name = page.getByRole('textbox', { name: /^Name\b/i });
  await press(name);
  await name.fill(FOUNDER.name);
  await page.getByRole('textbox', { name: /^Email\b/i }).fill(FOUNDER.email);
  await page.getByLabel(/Company or project/i).fill(FOUNDER.company);
  await send(page);
}

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('the profile form is on the page, reaches West Peek and says "We got it"', async ({ page }) => {
    const harness = createPlainFormHarness();
    await servePlainForm(page, harness);
    await page.goto('/practice/');
    await fillAndSend(page);
    await expect(page.getByRole('heading', { name: 'We got it.' })).toBeVisible();
    expect(harness.queue).toHaveLength(1);
    expect(harness.queue[0].founder).toMatchObject({ name: FOUNDER.name, email: FOUNDER.email, company_name: FOUNDER.company });
    expect(harness.sheet).toHaveLength(1);
    expect(new URL(page.url()).search).toBe('');
  });

  test('when West Peek cannot be reached the founder is told so, keeps the typed details and can resend', async ({ page }) => {
    const harness = createPlainFormHarness();
    harness.state.down = true;
    await servePlainForm(page, harness);
    await page.goto('/practice/');
    await fillAndSend(page);
    await expect(page.getByRole('heading', { name: 'Your details were not sent yet.' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: /^Email\b/i })).toHaveValue(FOUNDER.email);
    harness.state.down = false;
    await send(page);
    await expect(page.getByRole('heading', { name: 'We got it.' })).toBeVisible();
    expect(harness.queue).toHaveLength(1);
  });
});

test('when the page script file never loads, the form still reaches West Peek', async ({ page }) => {
  const harness = createPlainFormHarness();
  await servePlainForm(page, harness);
  await page.route('**/assets/practice-flow.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: "throw new Error('dead script');" }));
  await page.goto('/practice/');
  await fillAndSend(page);
  await expect(page.getByRole('heading', { name: 'We got it.' })).toBeVisible();
  expect(harness.queue).toHaveLength(1);
});

// The AI Scooter panel is 400+ px tall and was sticky over the form until the page script shrank it. With the
// script off or dead it never shrinks, so on a small phone it sat on top of Name and the send button.
for (const viewport of [{ width: 375, height: 560 }, { width: 390, height: 844 }]) {
  for (const scriptMode of ['JavaScript off', 'page script dead']) {
    test.describe(`small phone ${viewport.width} x ${viewport.height}, ${scriptMode}`, () => {
      test.use({ viewport, hasTouch: true, javaScriptEnabled: scriptMode !== 'JavaScript off' });
      test('Name and the send button can be tapped, and the form reaches West Peek', async ({ page }) => {
        test.skip(!test.info().project.name.startsWith('mobile'), 'phone check, mobile project only');
        const harness = createPlainFormHarness();
        await servePlainForm(page, harness);
        if (scriptMode !== 'JavaScript off') await page.route('**/assets/*.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: "throw new Error('dead script');" }));
        // The call window's listen loop autoplays on this page; an empty 200 keeps a decoding video from starving the tap's stability check.
        await page.route('**/api/avatar/loop/**', (route) => route.fulfill({ status: 200, contentType: route.request().url().endsWith('.jpg') ? 'image/jpeg' : 'video/webm', body: '' }));
        // Smooth scrolling (the site's default) can leave a scripted scroll-into-view of the send button half way, so the
        // tap check never sees it stand still; reduced motion is the site's own switch for instant scrolling.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto('/practice/');
        await page.getByRole('textbox', { name: /^Name\b/i }).tap({ timeout: 10_000 });
        await page.getByRole('textbox', { name: /^Name\b/i }).fill(FOUNDER.name);
        await page.getByRole('textbox', { name: /^Email\b/i }).fill(FOUNDER.email);
        await page.getByLabel(/Company or project/i).fill(FOUNDER.company);
        try { await sendButton(page).tap({ timeout: 6_000 }); } catch (e) { // DEBUG-TEMP
          const dbg = []; for (let i = 0; i < 8; i += 1) { dbg.push(await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /Continue to your first/i.test(x.textContent)); const r = b.getBoundingClientRect(); const all = [...document.querySelectorAll('main *')].filter((el) => el.getBoundingClientRect().height > 0).slice(0, 400); const vv = window.visualViewport; const before = Math.round(scrollY); b.scrollIntoView({ block: 'center', behavior: 'instant' }); const after = Math.round(scrollY); return ['iw' + innerWidth, 'ih' + innerHeight, 'sc' + (vv && vv.scale), 'sw' + document.documentElement.scrollWidth, 'vh' + (vv && Math.round(vv.height)), 'sy' + before + '>' + after, 'top' + Math.round(b.getBoundingClientRect().top)].join(','); return [Math.round(r.top * 10) / 10, Math.round(r.left * 10) / 10, Math.round(scrollY), document.documentElement.scrollHeight, Math.round(document.activeElement ? document.activeElement.getBoundingClientRect().top : -1), document.activeElement && document.activeElement.tagName, all.length].join(','); })); await page.waitForTimeout(250); }
          throw new Error('DEBUGINFO ' + dbg.join(' | ')); }
        await expect(page.getByRole('heading', { name: 'We got it.' })).toBeVisible();
        expect(harness.queue).toHaveLength(1);
      });
    });
  }
}
