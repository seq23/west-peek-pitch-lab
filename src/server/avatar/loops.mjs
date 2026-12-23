// The generated call-window loops (LivePortrait from his approved still, made once by
// .github/workflows/avatar-loops.yml). Each loop ships as mp4 AND webm, each under 1.5 MB, plus a
// poster frame. Recorded clips from Scooter himself take precedence over these (recordedClips.mjs).
export const LOOP_FILES = Object.freeze({
  'listen.mp4': { contentType: 'video/mp4' },
  'listen.webm': { contentType: 'video/webm' },
  'talk.mp4': { contentType: 'video/mp4' },
  'talk.webm': { contentType: 'video/webm' },
  'poster.jpg': { contentType: 'image/jpeg' }
});
export const LOOP_KEY_PREFIX = 'loops/';
export function loopKey(name) { return `${LOOP_KEY_PREFIX}${name}`; }
export const LOOP_MAX_BYTES = 1500000;
