// The hostile-walk fixes of 23 Dec 2026, in a real browser on the BUILT site (CI job "walk fixes (browser)").
// Phone widths 320 and 390, light and dark. The network is stubbed: /api/session, Turnstile,
// /api/pitch/story-card and /api/pitch/share are answered here, nothing is written anywhere.
// Docs: https://playwright.dev/docs/api/class-page (route, addInitScript, emulateMedia),
// https://developer.mozilla.org/en-US/docs/Web/HTML/Element/details (open attribute),
// https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API (localStorage is per origin).
import { test, expect } from '@playwright/test';
import { PITCH_QUESTIONS } from '../../src/runtime/pitchQuestions.mjs';
import { SAVED_CARD_CRITIQUE_FIELDS } from '../../src/runtime/savedStoryCard.mjs';

const K = {
  profile: 'west-peek-pitch-lab.founder-profile.v1',
  answers: 'west-peek-pitch-lab.phase3.answers.v1',
  card: 'west-peek-pitch-lab.phase4.ai-story-card.v1',
  share: 'west-peek-pitch-lab.phase7.share-status.v1',
  deck: 'west-peek-pitch-lab.deck-context.v1'
};
const PROFILE = { name: 'TEST Founder', email: 'test-founder@example.com', companyName: 'TEST Co' };
const ANSWERS = Object.fromEntries(PITCH_QUESTIONS.map((q) => [q.id, 'We help small clinics get paid faster by checking every claim before it is sent, and our first three pilots cut denials by a third. '.repeat(3)]));
const CRITIQUE = Object.fromEntries(SAVED_CARD_CRITIQUE_FIELDS.map((f) => [f, `Critique ${f}.`]));
const AI_CARD = (pitch) => ({ status: 'ai_story_card_ready', aiEnhanced: true, storyStrengthSignals: [], critique: CRITIQUE, storyCard: { oneLinePitch: pitch, companySummary: 'Summary.', customer: 'Clinics.', problem: 'Denials.', solution: 'Checks.', proofTraction: 'Three pilots.', founderEdge: 'Ex-biller.', whyNow: 'Rules changed.', biggestStoryGap: 'Proof.', suggestedNextSteps: 'Ask.', suggestedPeopleOrRelationships: 'A clinic owner.' }, finalScooterSummary: { script: 'You have a clear story.', scriptId: '' } });
const TURNSTILE_STUB = `window.turnstile = { render(host, opts) { if (opts && opts.callback) setTimeout(() => opts.callback('test-turnstile-token'), 0); return 'w1'; }, reset() {}, remove() {}, getResponse() { return 'test-turnstile-token'; } };`;

const VIEWPORTS = [{ width: 320, height: 640 }, { width: 390, height: 844 }];
const SCHEMES = ['light', 'dark'];

async function open(page, { seed = {}, route = '/story-card', stubs = {} } = {}) {
  const pageErrors = [];
  const requests = [];
  page.on('pageerror', (e) => pageErrors.push(String(e?.message || e)));
  page.on('request', (r) => requests.push(`${r.method()} ${new URL(r.url()).pathname}`));
  await page.route('**/api/session', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'session_ready', sessionToken: 'test-session-token', expiresAt: new Date(Date.now() + 3600_000).toISOString(), turnstileSiteKey: 'test-site-key' }) }));
  await page.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: TURNSTILE_STUB }));
  for (const [path, handler] of Object.entries(stubs)) await page.route(`**${path}`, handler);
  await page.route('**/api/**', (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p === '/api/session' || stubs[p]) return r.fallback();
    return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, unexpected: p }) });
  });
  await page.addInitScript((values) => { for (const [k, v] of Object.entries(values)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); }, seed);
  await page.goto(route);
  return { pageErrors, requests };
}
const noSideways = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
const json = (body, status = 200) => (r) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

