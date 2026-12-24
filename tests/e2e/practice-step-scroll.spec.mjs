// The practice steps on /practice/, in a real browser (CI job "practice profile form", desktop and phone Chromium).
// Why it exists (item 5 of the Pitch Lab hostile walk, 23 Dec 2026): after the founder submitted the profile the
// page stayed where the button was (a first-time founder on an iPhone landed on the trust and footer area), and
// after Continue the sticky Scooter dock could sit on top of the next question's textarea.
// It fails when, after the profile submit or a Continue, the new step's heading is not fully on screen below the
// sticky header and the dock, or when the dock covers the top of the textarea. Rectangles are read from the page
// once it has stopped scrolling. The network is stubbed: nothing is written anywhere.
// Docs: https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollIntoView (block, behavior),
// https://developer.mozilla.org/en-US/docs/Web/CSS/scroll-margin-top, https://playwright.dev/docs/api/class-page#page-emulate-media
import { test, expect } from '@playwright/test';
import { stepCheck, dockLabelCheck, settleScroll, STEP_COVERED } from '../helpers/stepScrollCheck.mjs';

const TURNSTILE_STUB = `window.turnstile = { render(host, opts) { setTimeout(() => opts.callback('test-turnstile-token'), 0); return 'w1'; }, reset() {}, getResponse() { return 'test-turnstile-token'; } };`;
const ANSWER = 'TEST answer: a guided pitch-practice room that helps founders say their story clearly in two minutes.';

async function stubNetwork(page) {
  await page.route('**/api/session', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'session_ready', sessionToken: 'test-session-token', expiresAt: new Date(Date.now() + 3600_000).toISOString(), turnstileSiteKey: 'test-site-key' }) }));
  await page.route('https://challenges.cloudflare.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: TURNSTILE_STUB }));
  await page.route('**/api/pitch/profile-capture', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, intake_id: 'i-test', profile_id: 'p-test', review_status: 'lead_captured', database_write_status: 'stored' }) }));
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (/^\/api\/(session|pitch\/profile-capture)$/.test(path)) return route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, stubbed: path }) });
  });
}

async function submitProfile(page) {
  await page.goto('/practice/');
  await expect(page.locator('[data-profile-form]')).toBeVisible();
  await page.getByRole('textbox', { name: /^Name\b/i }).fill('TEST Founder');
  await page.getByRole('textbox', { name: /^Email\b/i }).fill('test-founder@example.com');
  await page.getByLabel(/Company or project/i).fill('TEST Co');
  // Main's legal change (#35, 23 Dec 2026) leaves the founder-network box unticked; tick it to reach the saved state, as scroll-journey does.
  await page.getByRole('checkbox', { name: /Add me to the West Peek founder network/i }).check();
  // Playwright's own scroll to the button is animated by the page's smooth scrolling and was still running when the
  // click landed (CI 23 Dec 2026: the heading ended 166px above the fold once). Park the button in view first so the
  // only scroll after the click is the page's own.
  await page.evaluate(() => document.querySelector('[data-profile-form] button[type="submit"]')?.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await settleScroll(page);
  await page.getByRole('button', { name: /Continue to your first question/i }).click();
  await expect(page.locator('[data-profile-sync-status]')).toContainText(/You are on the West Peek founder network|We received your details/i);
}

async function walk(page, steps) {
  const fails = []; const report = [];
  const at = async (name, heading, textarea) => { const r = await stepCheck(page, { name, heading, textarea }); report.push(r); fails.push(...r.fails); fails.push(...(await dockLabelCheck(page, { name })).fails); };
  await submitProfile(page);
  const noDeck = page.locator('[data-no-deck]');
  if (await noDeck.isVisible().catch(() => false)) {
    await at('after-profile-submit', '#deck-context-title', null);
    await noDeck.click();
  }
  await expect(page.locator('#answer')).toBeVisible();
  await at('question-1', '#practice-step-title', '#answer');
  for (let i = 1; i <= steps; i += 1) {
    await page.locator('#answer').fill(ANSWER);
    await page.locator('[data-next-question]').click();
    await expect(page.locator('#answer')).toBeVisible();
    await at(`after-continue-${i}`, '#practice-step-title', '#answer');
  }
  return { fails, report };
}

test('after the profile submit and after each Continue the new heading is in view and the dock does not cover the textarea', async ({ page }) => {
  await stubNetwork(page);
  const { fails, report } = await walk(page, 3);
  console.log(`STEP SCROLL ${page.viewportSize().width}px\n${report.map((r) => `${r.name}: scrollY ${r.y}, dock ${r.dockHeight}px, edge ${r.edge}px, heading top ${r.headingTop}px, textarea top ${r.textareaTop}`).join('\n')}`);
  expect(report.map((r) => r.name), 'the walk reached the profile submit and a Continue').toEqual(expect.arrayContaining(['question-1', 'after-continue-1', 'after-continue-3']));
  expect(report.some((r) => r.dockHeight > 0), 'the dock was measured (it is live on this page)').toBe(true);
  expect(fails, 'STEP_COVERED findings').toEqual([]);
});

// The profile form itself: a field that gets focus (a Shift+Tab up the form, a tap on a label) is scrolled into
// view by the browser, and it must not land under the dock (the walk frames showed the dock over the form).
async function profileFieldsClear(page) {
  const fails = [];
  await page.goto('/practice/');
  await expect(page.locator('[data-profile-form]')).toBeVisible();
  fails.push(...(await dockLabelCheck(page, { name: 'profile-top' })).fails);
  // A phone starts with the call minimized to his face and the controls (her ruling), so the name is checked on the open call.
  if (page.viewportSize().width <= 720) {
    await page.locator('.scooter-stage-session.is-minimized [data-pip="expand"]').click();
    fails.push(...(await dockLabelCheck(page, { name: 'profile-top-open' })).fails);
    await page.getByRole('button', { name: 'Minimize Scooter' }).click();
    await expect(page.locator('[data-scooter-stage]')).toHaveClass(/is-minimized/);
  }
  for (const field of ['Name', 'Email', 'Company or project']) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    await page.locator('[data-profile-form]').getByLabel(new RegExp(`^${field}\\b`, 'i')).focus();
    await settleScroll(page);
    const t = await page.evaluate(() => { const a = document.activeElement.getBoundingClientRect(); const d = document.querySelector('.scooter-stage-session.is-live'); return { top: Math.round(a.top), dockBottom: d ? Math.round(d.getBoundingClientRect().bottom) : 0, sticky: d ? getComputedStyle(d).position : '' }; });
    if (t.sticky === 'sticky' && t.top < t.dockBottom) fails.push(`${STEP_COVERED} focus-${field}: the field top ${t.top}px is under the dock (bottom ${t.dockBottom}px)`);
  }
  return fails;
}

