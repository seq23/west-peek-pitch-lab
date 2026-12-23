// R2 cache for Scooter's cloned-voice audio. Key = sha256(voiceId|text), so the same words in the same
// voice are paid for once and every repeat is a free R2 read. Lives in the PL_CLIPS bucket under voice/.
import { sha256 } from '../security/paidEndpointGuard.mjs';

export const VOICE_KEY_PREFIX = 'voice/';
const HASH_RE = /^[A-Za-z0-9_-]{43}$/;

export function isVoiceAudioKey(key) { return HASH_RE.test(String(key)); }
export function voiceAudioObjectKey(hash) { return `${VOICE_KEY_PREFIX}${hash}.mp3`; }
export function voiceAudioUrl(hash) { return `/api/voice/audio/${hash}`; }
export function voiceAudioHash(voiceId, text) { return sha256(`${voiceId}|${text}`); }

export function voiceBucketBound(env) {
  const bucket = env?.PL_CLIPS;
  return Boolean(bucket) && typeof bucket.head === 'function' && typeof bucket.put === 'function';
}

// True only when the audio is really in R2. A failed read is "not cached" (the caller then pays for a
// fresh render), never "cached".
export async function hasCachedVoice(env, hash) {
  if (!voiceBucketBound(env)) return false;
  try { return Boolean(await env.PL_CLIPS.head(voiceAudioObjectKey(hash))); } catch { return false; }
}

// True only when the put resolved. On false the caller keeps the audio inline for this one reply.
export async function writeCachedVoice(env, hash, bytes) {
  if (!voiceBucketBound(env)) return false;
  try {
    await env.PL_CLIPS.put(voiceAudioObjectKey(hash), bytes, { httpMetadata: { contentType: 'audio/mpeg' } });
    return true;
  } catch { return false; }
}
