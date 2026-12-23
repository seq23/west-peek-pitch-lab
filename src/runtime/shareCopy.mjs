// Plain words a founder reads on /share and /thank-you. Pure strings, no DOM and no storage,
// so a domain test can read exactly what a person sees.
//
// Every sentence here is a claim about what the system does. What actually happens to a share
// (functions/api/pitch/share.js): the card, the founder's details and the consents go into West Peek's
// review queue in Network OS and onto the community sheet. No deck file and no video file is uploaded.
// Nothing promises a reply, a meeting, an intro or a personal Scooter review.

export const JOIN_COMMUNITY_URL = 'https://joinwestpeek.com/join';

export const NO_PROMISE_COPY = 'We cannot promise a reply, a meeting, an intro or a personal Scooter review.';

export const DECK_CHECKBOX_COPY = 'Note on my card that I have a deck I can send. Pitch Lab does not upload the file itself, so you would send it yourself if the team asks.';

export const PRACTICE_TAKE_CHECKBOX_COPY = 'Include the transcript of my selected Practice Out Loud take. The video stays on this device; West Peek does not receive it.';

export const THANK_YOU_DOCK_SCRIPT = 'Thank you for sharing your story. It is with the West Peek team now, and nothing more is needed from you. You can come back and sharpen it anytime.';

// Only a founder who uploaded a deck is asked about it.
export function deckCheckboxHtml(deck) {
  if (!deck || deck.deck_provided !== true) return '';
  return `<label class="checkbox-row"><input name="includeDeckFile" type="checkbox" /> ${DECK_CHECKBOX_COPY}</label>`;
}

export function shareSuccessHtml() {
  return `<div class="boundary-card" role="status"><h3>Sent. Your Founder Story Card is with West Peek.</h3><p>It is now in West Peek’s review queue, where a person on the team can read it. ${NO_PROMISE_COPY}</p><a class="button primary" href="/thank-you">See what happens next</a></div>`;
}

export function thankYouConfirmedHtml() {
  return `<div class="boundary-card thank-you-card"><h3>Thank you. Your Founder Story Card is with West Peek.</h3><p>Here is what happens next: your card waits in West Peek’s review queue, and a person on the team can read it. If it looks like a fit for someone in the network, you may hear from us. ${NO_PROMISE_COPY}</p><p>Nothing more is needed from you. You can keep sharpening your story and come back anytime.</p><div class="actions"><a class="button primary" href="${JOIN_COMMUNITY_URL}">Meet the West Peek community</a></div></div>`;
}

export function thankYouMissingHtml() {
  return `<div class="boundary-card"><h3>We cannot find a shared card in this browser.</h3><p>If you have not shared yet, finish your Founder Story Card and share it from there. If you shared from another browser or device, that share is not shown here.</p><a class="button primary" href="/story-card">Return to my Founder Story Card</a></div>`;
}

// The server's own sentence is shown only for the guard replies that were written for a founder
// (they say your card is saved here and what to do). Every other failure is an internal message
// ("Network OS sharing is not enabled") or a code, and a founder gets one plain line instead.
const FOUNDER_SAFE_ERROR_CODES = new Set(['RATE_LIMITED', 'LIMITS_UNAVAILABLE', 'SESSION_REQUIRED', 'CHALLENGE_FAILED', 'IN_PROGRESS']);
export const SHARE_FAILED_PLAIN = 'West Peek could not take your card just now. Nothing was sent. Try again in a few minutes.';
export function shareFailureMessage(body) {
  const code = body && typeof body === 'object' ? body.error_code : '';
  const message = body && typeof body === 'object' && typeof body.message === 'string' ? body.message : '';
  return FOUNDER_SAFE_ERROR_CODES.has(code) && message ? message : SHARE_FAILED_PLAIN;
}