test('the profile form fields and the dock label are clear of the dock', async ({ page }) => {
  await stubNetwork(page);
  expect(await profileFieldsClear(page), 'STEP_COVERED / LABEL_CLIPPED findings').toEqual([]);
});

test('the dock label is whole at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await stubNetwork(page);
  expect(await profileFieldsClear(page), 'STEP_COVERED / LABEL_CLIPPED findings').toEqual([]);
});

test('with reduced motion the step scroll is instant and still lands on the heading', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stubNetwork(page);
  const { fails } = await walk(page, 1);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'reduced motion turns smooth scrolling off').toBe('auto');
  expect(fails, 'STEP_COVERED findings').toEqual([]);
});

test.describe('the step check catches a covered heading and textarea', () => {
  const COVER = `<div class="scooter-stage-session is-live" style="position:fixed;left:0;right:0;top:0;height:900px;background:#ccc;z-index:99999">dock</div>`;
  test('a dock sitting over the heading and the textarea fails the step check', async ({ page }) => {
    await page.setContent(`<h1 id="h" style="margin-top:80px">Question</h1><textarea id="a" style="display:block;width:300px;height:80px"></textarea>${COVER}`);
    const r = await stepCheck(page, { name: 'covered', heading: '#h', textarea: '#a' });
    expect(r.fails.join('\n')).toMatch(/STEP_COVERED covered: heading top .* is under the sticky header\/dock/);
    expect(r.fails.join('\n')).toMatch(/the dock covers the top of the textarea/);
  });
  test('a dock label that runs past its panel fails the label check', async ({ page }) => {
    await page.setContent('<section class="scooter-stage-session"><div class="scooter-stage-visual" style="width:96px;overflow:hidden;position:relative"><div class="scooter-stage-presence" style="display:flex;width:90px"><span style="white-space:nowrap">AI Scooter and more</span><span class="presence-state">x</span></div></div></section>');
    const r = await dockLabelCheck(page, { name: 'clipped' });
    expect(r.fails.join('\n')).toMatch(/LABEL_CLIPPED clipped: "AI Scooter and more" runs past its panel/);
  });
  test('a dock label that wraps onto a second line fails the label check', async ({ page }) => {
    await page.setContent('<section class="scooter-stage-session"><div class="scooter-stage-visual" style="width:200px;overflow:hidden;position:relative"><div class="scooter-stage-presence" style="display:flex;width:60px"><span style="min-width:0">AI Scooter</span></div></div></section>');
    const r = await dockLabelCheck(page, { name: 'wrapped' });
    expect(r.fails.join('\n')).toMatch(/LABEL_CLIPPED wrapped: "AI Scooter" wraps onto a second line/);
  });
  test('a whole dock label passes the label check', async ({ page }) => {
    await page.setContent('<section class="scooter-stage-session"><div class="scooter-stage-visual" style="width:116px;overflow:hidden;position:relative"><div class="scooter-stage-presence" style="display:flex;width:104px"><span>AI Scooter</span></div></div></section>');
    expect((await dockLabelCheck(page, { name: 'whole' })).fails).toEqual([]);
  });
  test('a heading below the fold fails the step check', async ({ page }) => {
    await page.setContent('<div style="height:4000px"></div><h1 id="h">Question</h1><textarea id="a"></textarea>');
    const r = await stepCheck(page, { name: 'far', heading: '#h', textarea: '#a' });
    expect(r.fails.join('\n')).toMatch(/heading is below the fold/);
  });
  test('a clean page passes the step check', async ({ page }) => {
    await page.setContent('<h1 id="h" style="margin-top:80px">Question</h1><textarea id="a" style="display:block;width:300px;height:80px"></textarea>');
    const r = await stepCheck(page, { name: 'clean', heading: '#h', textarea: '#a' });
    expect(r.fails).toEqual([]);
  });
});
