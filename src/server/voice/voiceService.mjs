import { SCOOTER_MEDIA_IDENTITY, isPlaceholderMediaId } from '../media/scooterMediaIdentity.mjs';
import { voiceAudioHash, voiceAudioUrl, hasCachedVoice, writeCachedVoice, voiceBucketBound } from './voiceCache.mjs';
const PLACEHOLDER_RE = /^(REPLACE_WITH_|DISABLED|__SET|placeholder|SET_IN_ENV_)/i;
const ALLOWED_MOMENTS = new Set(['welcome','hearing','final_summary','good_ideas','share_cta']);

function getEnv(env, key, fallback = '') {
  return String(env?.[key] ?? fallback).trim();
}

function boolEnv(env, key, fallback = false) {
  const value = getEnv(env, key, String(fallback));
  return ['true','1','yes','on'].includes(value.toLowerCase());
}

function unavailable(reason, extra = {}) {
  return { ok: false, httpStatus: 503, body: { status: 'voice_unavailable', voiceReady: false, reason, ...extra } };
}

export function validateVoiceRequest(body = {}, env = {}) {
  const text = String(body.text ?? '').trim();
  const moment = String(body.moment ?? '').trim();
  const maxChars = Number(getEnv(env, 'VOICE_MAX_CHARS', '1400')) || 1200;
  const errors = {};
  if (!ALLOWED_MOMENTS.has(moment)) errors.moment = `moment must be one of: ${Array.from(ALLOWED_MOMENTS).join(', ')}`;
  if (!text) errors.text = 'text is required.';
  if (text.length > maxChars) errors.text = `text exceeds VOICE_MAX_CHARS (${maxChars}).`;
  return { ok: Object.keys(errors).length === 0, errors, value: { text, moment, maxChars } };
}

export function getVoiceStatus(env = {}, identity = SCOOTER_MEDIA_IDENTITY) {
  const provider = getEnv(env, 'VOICE_PROVIDER', 'fish_audio');
  const fallbackProvider = getEnv(env, 'VOICE_FALLBACK_PROVIDER', 'elevenlabs');
  const enabled = boolEnv(env, 'VOICE_DYNAMIC_GENERATION_ENABLED', true);
  const fishApiKey = getEnv(env, 'FISH_API_KEY') || getEnv(env, 'FISH_AUDIO_API_KEY');
  const fishReferenceId = getEnv(env, 'FISH_VOICE_REFERENCE_ID') || getEnv(env, 'FISH_AUDIO_REFERENCE_ID');
  const elevenApiKey = getEnv(env, 'ELEVENLABS_API_KEY');
  const elevenVoiceId = String(identity.elevenLabsVoiceId || '').trim();
  const fishConfigured = enabled && !!fishApiKey && !PLACEHOLDER_RE.test(fishApiKey) && !!fishReferenceId && !PLACEHOLDER_RE.test(fishReferenceId);
  const elevenLabsConfigured = enabled && !!elevenApiKey && !PLACEHOLDER_RE.test(elevenApiKey) && !!elevenVoiceId && !isPlaceholderMediaId(elevenVoiceId);
  const selectedFish = provider === 'fish_audio';
  const selectedElevenLabs = provider === 'elevenlabs';
  const fallbackEnabled = fallbackProvider === 'elevenlabs';
  const configured = (selectedFish && fishConfigured) || (selectedElevenLabs && elevenLabsConfigured) || (selectedFish && fallbackEnabled && elevenLabsConfigured);
  return {
    status: configured ? 'voice_configured' : 'voice_unavailable',
    provider,
    preferredProvider: 'fish_audio',
    fallbackProvider,
    activeProvider: selectedFish && fishConfigured ? 'fish_audio' : (elevenLabsConfigured && (selectedElevenLabs || fallbackEnabled) ? 'elevenlabs' : 'none'),
    enabled,
    configured,
    fishConfigured,
    elevenLabsConfigured,
    model: selectedFish ? getEnv(env, 'FISH_TTS_MODEL', 's2-pro') : getEnv(env, 'ELEVENLABS_MODEL', 'eleven_multilingual_v2'),
    cacheEnabled: boolEnv(env, 'VOICE_CACHE_ENABLED', true),
    maxChars: Number(getEnv(env, 'VOICE_MAX_CHARS', '1400')) || 1200,
    voiceIdSource: 'canonical_scooter_voice_identity',
    voiceSampleSource: identity.approvedVoiceSampleAsset || '/assets/avatar/scooter-voice-only.mp3',
    disclosure: 'Voice is AI-generated from a Fish Audio clone of the approved Scooter voice sample when configured; ElevenLabs is fallback-only. Text coaching remains available without voice.'
  };
}