for (const viewport of VIEWPORTS) {
  for (const scheme of SCHEMES) {
    test.describe(`${viewport.width}px ${scheme}`, () => {
      test.use({ viewport, colorScheme: scheme });

      test('/story-card: Generate first, local card collapsed, Continue after the critique; the saved card comes back', async ({ page }) => {
        const { pageErrors } = await open(page, { seed: { [K.profile]: PROFILE, [K.answers]: ANSWERS, [K.card]: AI_CARD('A saved one-liner about clinics.') } });
        const root = page.locator('[data-ai-story-card-root]');
        await expect(root).toContainText('A saved one-liner about clinics.');
        await expect(root).toContainText('Critique whatIsClear.');
        const generate = page.locator('[data-generate-ai-card]');
        await expect(generate).toHaveText('Regenerate my Founder Story Card');
        const details = page.locator('[data-local-card-details]');
        await expect(details).not.toHaveAttribute('open', /.*/);
        const cont = page.getByRole('link', { name: 'Continue to sharing' });
        await expect(cont).toBeVisible();
        const y = async (loc) => (await loc.boundingBox()).y;
        expect(await y(generate)).toBeLessThan(await y(root));
        expect(await y(root)).toBeLessThan(await y(cont));
        expect(await y(cont)).toBeLessThan(await y(details));
        // The saved card shows no "preparing Scooter's talking summary" placeholder: no such job is running.
        await expect(page.locator('[data-avatar-lane]')).toHaveCount(0);
        await details.locator('summary').click();
        await expect(details).toHaveAttribute('open', /.*/);
        await noSideways(page);
        expect(pageErrors).toEqual([]);
      });

      test('/story-card: a corrupt or old-shape saved card is "no saved card"', async ({ page }) => {
        for (const bad of ['{not json', JSON.stringify({ storyCard: { oneLinePitch: 'old shape, no critique' } }), JSON.stringify({ critique: CRITIQUE })]) {
          const ctx = await page.context().newPage();
          const { pageErrors } = await open(ctx, { seed: { [K.profile]: PROFILE, [K.answers]: ANSWERS, [K.card]: bad } });
          await expect(ctx.locator('[data-generate-ai-card]')).toHaveText('Generate my Founder Story Card');
          await expect(ctx.locator('[data-ai-story-card-root]')).not.toContainText('old shape');
          await expect(ctx.locator('[data-continue-to-sharing]')).toBeHidden();
          expect(pageErrors).toEqual([]);
          await ctx.close();
        }
      });

      test('/story-card: Generate is disabled while it runs, a failure can be retried, a success offers Regenerate', async ({ page }) => {
        let calls = 0;
        let release;
        const gate = new Promise((resolve) => { release = resolve; });
        await open(page, {
          seed: { [K.profile]: PROFILE, [K.answers]: ANSWERS },
          stubs: { '/api/pitch/story-card': async (route) => {
            calls += 1;
            if (calls === 1) { await gate; return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ status: 'ai_unavailable', reason: 'Try again shortly.' }) }); }
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(AI_CARD('Fresh one-liner after a retry.')) });
          } }
        });
        const generate = page.locator('[data-generate-ai-card]');
        await expect(page.locator('[data-continue-to-sharing]')).toBeHidden();
        await generate.click();
        await expect(generate).toBeDisabled();
        await generate.click({ force: true }).catch(() => {});
        release();
        await expect(page.locator('[data-ai-story-card-root]')).toContainText('unavailable');
        expect(calls).toBe(1);
        await expect(generate).toBeEnabled();
        await generate.click();
        await expect(page.locator('[data-ai-story-card-root]')).toContainText('Fresh one-liner after a retry.');
        await expect(generate).toHaveText('Regenerate my Founder Story Card');
        await expect(page.getByRole('link', { name: 'Continue to sharing' })).toBeVisible();
        expect(calls).toBe(2);
        await noSideways(page);
      });

      // A founder who has unticked the founder-network box tells the share route, so an earlier yes is withdrawn.
      test('/share: the payload says when the founder unticked the founder-network box', async ({ page }) => {
        for (const [networkOptIn, expected] of [[false, true], [true, false]]) {
          const tab = await page.context().newPage();
          let sent;
          await open(tab, {
            route: '/share',
            seed: { [K.profile]: { ...PROFILE, networkOptIn }, [K.answers]: ANSWERS, [K.card]: AI_CARD('Share me.') },
            stubs: { '/api/pitch/share': (route) => { sent = route.request().postDataJSON(); return json({ ok: true })(route); } }
          });
          await tab.locator('input[name="shareWithWestPeek"]').check();
          await tab.locator('[data-share-submit]').click();
          await expect(tab.locator('[data-share-result]')).toContainText('Your Founder Story Card is with West Peek');
          expect(sent.consent.networkOptOut).toBe(expected);
          await tab.close();
        }
      });

      test('/share: no deck box without a deck, no "upload storage" talk, failure is plain and retryable, success has no codes', async ({ page }) => {
        let calls = 0;
        await open(page, {
          route: '/share',
          seed: { [K.profile]: PROFILE, [K.answers]: ANSWERS, [K.card]: AI_CARD('Share me.'), [K.deck]: { deck_provided: false, deck_context_used: false } },
          stubs: { '/api/pitch/share': (route) => {
            calls += 1;
            if (calls === 1) return json({ ok: false, error_code: 'NETWORK_OS_DISABLED', message: 'Network OS sharing is not enabled.' }, 503)(route);
            return json({ ok: true, review_status: 'pending_network_review', contact_created: false, intake_id: 'i-test-walk' })(route);
          } }
        });
        const body = page.locator('body');
        await expect(page.locator('[data-share-form]')).toBeVisible();
        await expect(page.locator('input[name="includeDeckFile"]')).toHaveCount(0);
        await expect(body).not.toContainText(/upload storage|enabled later|until upload/i);
        await page.locator('input[name="shareWithWestPeek"]').check();
        const submit = page.locator('[data-share-submit]');
        await submit.click();
        const result = page.locator('[data-share-result]');
        await expect(result).toContainText('Nothing was sent');
        await expect(result).not.toContainText(/Network OS|NETWORK_OS|not enabled/);
        await expect(submit).toBeEnabled();
        await submit.click();
        await expect(result).toContainText('Your Founder Story Card is with West Peek');
        await expect(result).not.toContainText(/pending_network_review|intake|Contact created/i);
        await expect(submit).toBeDisabled();
        expect(calls).toBe(2);
        await noSideways(page);
      });

      test('/share: the deck box shows when a deck was added, and says the file is not uploaded', async ({ page }) => {
        await open(page, { route: '/share', seed: { [K.profile]: PROFILE, [K.answers]: ANSWERS, [K.card]: AI_CARD('Share me.'), [K.deck]: { deck_provided: true, deck_context_used: true } } });
        const box = page.locator('input[name="includeDeckFile"]');
        await expect(box).toHaveCount(1);
        await expect(page.locator('[data-share-form]')).toContainText(/does not upload the file/i);
      });

      test('/thank-you: warm, no codes, one next-step link, its own dock line; with no share it says so', async ({ page }) => {
        await open(page, { route: '/thank-you', seed: { [K.share]: { ok: true, reviewStatus: 'pending_network_review', contactCreated: false, intakeId: 'i-test-walk' } } });
        const status = page.locator('[data-thank-you-status]');
        await expect(status).toContainText('Thank you. Your Founder Story Card is with West Peek.');
        await expect(status).toContainText('cannot promise a reply, a meeting, an intro or a personal Scooter review');
        await expect(page.locator('body')).not.toContainText(/pending_network_review|Intake status|Contact created/i);
        await expect(status.locator('a')).toHaveCount(1);
        await expect(page.locator('[data-scooter-companion-script]').first()).toContainText('Thank you for sharing your story');
        await noSideways(page);
      });

      test('/thank-you with nothing shared says so and links back, no success claim', async ({ page }) => {
        await open(page, { route: '/thank-you' });
        const status = page.locator('[data-thank-you-status]');
        await expect(status).toContainText('cannot find a shared card');
        await expect(status).not.toContainText('is with West Peek');
      });
    });
  }
}

test.describe('/practice small fixes', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the email field is "Email", the dock label has its space, and the questions are counted once', async ({ page }) => {
    await open(page, { route: '/practice/' });
    await expect(page.getByRole('textbox', { name: /^Email\b/ })).toBeVisible();
    await expect(page.getByRole('textbox', { name: /^Work email/i })).toHaveCount(0);
    await expect(page.locator('.scooter-stage-kicker').first()).toHaveText(/Coaching room \S/);
    const required = PITCH_QUESTIONS.filter((q) => q.required !== false).length;
    await expect(page.locator('body')).not.toContainText(/\bof 8\b/);
    expect(required).toBe(7);
  });
});
