// The AI Founder Story Card is saved in this browser (localStorage) so a founder who comes back to
// /story-card sees the card she already has and is not asked to generate it again.
// Anything that is not a whole, current-shape result is "no saved card": never a blank panel or an error.
// Pure on purpose (no DOM, no storage access), so domain tests can run it in Node.

export const SAVED_CARD_STORAGE_KEY = 'west-peek-pitch-lab.phase4.ai-story-card.v1';

// The renderer reads every one of these; a value missing any of them is an old or damaged shape.
export const SAVED_CARD_CRITIQUE_FIELDS = ['whatIsClear', 'whatIsConfusing', 'whatSoundsGeneric', 'needsStrongerProof', 'likelyObjection', 'betterStoryAngle', 'suggestedNextQuestion'];

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function parseSavedAiCard(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return null;
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!isPlainObject(parsed)) return null;
  const { storyCard, critique } = parsed;
  if (!isPlainObject(storyCard) || !isPlainObject(critique)) return null;
  if (!hasText(storyCard.oneLinePitch)) return null;
  for (const field of SAVED_CARD_CRITIQUE_FIELDS) {
    if (typeof critique[field] !== 'string') return null;
  }
  return parsed;
}

export function readSavedAiCard(storage) {
  try { return parseSavedAiCard(storage.getItem(SAVED_CARD_STORAGE_KEY)); } catch { return null; }
}

export const GENERATE_LABEL = 'Generate my Founder Story Card';
export const REGENERATE_LABEL = 'Regenerate my Founder Story Card';
