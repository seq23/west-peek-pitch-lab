#!/usr/bin/env node
// The hostile-walk fixes of 23 Dec 2026 (items 7-10 and the small ones). Each block names what a founder
// hit and fails if it comes back. Pure modules only: the browser behaviour is in tests/e2e/walk-fixes.spec.mjs.
import assert from 'node:assert/strict';
import { renderPage } from '../../src/ui/appShell.mjs';
import { PITCH_QUESTIONS, requiredQuestionTotal, questionCounterLabel, answerReadiness } from '../../src/runtime/pitchQuestions.mjs';
import { parseSavedAiCard, readSavedAiCard, SAVED_CARD_STORAGE_KEY, SAVED_CARD_CRITIQUE_FIELDS, GENERATE_LABEL, REGENERATE_LABEL } from '../../src/runtime/savedStoryCard.mjs';
import { deckCheckboxHtml, shareSuccessHtml, thankYouConfirmedHtml, thankYouMissingHtml, THANK_YOU_DOCK_SCRIPT, shareFailureMessage, SHARE_FAILED_PLAIN, PRACTICE_TAKE_CHECKBOX_COPY, DECK_CHECKBOX_COPY, JOIN_COMMUNITY_URL } from '../../src/runtime/shareCopy.mjs';
import { getScooterMomentForRoute } from '../../src/runtime/scooterJourneyModel.mjs';
import { profileFormHtml } from '../../src/runtime/profileFormMarkup.mjs';
import { CANONICAL_ORIGIN, canonicalUrl } from '../../src/runtime/canonicalUrls.mjs';
import { onRequest } from '../../functions/_middleware.js';

const visible = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<span class="contract-anchor"[\s\S]*?<\/span>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

// 7. /story-card order: Generate, then the AI card slot, then Continue; the local card is a collapsed <details> after them.
const story = renderPage('/story-card');
const at = (needle) => { const i = story.indexOf(needle); assert.ok(i >= 0, `/story-card contains ${needle}`); return i; };
assert.ok(at('data-generate-ai-card') < at('data-ai-story-card-root'), 'Generate comes before the AI card');
assert.ok(at('data-ai-story-card-root') < at('data-continue-to-sharing'), 'Continue to sharing comes after the AI card and its critique');
assert.ok(at('data-continue-to-sharing') < at('data-local-card-details'), 'the local card is below the AI part');
assert.match(story, /<details[^>]*data-local-card-details/, 'the local card is a native <details>');
assert.ok(!/<details[^>]*data-local-card-details[^>]*\bopen\b/.test(story), 'the local card starts collapsed');
assert.match(story, /data-continue-to-sharing hidden/, 'Continue is hidden until a card exists');
assert.equal((story.match(/Continue to sharing/g) || []).length, 1, 'one Continue to sharing link');

// 8. A saved AI card comes back; anything damaged or old-shape is "no saved card".
const critique = Object.fromEntries(SAVED_CARD_CRITIQUE_FIELDS.map((f) => [f, `text ${f}`]));
const good = { status: 'ai_story_card_ready', storyCard: { oneLinePitch: 'A pitch room.' }, critique };
assert.deepEqual(parseSavedAiCard(JSON.stringify(good)), good, 'a valid saved card is restored');
for (const [name, raw] of [
  ['null', null], ['empty string', ''], ['not json', '{oops'], ['a number', '7'], ['an array', '[]'], ['json null', 'null'],
  ['no storyCard', JSON.stringify({ critique })],
  ['empty one-liner', JSON.stringify({ storyCard: { oneLinePitch: '  ' }, critique })],
  ['old shape: no critique', JSON.stringify({ storyCard: { oneLinePitch: 'x' } })],
  ['old shape: critique missing a field', JSON.stringify({ storyCard: { oneLinePitch: 'x' }, critique: { whatIsClear: 'a' } })],
  ['critique field not a string', JSON.stringify({ storyCard: { oneLinePitch: 'x' }, critique: { ...critique, whatIsClear: 5 } })]
]) assert.equal(parseSavedAiCard(raw), null, `${name} counts as no saved card`);
const fakeStorage = (value, throws = false) => ({ getItem: (k) => { if (throws) throw new Error('blocked'); assert.equal(k, SAVED_CARD_STORAGE_KEY); return value; } });
assert.deepEqual(readSavedAiCard(fakeStorage(JSON.stringify(good))), good);
assert.equal(readSavedAiCard(fakeStorage(null)), null);
assert.equal(readSavedAiCard(fakeStorage('x', true)), null, 'storage that throws (private mode) is "no saved card", never a crash');
assert.equal(SAVED_CARD_STORAGE_KEY, 'west-peek-pitch-lab.phase4.ai-story-card.v1', 'the key the generator writes');
assert.notEqual(GENERATE_LABEL, REGENERATE_LABEL);
assert.match(REGENERATE_LABEL, /^Regenerate/);

// 9. /share: no "upload storage" talk, and the deck box shows only when a deck was uploaded.
const shareText = visible(renderPage('/share')) + visible(deckCheckboxHtml({ deck_provided: true })) + shareSuccessHtml() + PRACTICE_TAKE_CHECKBOX_COPY + DECK_CHECKBOX_COPY;
assert.ok(!/upload storage|enabled later|until upload/i.test(shareText), 'no promise about a future upload feature');
assert.equal(deckCheckboxHtml(undefined), '', 'no deck object: no checkbox');
assert.equal(deckCheckboxHtml({}), '', 'no deck flag: no checkbox');
assert.equal(deckCheckboxHtml({ deck_provided: false }), '', 'deck not provided: no checkbox');
assert.equal(deckCheckboxHtml({ deck_provided: 'true' }), '', 'a non-boolean flag is not a deck');
assert.match(deckCheckboxHtml({ deck_provided: true }), /type="checkbox"/, 'a deck was added: the box shows');
assert.ok(!/will be (uploaded|sent)|we will receive your deck/i.test(DECK_CHECKBOX_COPY), 'the deck box never says the file travels');

