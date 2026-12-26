// Two faults a founder hit on 26 Dec 2026, in a real browser on the BUILT site:
//   1. "Review my Founder Story Card" left the card folded away, and Back or refresh restarted at question 1.
//   2. With autoplay refused, the clip had a button but no caption, and the note never caught up after the press.
// (The server half of 2, the paid-video length limit hiding free clips, is in tests/domain/talking-scooter-contracts.mjs.)
// The network is stubbed: nothing is written anywhere and no paid call is made.
// Docs: https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play (NotAllowedError, rejected at once),
// https://developer.mozilla.org/en-US/docs/Web/HTML/Element/video ,
// https://developer.mozilla.org/en-US/docs/Web/API/History/replaceState (state survives Back and reload).
import { test, expect } from '@playwright/test';
import { PITCH_QUESTIONS, questionCounterLabel } from '../../src/runtime/pitchQuestions.mjs';

const K = {
  profile: 'west-peek-pitch-lab.founder-profile.v1',
  answers: 'west-peek-pitch-lab.phase3.answers.v1',
  deck: 'west-peek-pitch-lab.deck-context.v1'
};
const PROFILE = { name: 'TEST Founder', email: 'test-founder@example.com', companyName: 'TEST Co' };
const own = (id) => `TEST ${id}: we help small clinics get paid faster by checking every claim before it is sent, and our first three pilots cut denials by a third.`;
// Every required question answered; the optional ones are left empty, as a founder who skips them leaves them.
const ANSWERS = Object.fromEntries(PITCH_QUESTIONS.filter((q) => q.required !== false).map((q) => [q.id, own(q.id)]));
const SEED = { [K.profile]: PROFILE, [K.deck]: { deck_provided: false, deck_context_used: false }, [K.answers]: ANSWERS };
const LAST = PITCH_QUESTIONS.at(-1);

const json = (body, status = 200) => (r) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const TURNSTILE_STUB = `window.turnstile = { render(host, opts) { if (opts && opts.callback) setTimeout(() => opts.callback('test-turnstile-token'), 0); return 'w1'; }, reset() {}, remove() {}, getResponse() { return 'test-turnstile-token'; } };`;

// Half a second of quiet sound, which Chromium and WebKit both play in a <video>.
function wav() {
  const rate = 8000; const samples = rate / 2; const out = Buffer.alloc(44 + samples * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + samples * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(samples * 2, 40);
  return out;
}

async function open(page, route, { clips = [], missing = [], renderStatus = 200 } = {}) {
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e?.message || e)));
  await page.route('**/api/**', (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p === '/api/session') return json({ status: 'session_ready', sessionToken: 'test-session-token', expiresAt: new Date(Date.now() + 3600e3).toISOString(), turnstileSiteKey: 'test' })(r);
    if (p === '/api/pitch/story-card') return json({ status: 'ok', storyCard: { oneLinePitch: 'TEST pitch.' }, critique: {}, storyStrengthSignals: [], finalScooterSummary: { script: 'TEST. Add one proof point.', scriptId: 'TEST-script' } })(r);
    if (p === '/api/avatar/render') {
      return renderStatus === 200
        ? json({ status: 'avatar_clip_ready', route: 'recorded', clips, clipUrl: clips[0]?.url })(r)
        : json({ status: 'avatar_unavailable' }, renderStatus)(r);
    }
    if (p.startsWith('/api/avatar/clip/')) return missing.includes(p.split('/').pop()) ? r.fulfill({ status: 404, body: 'no clip' }) : r.fulfill({ status: 200, contentType: 'audio/wav', body: wav() });
    return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not stubbed' });
  });
  await page.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: TURNSTILE_STUB }));
  // Seeded once, so a reload keeps what the page itself stored.
  await page.addInitScript((values) => { for (const [k, v] of Object.entries(values)) if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(v)); }, SEED);
  await page.goto(route);
  return { pageErrors };
}
const noSideways = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

