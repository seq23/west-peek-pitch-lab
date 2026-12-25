// A real end-to-end founder journey with the scroll check on every page it reaches (walk standard,
// 23 Dec 2026). Arrive at home, scroll, Start practice, fill the profile form with a marked TEST entry,
// answer the questions, reach the story card, share, thank-you, then contact, delete-my-info and the
// legal pages. At phone 390, tablet 820 and desktop 1440 (plus the first screen at 320), in Chromium and
// WebKit (projects walk-chromium, walk-webkit). Every write is stubbed here: nothing reaches a server.
// Output: filmstrip PNGs per page per scroll step and a Playwright video per viewport, in SCROLL_WALK_OUT.
// Docs: https://playwright.dev/docs/api/class-browser#browser-new-context (viewport, hasTouch, isMobile,
// recordVideo), https://web.dev/articles/cls
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { installShiftObserver, scrollCheck } from '../helpers/scrollCheck.mjs';
import { PHASE_2_ROUTES } from '../../src/runtime/phase2Routes.mjs';

const VIEWPORTS = [
  { name: 'phone390', width: 390, height: 844, touch: true, full: true },
  { name: 'tablet820', width: 820, height: 1180, touch: true, full: true },
  { name: 'desktop1440', width: 1440, height: 900, touch: false, full: true },
  { name: 'phone320', width: 320, height: 640, touch: true, full: false }
];
// WALK_ERROR: zero tolerance. Third-party noise is allowed only by name in journeys.json (allow[].match + reason).
const ALLOW = (JSON.parse(fs.readFileSync(new URL('../../journeys.json', import.meta.url), 'utf8')).allow || []);
const allowed = (text) => ALLOW.some((a) => a.reason && a.match && text.includes(a.match));
const outRoot = process.env.SCROLL_WALK_OUT || path.join('test-results', 'scroll-walk');
const FOUNDER = { name: 'TEST Founder', email: 'test-founder@example.com', company: 'TEST Co (do not contact)' };
const ANSWER = 'TEST answer: a guided pitch-practice room that helps founders say their story clearly in two minutes.';
const LEGAL = ['/privacy/', '/terms/', '/ai-disclosure/', '/founder-network-notice/', '/data-consent/'];
const TURNSTILE_STUB = 'window.turnstile={render(h,o){if(o&&o.callback)setTimeout(()=>o.callback("test-turnstile-token"),0);return "w1"},reset(){},getResponse(){return "test-turnstile-token"}};';

async function stubNetwork(page, outside) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    // blob: and data: URLs are the page's own in-memory bytes (WebKit routes them, Chromium does not); never a third party.
    if (url.protocol === 'blob:' || url.protocol === 'data:') return route.continue();
    if (/challenges\.cloudflare\.com$/.test(url.hostname)) return route.fulfill({ status: 200, contentType: 'text/javascript', body: TURNSTILE_STUB });
    if (!/^(127\.0\.0\.1|localhost)$/.test(url.hostname) && url.hostname !== new URL(process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173').hostname) { outside.push(request.url()); return route.abort(); }
    if (url.pathname === '/api/session') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'session_ready', sessionToken: 'test-session-token', turnstileSiteKey: '1x00000000000000000000AA', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }) });
    if (url.pathname === '/api/pitch/profile-capture') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, intake_id: 'i-test', profile_id: 'p-test', review_status: 'lead_captured', database_write_status: 'stubbed' }) });
    // The call window (PR #32) asks for its loop files and today's moment on every page. This walk judges scrolling, not video, so they answer 200 and quiet.
    if (url.pathname.startsWith('/api/avatar/loop/')) return route.fulfill({ status: 200, contentType: url.pathname.endsWith('.jpg') ? 'image/jpeg' : url.pathname.endsWith('.mp4') ? 'video/mp4' : 'video/webm', body: '' });
    if (url.pathname.startsWith('/api/call/moment/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"route":"none"}' });
    if (request.method() !== 'GET' && request.method() !== 'HEAD') return route.fulfill({ status: 202, contentType: 'application/json', body: '{"ok":true,"stubbed":true}' });
    return route.continue();
  });
}

