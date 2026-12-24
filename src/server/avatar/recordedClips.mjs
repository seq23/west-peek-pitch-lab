// Scooter's pre-recorded clips, served from the PL_CLIPS R2 bucket (clips/<id>.mp4). Her ruling 23 Dec
// 2026: Scooter is a real video call or plain text, nothing in between. Each clip in clipLibrary.mjs is
// rendered once, cached here and reused; this module only finds which ones exist. It never renders.
// A clip that is not in the bucket (not rendered yet, or a failed read) is skipped and the text stays.
import { CLIPS, CLIP_IDS, MAX_PLAN, isClipId, clipKey, sanitizeClipPlan } from './clipLibrary.mjs';

export { CLIP_IDS as CLIP_TAGS, isClipId as isClipTag, clipKey, sanitizeClipPlan };

const CATEGORY_TO_THEME = Object.freeze({
  'Clarity': 'theme_clarity',
  'Problem Urgency': 'theme_urgency',
  'Proof / Traction': 'theme_proof',
  'Founder Edge': 'theme_edge',
  'Ask / Next Relationship': 'theme_ask',
  'Memorability': 'theme_memorable'
});
const POINTS = Object.freeze({ 'Strong': 2, 'Developing': 1, 'Needs Sharpening': 0 });

// The fallback pick when the model sent no usable plan: the weakest category's "weak" clip, the strongest
// category's "strong" clip, then the overall band. Unknown labels earn nothing and never throw; no signals
// gives no clips (the text carries the reply).
export function clipTagsForSignals(signals) {
  const list = Array.isArray(signals) ? signals.filter((item) => item && typeof item === 'object' && CATEGORY_TO_THEME[item.category]) : [];
  if (!list.length) return [];
  const weakest = list.find((item) => item.signal === 'Needs Sharpening') || list.find((item) => item.signal === 'Developing');
  const strongest = list.find((item) => item.signal === 'Strong');
  const score = list.reduce((sum, item) => sum + (POINTS[item.signal] ?? 0), 0);
  const ratio = score / (list.length * 2);
  const ids = [];
  if (weakest) ids.push(`${CATEGORY_TO_THEME[weakest.category]}-weak`);
  if (strongest) ids.push(`${CATEGORY_TO_THEME[strongest.category]}-strong`);
  ids.push(ratio >= 0.7 ? 'band_high' : ratio >= 0.4 ? 'band_mid' : 'band_low');
  return sanitizeClipPlan(ids);
}

// What the verdict plays: his "here is where this stands" opener, then the ids the model picked, or the
// signal-based fallback when the model picked nothing usable.
export function verdictClipPlan(modelPlan, signals) {
  const picked = sanitizeClipPlan(modelPlan);
  const rest = picked.length ? picked : clipTagsForSignals(signals);
  return ['final-summary', ...rest].slice(0, MAX_PLAN + 1);
}

function hasBucket(env) {
  const bucket = env?.PL_CLIPS;
  return Boolean(bucket) && typeof bucket.head === 'function' && typeof bucket.get === 'function';
}
export function recordedClipsBound(env) { return hasBucket(env); }

// Every id in the plan that exists in the bucket, in the plan's order, as { id, tag, url, line }.
// A missing clip or a failed R2 read is skipped (never an error, never a render).
export async function findRecordedClips(env, ids) {
  if (!hasBucket(env)) return [];
  const found = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    if (!isClipId(id) || found.some((item) => item.id === id)) continue;
    try {
      const head = await env.PL_CLIPS.head(clipKey(id));
      if (head) found.push({ id, tag: id, url: `/api/avatar/clip/${id}`, line: CLIPS.find((clip) => clip.id === id)?.line || '' });
    } catch { /* unknown: skip this clip, the text stays */ }
  }
  return found;
}

// The first clip of the list that exists, else null.
export async function findRecordedClip(env, ids) {
  const [first] = await findRecordedClips(env, ids);
  return first ? { tag: first.id, url: first.url } : null;
}
