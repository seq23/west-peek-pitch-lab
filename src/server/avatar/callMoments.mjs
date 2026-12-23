// The two moments where Scooter's video plays by itself in the call window: welcome and goodbye. Each is
// one pre-recorded library clip (clipLibrary.mjs), rendered once and read back from R2. Her ruling 23 Dec
// 2026: a real video call or text only, so there is no voice-over-photo fallback: no clip means he keeps
// listening and the written line on the page stays. A visitor's request never calls a paid provider.
import { findRecordedClip } from './recordedClips.mjs';

export const CALL_MOMENTS = Object.freeze({
  welcome: Object.freeze({ clipTags: ['welcome'] }),
  goodbye: Object.freeze({ clipTags: ['goodbye'] })
});

export function isCallMoment(name) { return Object.prototype.hasOwnProperty.call(CALL_MOMENTS, String(name)); }

// { route: 'recorded', clipUrl } | { route: 'none' }. Read-only: R2 only. A failed read is 'none'.
export async function resolveCallMoment(env, name) {
  if (!isCallMoment(name)) return { route: 'none' };
  const clip = await findRecordedClip(env, CALL_MOMENTS[name].clipTags);
  return clip ? { route: 'recorded', clipUrl: clip.url, tag: clip.tag } : { route: 'none' };
}
