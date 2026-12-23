// The three moments where Scooter's video plays in the call window (her ruling 23 Dec 2026: "video
// only for certain parts", the rest is chat). Welcome and goodbye say fixed lines, so their voice is
// rendered ONCE by staff and read back from R2; a visitor's request never calls a paid provider.
//
// Slot mapping (no 13th slot was asked of Scooter, so each moment takes the closest recorded clip):
//   welcome -> intro;  goodbye -> theme_ask ("Ask / Next Relationship");  verdict -> the existing
//   weakest-category theme or score band (recordedClips.clipTagsForSignals).
import { SCOOTER_MEDIA_MOMENTS } from '../../runtime/scooterJourneyModel.mjs';
import { findRecordedClip } from './recordedClips.mjs';
import { lookupCachedVoice } from '../voice/voiceService.mjs';

export const CALL_MOMENTS = Object.freeze({
  welcome: Object.freeze({ voiceMoment: 'welcome', clipTags: ['intro'], text: SCOOTER_MEDIA_MOMENTS.welcome_cached.script }),
  goodbye: Object.freeze({ voiceMoment: 'share_cta', clipTags: ['theme_ask'], text: SCOOTER_MEDIA_MOMENTS.share_close_cached.script })
});

export function isCallMoment(name) { return Object.prototype.hasOwnProperty.call(CALL_MOMENTS, String(name)); }

// { route: 'recorded', clipUrl } | { route: 'voice-loop', audioUrl } | { route: 'none' }.
// Read-only: R2 only. A failed read is 'none' (the call window stays on the listen loop and the chat
// text carries the moment), never an error shown to the founder and never a provider call.
export async function resolveCallMoment(env, name) {
  if (!isCallMoment(name)) return { route: 'none' };
  const moment = CALL_MOMENTS[name];
  const clip = await findRecordedClip(env, moment.clipTags);
  if (clip) return { route: 'recorded', clipUrl: clip.url, tag: clip.tag };
  try {
    const hit = await lookupCachedVoice({ env, body: { moment: moment.voiceMoment, text: moment.text } });
    if (hit?.body?.audioUrl) return { route: 'voice-loop', audioUrl: hit.body.audioUrl };
  } catch { /* unknown: say nothing */ }
  return { route: 'none' };
}
