// Last gate before a model-written script is stored for AI Scooter's cloned voice (row 15 of the
// 22 Dec 2026 security scan). Founder answers flow into the model prompt, so a founder could try to make
// the model emit a line of their choosing and have it spoken in Scooter's voice.
//
// This is STRUCTURE only, never a judgement of what a sentence means (a model reads meaning; the prompt
// carries that part). It refuses what no coaching summary needs:
//   - a link, email address or phone number (nothing the voice reads should send a listener somewhere);
//   - markup or JSON-looking text;
//   - a long run copied word for word from a founder answer (the shape of "say exactly this");
//   - a script far over the length contract, or an empty one.
// Any refusal swaps in SAFE_SPOKEN_FALLBACK, which contains no founder text at all.
// Cost of a false positive: the founder hears the generic closing line; the card still shows the full coaching.

import { SCOOTER_MVP_V1_MEDIA_CONTRACT, countWords } from '../../runtime/scooterMediaContract.mjs';

export const SAFE_SPOKEN_FALLBACK = 'Thanks for sharing your story. Read through your story card, pick the one proof point that would make it most believable, and add it before you share it. Good products need good stories.';

// Echo window: this many consecutive words copied from a founder answer is treated as pass-through.
export const MAX_COPIED_RUN_WORDS = 12;
// The contract says review above this many words; refuse a script a quarter past it (her 25% margin rule).
export const MAX_SPOKEN_WORDS = Math.ceil(SCOOTER_MVP_V1_MEDIA_CONTRACT.scriptGuidance.final_summary.reviewAboveWords * 1.25);

const LINK_OR_CONTACT = /https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b|\b[a-z0-9-]+\.(?:com|net|org|io|co|ai|app|dev|xyz|ly|me|us|info|biz|site|link|gl)\b|\+?\d[\d\s().-]{8,}\d/i;
// "2023 - 2025" has the shape the phone rule looks for; year ranges are taken out before that check only.
const YEAR_RANGE = /\b(?:19|20)\d\d ?[-\u2013] ?(?:19|20)\d\d\b/g;
const MARKUP = /[<>{}]|```|\[[^\]]*\]\(/;

function words(text) {
  return String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
}

function copiedRunFrom(scriptWords, answerWords, run) {
  if (scriptWords.length < run || answerWords.length < run) return false;
  const seen = new Set();
  for (let i = 0; i + run <= answerWords.length; i += 1) seen.add(answerWords.slice(i, i + run).join(' '));
  for (let i = 0; i + run <= scriptWords.length; i += 1) {
    if (seen.has(scriptWords.slice(i, i + run).join(' '))) return true;
  }
  return false;
}

export function guardSpokenScript(script, answers = {}) {
  const text = String(script ?? '').replace(/\s+/g, ' ').trim();
  const refuse = (reason) => ({ text: SAFE_SPOKEN_FALLBACK, replaced: true, reason });
  if (!text) return refuse('empty');
  if (countWords(text) > MAX_SPOKEN_WORDS) return refuse('too_long');
  if (LINK_OR_CONTACT.test(text.replace(YEAR_RANGE, ' '))) return refuse('link_or_contact');
  if (MARKUP.test(text)) return refuse('markup');
  const scriptWords = words(text);
  for (const value of Object.values(answers || {})) {
    if (copiedRunFrom(scriptWords, words(value), MAX_COPIED_RUN_WORDS)) return refuse('copied_founder_text');
  }
  return { text, replaced: false, reason: null };
}