// The voice id the audio is filed under: Scooter's cloned voice. Same words in the same voice = one render.
function cacheVoiceId(env, status, identity) {
  const fishRef = getEnv(env, 'FISH_VOICE_REFERENCE_ID') || getEnv(env, 'FISH_AUDIO_REFERENCE_ID');
  return status.fishConfigured ? `fish:${fishRef}` : `elevenlabs:${String(identity.elevenLabsVoiceId || '').trim()}`;
}

function readyBody({ provider, moment, status, audioUrl, audioBase64, cached, fallbackUsed }) {
  return {
    status: 'voice_ready', voiceReady: true, provider, moment, audioContentType: 'audio/mpeg',
    ...(audioUrl ? { audioUrl } : {}), ...(audioBase64 ? { audioBase64 } : {}),
    cached: Boolean(cached), ...(fallbackUsed ? { fallbackUsed: true } : {}),
    voiceSampleSource: status.voiceSampleSource, disclosure: status.disclosure
  };
}

// Free read: is this exact text already in R2 in Scooter's voice? A hit costs nothing, so the caller
// may skip the paid-call limits. A failed read is a miss, never a hit.
export async function lookupCachedVoice({ env = {}, body = {}, identity = SCOOTER_MEDIA_IDENTITY } = {}) {
  const validation = validateVoiceRequest(body, env);
  if (!validation.ok) return null;
  const status = getVoiceStatus(env, identity);
  if (!status.configured) return null;
  const hash = await voiceAudioHash(cacheVoiceId(env, status, identity), validation.value.text);
  if (!(await hasCachedVoice(env, hash))) return null;
  return { ok: true, httpStatus: 200, body: readyBody({ provider: 'cache', moment: validation.value.moment, status, audioUrl: voiceAudioUrl(hash), cached: true }) };
}

async function callFish({ env, text, fetchImpl }) {
  const apiKey = getEnv(env, 'FISH_API_KEY') || getEnv(env, 'FISH_AUDIO_API_KEY');
  const referenceId = getEnv(env, 'FISH_VOICE_REFERENCE_ID') || getEnv(env, 'FISH_AUDIO_REFERENCE_ID');
  const model = getEnv(env, 'FISH_TTS_MODEL', 's2-pro');
  const baseUrl = getEnv(env, 'FISH_API_BASE_URL', 'https://api.fish.audio').replace(/\/$/, '');
  const format = getEnv(env, 'FISH_TTS_FORMAT', 'mp3');
  try {
    const response = await fetchImpl(`${baseUrl}/v1/tts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}`, model, accept: 'audio/mpeg' },
      body: JSON.stringify({
        text,
        reference_id: referenceId,
        format,
        temperature: Number(getEnv(env, 'FISH_TTS_TEMPERATURE', '0.7')) || 0.7,
        top_p: Number(getEnv(env, 'FISH_TTS_TOP_P', '0.7')) || 0.7,
        prosody: { speed: Number(getEnv(env, 'FISH_TTS_SPEED', '1')) || 1, volume: 0, normalize_loudness: true },
        normalize: true,
        mp3_bitrate: 128,
        latency: getEnv(env, 'FISH_TTS_LATENCY', 'normal')
      })
    });
    if (!response.ok) return { ok: false, providerStatus: response.status };
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length) return { ok: false, providerStatus: 'empty' };
    return { ok: true, bytes };
  } catch { return { ok: false, providerStatus: 'network' }; }
}