async function expectReviewCard(page) {
  await expect(page).toHaveURL(/\/story-card\/?#your-card$/);
  const card = page.locator('[data-story-card-root]');
  await expect(page.locator('[data-local-card-details]')).toHaveAttribute('open', /.*/);
  // Her own words, on screen.
  await expect(card).toContainText('TEST what_building: we help small clinics', { useInnerText: true });
  const heading = page.locator('#local-card-title');
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
}

async function expectLastQuestion(page) {
  await expect(page.locator('#practice-step-title')).toHaveText(LAST.label);
  await expect(page.locator('[data-practice-root] textarea')).toHaveValue(ANSWERS[LAST.id] || '');
  await expect(page.locator('[data-practice-root]')).toContainText(questionCounterLabel(PITCH_QUESTIONS.length - 1));
}

for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
  test.describe(`review at ${viewport.width}px`, () => {
    test.use({ viewport });
    test('after the last answer, Review shows the card; Back and refresh keep the place', async ({ page }) => {
      const { pageErrors } = await open(page, '/practice');
      for (let i = 0; i < PITCH_QUESTIONS.length; i += 1) {
        await expect(page.locator('#practice-step-title')).toHaveText(PITCH_QUESTIONS[i].label);
        await page.locator('[data-practice-form] [type="submit"]').click();
      }
      // By keyboard: the link is reached and pressed with Enter.
      const review = page.getByRole('link', { name: 'Review my Founder Story Card' });
      await review.focus();
      await page.keyboard.press('Enter');
      await expectReviewCard(page);
      await noSideways(page);
      await page.reload();
      await expectReviewCard(page);
      await page.goBack();
      await expectLastQuestion(page);
      await page.reload();
      await expectLastQuestion(page);
      await noSideways(page);
      expect(pageErrors).toEqual([]);
    });
  });
}

const CLIPS = [
  { id: 'TEST-first', url: '/api/avatar/clip/TEST-first', line: 'TEST first line.' },
  { id: 'TEST-second', url: '/api/avatar/clip/TEST-second', line: 'TEST second line.' }
];
const BLOCKED_NOTE = 'Press Hear Scooter';
const PLAYED_NOTE = 'This is an AI video of Scooter';
const NONE_NOTE = 'video clips are not available right now';

// The browser refuses to start a clip until the founder has pressed Hear Scooter (autoplay policy).
async function blockAutoplay(page) {
  await page.addInitScript(() => {
    const real = HTMLMediaElement.prototype.play;
    let pressed = false;
    document.addEventListener('click', (e) => { if (e.target.closest?.('[data-call-hear]')) pressed = true; }, true);
    HTMLMediaElement.prototype.play = function play() {
      if (this.matches('[data-call-moment-video]') && !pressed) return Promise.reject(new DOMException('TEST autoplay refused', 'NotAllowedError'));
      return real.call(this);
    };
  });
}

async function generate(page) {
  await page.locator('[data-generate-ai-card]').click();
  await expect(page.locator('[data-ai-story-card-root]')).toContainText('TEST pitch.');
}
const status = (page) => page.locator('[data-avatar-status]');
const lines = (page) => page.locator('[data-clip-captions] li');

test.describe('the clip lane', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('autoplay refused: a play button with its caption, then the note says what played, each line once', async ({ page }) => {
    await blockAutoplay(page);
    const { pageErrors } = await open(page, '/story-card', { clips: CLIPS });
    await generate(page);
    await expect(status(page)).toContainText(BLOCKED_NOTE);
    await expect(lines(page)).toHaveText(['TEST first line.']);
    await page.locator('[data-call-hear]').click();
    await expect(status(page)).toContainText(PLAYED_NOTE);
    await expect(lines(page)).toHaveText(['TEST first line.', 'TEST second line.']);
    expect(pageErrors).toEqual([]);
  });

  test('autoplay refused and the waiting clip is a 404: its line is taken back and the next one plays', async ({ page }) => {
    await blockAutoplay(page);
    await open(page, '/story-card', { clips: CLIPS, missing: ['TEST-first'] });
    await generate(page);
    await expect(lines(page)).toHaveText(['TEST first line.']);
    await page.locator('[data-call-hear]').click();
    await expect(status(page)).toContainText(PLAYED_NOTE);
    await expect(lines(page)).toHaveText(['TEST second line.']);
  });

  test('autoplay refused and every clip is a 404: the press ends on the true "not available" line', async ({ page }) => {
    await blockAutoplay(page);
    await open(page, '/story-card', { clips: CLIPS, missing: ['TEST-first', 'TEST-second'] });
    await generate(page);
    await page.locator('[data-call-hear]').click();
    await expect(status(page)).toContainText(NONE_NOTE);
    await expect(lines(page)).toHaveCount(0);
    await expect(page.locator('[data-ai-story-card-root]')).toContainText('TEST pitch.');
  });

  test('every clip is a 404: the text stays and the line is true', async ({ page }) => {
    await open(page, '/story-card', { clips: CLIPS, missing: ['TEST-first', 'TEST-second'] });
    await generate(page);
    await expect(status(page)).toContainText(NONE_NOTE);
    await expect(lines(page)).toHaveCount(0);
    await expect(page.locator('[data-ai-story-card-root]')).toContainText('TEST pitch.');
  });
});