// 10. No internal codes anywhere a founder reads; the thank-you is warm, promises nothing, and has one next-step link.
const CODES = /pending_network_review|Intake status|Contact created|contactCreated|intake[_ ]?id|reviewStatus|review_status|Network OS/i;
const thanks = thankYouConfirmedHtml();
for (const [name, html] of [['share success', shareSuccessHtml()], ['thank-you confirmed', thanks], ['thank-you missing', thankYouMissingHtml()], ['thank-you page', renderPage('/thank-you')], ['share page', renderPage('/share')]]) {
  assert.ok(!CODES.test(visible(html)), `${name} shows no internal code`);
}
assert.match(thanks, /Thank you/);
assert.match(thanks, /cannot promise a reply, a meeting, an intro or a personal Scooter review/, 'promises nothing');
assert.ok(!/guarantee|will (be )?(contact|introduce|hear)|within \d+ (hours|days)|we will reply/i.test(visible(thanks)), 'no false promise on the thank-you page');
assert.equal((thanks.match(/<a /g) || []).length, 1, 'one next-step link on the thank-you page');
assert.ok(thanks.includes(`href="${JOIN_COMMUNITY_URL}"`), 'the one link goes to the community');
assert.ok(THANK_YOU_DOCK_SCRIPT.length > 20 && !CODES.test(THANK_YOU_DOCK_SCRIPT), 'the thank-you dock has its own warm line');
const dock = getScooterMomentForRoute('/thank-you');
assert.equal(dock.label, 'Thank you', 'the thank-you page has its own dock moment, not the Welcome one');
assert.notEqual(dock, getScooterMomentForRoute('/'), 'thank-you is not the welcome moment');

// A failed share shows a founder-written sentence, never a code or an internal message.
assert.equal(shareFailureMessage({ ok: false, error_code: 'NETWORK_OS_DISABLED', message: 'Network OS sharing is not enabled.' }), SHARE_FAILED_PLAIN);
assert.equal(shareFailureMessage({ ok: false, error_code: 'VALIDATION_FAILED' }), SHARE_FAILED_PLAIN);
assert.equal(shareFailureMessage(null), SHARE_FAILED_PLAIN);
assert.equal(shareFailureMessage('boom'), SHARE_FAILED_PLAIN);
assert.match(shareFailureMessage({ error_code: 'RATE_LIMITED', message: 'Too many submissions from this browser. Your answers are saved here; please try again in a little while.' }), /Too many submissions/);
assert.equal(shareFailureMessage({ error_code: 'RATE_LIMITED' }), SHARE_FAILED_PLAIN, 'a safe code with no sentence still gets the plain line');
assert.ok(!CODES.test(SHARE_FAILED_PLAIN) && !/[A-Z]{4,}_[A-Z_]+/.test(SHARE_FAILED_PLAIN));

// P2s.
const profileMarkup = profileFormHtml();
assert.match(profileMarkup, /<label>Email<input name="email"/, 'the email field is labelled Email');
assert.ok(!/Work email/.test(profileMarkup), 'no "Work email"');
assert.match(renderPage('/practice'), /<span>Coaching room<\/span> <span>/, 'the dock kicker has a space between its two labels');
const required = PITCH_QUESTIONS.filter((q) => q.required !== false).length;
assert.equal(requiredQuestionTotal(), required);
const labels = PITCH_QUESTIONS.map((_, i) => questionCounterLabel(i));
assert.equal(labels[0], `Question 1 of ${required}`);
assert.equal(labels[required - 1], `Question ${required} of ${required}`);
assert.ok(labels.slice(0, required).every((l) => l.endsWith(`of ${required}`)), 'every counter says the same total');
if (PITCH_QUESTIONS.length > required) assert.match(labels[required], /^Optional/, 'the optional question is not counted');
const practice = visible(renderPage('/practice'));
assert.ok(new RegExp(`0 of ${required} required`).test(practice), 'the draft panel counts the same questions');
assert.ok(!/\b0 of 8\b|of 8\b/.test(practice), 'no second count (8)');
const q = PITCH_QUESTIONS[0];
const longEnough = 'x'.repeat(q.minLength + 5);
assert.equal(answerReadiness(q, longEnough).copy, 'Ready for the next question.');
assert.match(answerReadiness(q, longEnough, { isLast: true }).copy, /create your card/i, 'the last question does not say "next question"');

// Canonical host.
assert.equal(CANONICAL_ORIGIN, 'https://pitchlab.joinwestpeek.com');
assert.equal(canonicalUrl('/'), 'https://pitchlab.joinwestpeek.com/');
assert.match(renderPage('/share'), /rel="canonical" href="https:\/\/pitchlab\.joinwestpeek\.com\/share\/"/);

// Middleware: the old host is NOT redirected (a redirect would strand localStorage, which is per host), the preview stays noindex.
const ask = (url, method = 'GET') => onRequest({ request: new Request(url, { method }), next: async () => new Response('page', { status: 200 }) });
for (const method of ['GET', 'HEAD', 'POST']) {
  const r = await ask('https://pitch.joinwestpeek.com/practice/?a=1', method);
  assert.equal(r.status, 200, `${method} on the old host passes through`);
  assert.equal(r.headers.get('location'), null);
  assert.equal(r.headers.get('x-robots-tag'), null, 'never noindex on a custom domain');
}
assert.equal((await ask('https://west-peek-pitch-lab.pages.dev/')).headers.get('x-robots-tag'), 'noindex, nofollow');

console.log('walk-fixes-contracts: ok');