for (const viewport of VIEWPORTS) {
  test(`journey ${viewport.name}`, async ({ browser, browserName, baseURL, request }) => {
    test.setTimeout(300_000);
    const dir = path.join(outRoot, `${viewport.name}-${browserName}`);
    fs.mkdirSync(dir, { recursive: true });
    const context = await browser.newContext({
      baseURL,
      viewport: { width: viewport.width, height: viewport.height },
      hasTouch: viewport.touch,
      isMobile: viewport.touch && browserName === 'chromium' ? true : undefined,
      deviceScaleFactor: 1,
      recordVideo: { dir: path.join(dir, 'video'), size: { width: Math.min(viewport.width, 800), height: Math.round(Math.min(viewport.width, 800) * viewport.height / viewport.width) } }
    });
    const page = await context.newPage();
    const outside = []; const pageErrors = []; const results = [];
    const walkErrors = []; const hrefs = new Set(); let stepName = 'start';
    const walked = new Set();
    const pathOf = (url) => new URL(url, baseURL).pathname.replace(/(.)\/$/, '$1');
    const host = new URL(baseURL).hostname;
    page.on('pageerror', (e) => pageErrors.push(`${stepName}: ${String(e?.message || e)}`));
    page.on('console', (m) => { if (m.type() === 'error' && !allowed(m.text())) walkErrors.push(`WALK_ERROR ${stepName} console: ${m.text().slice(0, 200)}`); });
    page.on('requestfailed', (r) => { const t = `${r.url()} ${r.failure()?.errorText || ''}`; if (!allowed(t)) walkErrors.push(`WALK_ERROR ${stepName} requestfailed: ${t.slice(0, 200)}`); });
    page.on('response', (r) => { const u = new URL(r.url()); if (u.hostname === host && r.status() >= 400 && !allowed(r.url())) walkErrors.push(`WALK_ERROR ${stepName} ${r.status()} ${u.pathname}`); });
    await installShiftObserver(page);
    await stubNetwork(page, outside);

    const check = async (name) => {
      stepName = name;
      walked.add(pathOf(page.url()));
      await page.evaluate(() => document.fonts?.ready);
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      results.push(await scrollCheck(page, { name, outDir: path.join(dir, 'filmstrip') }));
      const info = await page.evaluate(() => ({
        broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.getAttribute('src')),
        links: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => h && h.startsWith('/') && !h.startsWith('//'))
      }));
      for (const src of info.broken) walkErrors.push(`WALK_ERROR ${name} broken image ${src}`);
      info.links.forEach((h) => hrefs.add(h.split('#')[0] || '/'));
    };

    // 1. arrive at home and scroll
    await page.goto('/', { waitUntil: 'networkidle' });
    await check('01-home');
    if (!viewport.full) { // 320 px: first screen only, the primary button must be on it or one scroll away
      await expect(page.locator('[data-primary-start]')).toBeVisible();
    } else {
      // 2. Start practice
      await page.locator('[data-primary-start]').click();
      await page.waitForURL(/\/practice\/?$/);
      await expect(page.locator('[data-profile-form]')).toBeVisible();
      await check('02-practice-profile');
      // 3. the profile form, a marked TEST entry
      await page.getByRole('textbox', { name: /^Name\b/i }).fill(FOUNDER.name);
      await page.getByRole('textbox', { name: /^Email\b/i }).fill(FOUNDER.email);
      await page.getByLabel(/Company or project/i).fill(FOUNDER.company);
      // deliberate update (23 Dec 2026 legal PR): the founder-network box is unticked by default, so this journey ticks it to reach the saved state
      await page.getByRole('checkbox', { name: /Add me to the West Peek founder network/i }).check();
      await page.getByRole('button', { name: /Continue to your first question/i }).click();
      await expect(page.locator('[data-profile-sync-status]')).toContainText(/You are on the West Peek founder network|We received your details/i);
      // 4. the deck choice, then the questions
      const noDeck = page.locator('[data-no-deck]');
      if (await noDeck.isVisible().catch(() => false)) await noDeck.click();
      await expect(page.locator('#answer')).toBeVisible();
      await check('03-practice-question-1');
      for (let i = 0; i < 12; i += 1) {
        const answer = page.locator('#answer');
        if (!(await answer.isVisible().catch(() => false))) break;
        await answer.fill(ANSWER);
        await page.locator('[data-next-question]').click();
        await page.waitForTimeout(150);
      }
      // 5. the story card, share and thank-you
      await page.goto('/story-card/', { waitUntil: 'domcontentloaded' });
      // The panels under the card wait for the card to render (so nothing moves). They must never leave a
      // visitor looking at a blank space: visible within 1 second of load (toBeVisible is false for visibility:hidden).
      stepName = '04-story-card';
      for (const panel of ['.story-review-layout .ai-review-panel', '.story-review-layout .practice-out-loud-panel']) {
        await expect(page.locator(panel).first(), `STORY_PANEL_HIDDEN ${panel} not visible within 1s of load`).toBeVisible({ timeout: 1000 });
      }
      await page.waitForLoadState('networkidle');
      await check('04-story-card');
      await page.goto('/share/', { waitUntil: 'networkidle' });
      await check('05-share');
      await page.goto('/thank-you/', { waitUntil: 'networkidle' });
      await check('06-thank-you');
      // 6. contact, delete-my-info and the legal pages, reached from the footer like a person would
      await page.goto('/', { waitUntil: 'networkidle' });
      for (const [label, href] of [['07-contact', '/contact/'], ['08-delete-my-info', '/delete-my-info/'], ...LEGAL.map((h, i) => [`${9 + i}-${h.replaceAll('/', '')}`, h])]) {
        const link = page.locator(`.site-footer a[href="${href.replace(/\/$/, '')}"], .site-footer a[href="${href}"]`).first();
        if (await link.count()) { await link.scrollIntoViewIfNeeded(); await link.click(); await page.waitForLoadState('networkidle'); } else { await page.goto(href, { waitUntil: 'networkidle' }); }
        await check(label);
        await page.goto('/', { waitUntil: 'networkidle' });
      }
      // 7. every other page the site has: the list is the site's own, so a new page cannot be missed
      for (const route of PHASE_2_ROUTES.filter((r) => !walked.has(pathOf(r)))) {
        await page.goto(route, { waitUntil: 'networkidle' });
        await check(`page-${route.replaceAll('/', '') || 'home'}`);
      }
    }

    const video = page.video();
    await context.close();
    if (video) await video.saveAs(path.join(dir, `${viewport.name}-${browserName}.webm`)).catch(() => {});
    fs.writeFileSync(path.join(dir, 'scroll-report.json'), JSON.stringify({ viewport: viewport.name, browserName, results, outside, pageErrors }, null, 1));
    const fails = results.flatMap((r) => r.fails);
    const dead = [];
    for (const href of hrefs) { const res = await request.get(href).catch(() => null); if (!res || res.status() >= 400) dead.push(`WALK_ERROR dead link ${href} ${res?.status() ?? 'no answer'}`); }
    const lines = results.map((r) => `${r.name}: cls ${r.cls}, ${r.steps} steps${r.warns.length ? ', WARN ' + r.warns.join('; ') : ''}${r.flags.length ? ', FLAG ' + r.flags.join('; ') : ''}`);
    console.log(`\nSCROLL WALK ${viewport.name} ${browserName}\n${lines.join('\n')}`);
    expect(outside, 'no request left the preview host').toEqual([]);
    expect(pageErrors, 'no uncaught page errors').toEqual([]);
    expect(walkErrors, 'WALK_ERROR findings').toEqual([]);
    expect(dead, 'dead internal links').toEqual([]);
    expect(fails, 'SCROLL_JUMP findings').toEqual([]);
  });
}
