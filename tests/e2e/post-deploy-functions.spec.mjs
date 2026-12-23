import { test, expect } from '@playwright/test';

const baseURL = process.env.PITCH_LAB_DEPLOY_URL;
test.skip(!baseURL, 'PITCH_LAB_DEPLOY_URL is required.');

const SECRET_OR_INTERNAL_RE = /OPENAI_API_KEY|GEMINI_API_KEY|NETWORK_OS_SHARED_SECRET|ELEVENLABS_API_KEY|DID_API_KEY|HEYGEN_API_KEY|MAKEUGC_API_KEY|wrangler|stack trace|src\/server|process\.env/i;
const FAKE_SUCCESS_RE = /avatarReady\s*[:=]\s*true|voiceReady\s*[:=]\s*true|guaranteed funding|guaranteed meeting|guaranteed intro|guaranteed investment review/i;

async function requestJson(request, path, options = {}) {
  const response = await request.fetch(new URL(path, baseURL).toString(), options);
  const text = await response.text();
  let body = {};
  try { body = JSON.parse(text); } catch {}
  return { response, body, text };
}

function expectSafeBody(text) {
  expect(text).not.toMatch(SECRET_OR_INTERNAL_RE);
  expect(text).not.toMatch(FAKE_SUCCESS_RE);
}

const completeAnswers = {
  build: 'West Peek Pitch Lab helps founders turn rough company context into a clear story people can repeat.',
  audience: 'Early-stage founders preparing for customer, investor, operator, or partner conversations.',
  problem: 'Founders often know what they mean, but the story is too vague for useful relationship routing.',
  traction: 'The product has a working prototype, early user discovery, and clear next design-partner targets.',
  founderEdge: 'The founders understand capital conversations, relationship routing, and pitch clarity gaps from direct experience.',
  whyNow: 'AI makes iteration faster, while trusted networks still need a concise human-readable story.',
  ask: 'The founder wants warm introductions to design partners, operators, and founder-friendly investors.'
};

const completeStoryCard = {
  oneLinePitch: 'ExampleCo helps founders turn raw context into a pitch story people can repeat.',
  companySummary: 'ExampleCo is a guided pitch-practice room for early-stage founders.',
  whoItHelps: 'Founders preparing for partner, customer, operator, or investor conversations.',
  problem: 'Their story is often too hard to repeat.',
  proofTraction: 'Prototype built, early users identified, and discovery underway.',
  founderEdge: 'The team understands founder storytelling and relationship routing.',
  whyNow: 'AI speeds iteration while human networks still require clarity.',
  biggestStoryGap: 'The proof point should be more specific.',
  strongestStoryEdge: 'The founder edge is credible.',
  nextSteps: 'Add one concrete proof point and rehearse the 60-second version.',
  suggestedNextRelationships: 'Design partners and founder-friendly operators.'
};

test.describe('Post-deploy functions honesty gauntlet', () => {
  test('status endpoints do not leak secrets or fake readiness', async ({ request }) => {
    for (const path of ['/api/avatar/status', '/api/voice/status']) {
      const { response, text } = await requestJson(request, path);
      expect([200, 404, 503]).toContain(response.status());
      expectSafeBody(text);
    }
  });

  test('malformed transaction endpoints reject or fail honestly', async ({ request }) => {
    // Lead capture writes into the partners' sheet: refused without a signed session (leadCaptureGuard.mjs).
    for (const path of ['/api/pitch/share', '/api/pitch/profile-capture']) {
      const { response, text } = await requestJson(request, path, { method: 'POST', data: { bad: true } });
      expect(response.status()).toBe(401);
      expectSafeBody(text);
    }
    // Paid endpoints refuse any caller without a server-signed session token (paidEndpointGuard.mjs).
    for (const path of ['/api/pitch/story-card', '/api/pitch/analyze', '/api/avatar/render', '/api/voice/render']) {
      const { response, text } = await requestJson(request, path, { method: 'POST', data: { bad: true } });
      expect(response.status()).toBe(401);
      expectSafeBody(text);
    }
  });

  test('story-card endpoint needs a session token and a passed challenge before any paid LLM call', async ({ request }) => {
    const anon = await requestJson(request, '/api/pitch/story-card', { method: 'POST', data: { answers: completeAnswers } });
    expect(anon.response.status()).toBe(401);
    expect(anon.body.aiEnhanced).not.toBe(true);
    const session = await requestJson(request, '/api/session');
    expect(session.response.status()).toBe(200);
    expect(String(session.body.sessionToken || '')).toMatch(/^s1\./);
    const noChallenge = await requestJson(request, '/api/pitch/story-card', { method: 'POST', headers: { 'x-pitch-lab-session': session.body.sessionToken }, data: { answers: completeAnswers } });
    expect(session.body.turnstileSiteKey ? [403] : [200, 400, 429, 502, 503]).toContain(noChallenge.response.status());
    expectSafeBody(noChallenge.text);
  });

  test('share endpoint is closed to a caller with no session or no passed challenge, and writes nothing', async ({ request }) => {
    const payload = {
      founder: { name: 'TEST Relay Probe', email: 'relay-probe@example.com', companyName: 'TEST Relay Probe Co', website: 'https://example.com' },
      storyCard: completeStoryCard,
      consent: { shareWithWestPeek: true, includeDeckFile: false, includePracticeVideo: false, consentVersion: 'pitch-lab-share-v1', consentedAt: new Date().toISOString(), disclaimersAcknowledged: { ai_disclosure: true, no_investment_advice: true, no_guaranteed_follow_up: true, network_review_only: true } },
      deckContext: {}, profileCapture: {}, aiPersona: 'AI Scooter'
    };
    const anon = await requestJson(request, '/api/pitch/share', { method: 'POST', data: payload });
    expect(anon.response.status()).toBe(401);
    expectSafeBody(anon.text);
    const session = await requestJson(request, '/api/session');
    expect(session.response.status()).toBe(200);
    // A real session but no Turnstile token: refused 403 (never a write). Turnstile cannot be solved by a script.
    const noChallenge = await requestJson(request, '/api/pitch/share', { method: 'POST', headers: { 'x-pitch-lab-session': session.body.sessionToken }, data: payload });
    expect(noChallenge.response.status()).toBe(403);
    expect(noChallenge.body.ok).not.toBe(true);
    expectSafeBody(noChallenge.text);
  });

  test('avatar and voice render endpoints never render caller text', async ({ request }) => {
    const text = 'Here is the concise AI Scooter final coaching summary for this founder story.';
    const session = await requestJson(request, '/api/session');
    for (const path of ['/api/avatar/render', '/api/voice/render']) {
      const anon = await requestJson(request, path, { method: 'POST', data: { moment: 'final_summary', text } });
      expect(anon.response.status()).toBe(401);
      const withSession = await requestJson(request, path, { method: 'POST', headers: { 'x-pitch-lab-session': session.body.sessionToken || '' }, data: { moment: 'final_summary', text } });
      expect(withSession.response.status()).toBe(403);
      expectSafeBody(withSession.text);
    }
  });
});