async function callElevenLabs({ env, text, fetchImpl, identity }) {
  const apiKey = getEnv(env, 'ELEVENLABS_API_KEY');
  const voiceId = String(identity.elevenLabsVoiceId || '').trim();
  const model = getEnv(env, 'ELEVENLABS_MODEL', 'eleven_multilingual_v2');
  try {
    const response = await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'xi-api-key': apiKey, accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: model, voice_settings: { stability: 0.55, similarity_boost: 0.85 } })
    });
    if (!response.ok) return { ok: false, providerStatus: response.status };
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length) return { ok: false, providerStatus: 'empty' };
    return { ok: true, bytes };
  } catch { return { ok: false, providerStatus: 'network' }; }
}

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

// Order: R2 (free) -> Fish clone of Scooter -> ElevenLabs clone of Scooter (only when Fish is down or not
// configured). There is no third, default voice: if both fail the reply is voice_unavailable and the
// caller shows the written feedback with a plain line saying voice is off.
export async function renderScooterVoice({ env = {}, body = {}, fetchImpl = fetch, identity = SCOOTER_MEDIA_IDENTITY } = {}) {
  const validation = validateVoiceRequest(body, env);
  if (!validation.ok) return { ok: false, httpStatus: 400, body: { status: 'invalid_voice_request', voiceReady: false, errors: validation.errors } };
  const status = getVoiceStatus(env, identity);
  if (!status.configured) return unavailable('Fish Audio voice clone or fallback ElevenLabs voice is not configured, or dynamic voice generation is disabled.', { provider: status.provider, preferredProvider: status.preferredProvider, fallbackProvider: status.fallbackProvider });
  const { text, moment } = validation.value;
  const hash = await voiceAudioHash(cacheVoiceId(env, status, identity), text);

  if (await hasCachedVoice(env, hash)) {
    return { ok: true, httpStatus: 200, body: readyBody({ provider: 'cache', moment, status, audioUrl: voiceAudioUrl(hash), cached: true }) };
  }

  let result = null; let provider = ''; let fallbackUsed = false; let lastStatus = null; let lastProvider = '';
  if (status.activeProvider === 'fish_audio') {
    lastProvider = 'fish_audio';
    result = await callFish({ env, text, fetchImpl });
    provider = 'fish_audio';
    if (!result.ok) {
      lastStatus = result.providerStatus;
      // Said out loud: with the fallback answering, an empty Fish account would otherwise go unnoticed.
      console.error('pitch lab fish audio failed', JSON.stringify({ providerStatus: lastStatus }));
    }
  }
  const mayUseEleven = status.elevenLabsConfigured && (status.provider === 'elevenlabs' || status.fallbackProvider === 'elevenlabs');
  if ((!result || !result.ok) && mayUseEleven) {
    lastProvider = 'elevenlabs';
    fallbackUsed = status.provider === 'fish_audio';
    result = await callElevenLabs({ env, text, fetchImpl, identity });
    provider = 'elevenlabs';
    if (!result.ok) lastStatus = result.providerStatus;
  }
  if (!result || !result.ok) {
    return unavailable('The voice provider returned an error. No fake voice output was generated.', { provider: lastProvider, providerStatus: lastStatus });
  }

  const stored = await writeCachedVoice(env, hash, result.bytes);
  if (stored) return { ok: true, httpStatus: 200, body: readyBody({ provider, moment, status, audioUrl: voiceAudioUrl(hash), fallbackUsed }) };
  // No bucket (local/test) or the write failed: hand back this one reply inline. Nothing is cached.
  return { ok: true, httpStatus: 200, body: { ...readyBody({ provider, moment, status, audioBase64: toBase64(result.bytes), fallbackUsed }), cacheStored: false, bucketBound: voiceBucketBound(env) } };
}
