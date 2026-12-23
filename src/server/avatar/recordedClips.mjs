// Route D: real clips Scooter recorded himself, served from the PL_CLIPS R2 bucket.
//
// The model never picks a clip by meaning here. The story-card step already produced six structured
// Story Strength signals (Strong / Developing / Needs Sharpening per category); this module only maps
// those labels to a fixed tag list. A clip that is not in the bucket yet is skipped, and the caller
// falls through to route C (his cloned voice over the still photo).

export const CLIP_TAGS = Object.freeze([
  'intro',
  'band_1', 'band_2', 'band_3', 'band_4', 'band_5',
  'theme_clarity', 'theme_urgency', 'theme_proof', 'theme_edge', 'theme_ask', 'theme_memorable'
]);

const CATEGORY_TO_THEME = Object.freeze({
  'Clarity': 'theme_clarity',
  'Problem Urgency': 'theme_urgency',
  'Proof / Traction': 'theme_proof',
  'Founder Edge': 'theme_edge',
  'Ask / Next Relationship': 'theme_ask',
  'Memorability': 'theme_memorable'
});
const POINTS = Object.freeze({ 'Strong': 2, 'Developing': 1, 'Needs Sharpening': 0 });

export const CLIP_KEY_PREFIX = 'clips/';
export const CLIP_EXTENSION = 'mp4';

export function isClipTag(tag) { return CLIP_TAGS.includes(String(tag)); }
export function clipKey(tag) { return `${CLIP_KEY_PREFIX}${tag}.${CLIP_EXTENSION}`; }

// Ordered candidates for one reply: the weakest category's coaching theme first, then the score band,
// then the intro. Unknown labels earn no points and never throw; an empty list gives only the intro.
export function clipTagsForSignals(signals) {
  const list = Array.isArray(signals) ? signals.filter((item) => item && typeof item === 'object') : [];
  const tags = [];
  const weakest = list.find((item) => item.signal === 'Needs Sharpening') || list.find((item) => item.signal === 'Developing');
  const theme = weakest ? CATEGORY_TO_THEME[weakest.category] : '';
  if (theme) tags.push(theme);
  if (list.length) {
    const score = list.reduce((sum, item) => sum + (POINTS[item.signal] ?? 0), 0);
    const maxScore = list.length * 2;
    tags.push(`band_${Math.min(5, 1 + Math.floor((score * 5) / (maxScore + 1)))}`);
  }
  tags.push('intro');
  return tags;
}

function hasBucket(env) {
  const bucket = env?.PL_CLIPS;
  return Boolean(bucket) && typeof bucket.head === 'function' && typeof bucket.get === 'function';
}
export function recordedClipsBound(env) { return hasBucket(env); }

// Returns { tag, url } for the first candidate tag whose clip exists, else null. A failed R2 read is
// "no clip" (fall through to route C), never an error shown to the founder.
export async function findRecordedClip(env, tags) {
  if (!hasBucket(env)) return null;
  for (const tag of Array.isArray(tags) ? tags : []) {
    if (!isClipTag(tag)) continue;
    try {
      const head = await env.PL_CLIPS.head(clipKey(tag));
      if (head) return { tag, url: `/api/avatar/clip/${tag}` };
    } catch { /* unknown: try the next tag, then route C */ }
  }
  return null;
}
