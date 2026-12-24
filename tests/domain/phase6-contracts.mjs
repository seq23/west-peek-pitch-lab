#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getVoiceStatus, renderScooterVoice } from '../../src/server/voice/voiceService.mjs';
import { getAvatarStatus, renderScooterAvatar, validateAvatarRequest } from '../../src/server/avatar/avatarService.mjs';
import { SCOOTER_MEDIA_IDENTITY } from '../../src/server/media/scooterMediaIdentity.mjs';


const manifest = JSON.parse(fs.readFileSync('public/assets/avatar/clip-manifest.json', 'utf8'));
assert.equal(manifest.runtimeMediaCacheContract.version, 'runtime-media-cache-v1', 'manifest must declare runtime generated media cache contract');
const clipsByMoment = new Map(manifest.clips.map((clip) => [clip.moment, clip]));
assert.equal(clipsByMoment.get('welcome').generationMode, 'reusable_static', 'welcome is a reusable runtime-generated/cached clip');
assert.equal(clipsByMoment.get('welcome').reuseAllowed, true, 'welcome may be reused globally only because it has no founder-specific content');
assert.equal(clipsByMoment.get('welcome').dynamicContentAllowed, false, 'welcome must not include dynamic founder content if globally reused');
assert.equal(clipsByMoment.get('final_summary').generationMode, 'dynamic_session', 'final summary is generated per founder/session');
assert.equal(clipsByMoment.get('final_summary').reuseAllowed, false, 'final summary must not be globally reusable');
assert.equal(clipsByMoment.get('final_summary').cacheStrategy, 'session_or_content_hash', 'dynamic final summary cache must be session/content scoped');
assert.ok(clipsByMoment.get('share_cta').cacheStrategy.includes('stable_asset_cache_key'), 'share CTA can use stable reusable cache only when generic');

const placeholderEnv = {
  VOICE_PROVIDER: 'fish_audio',
  VOICE_FALLBACK_PROVIDER: 'elevenlabs',
  VOICE_DYNAMIC_GENERATION_ENABLED: 'true',
  FISH_API_KEY: 'REPLACE_WITH_LOCAL_FISH_API_KEY',
  FISH_API_BASE_URL: 'https://api.fish.audio',
  FISH_TTS_MODEL: 's2-pro',
  FISH_TTS_FORMAT: 'mp3',
  FISH_VOICE_REFERENCE_ID: 'REPLACE_WITH_FISH_SCOOTER_VOICE_REFERENCE_ID_AFTER_CLONE',
  VOICE_MAX_CHARS: '1400',
  ELEVENLABS_API_KEY: 'REPLACE_WITH_LOCAL_ELEVENLABS_API_KEY',
  ELEVENLABS_MODEL: 'eleven_multilingual_v2',
  AVATAR_PROVIDER: 'did',
  AVATAR_SECONDARY_PROVIDER: 'heygen',
  AVATAR_DYNAMIC_GENERATION_ENABLED: 'true',
  AVATAR_PAID_VIDEO_ENABLED: 'true',
  AVATAR_RENDER_FINAL_SUMMARY_ONLY: 'false',
  AVATAR_MAX_SCRIPT_CHARS: '1200',
  AVATAR_MAX_VIDEO_SECONDS: '65',
  COST_GUARD_ENABLED: 'true',
  DID_API_KEY: 'REPLACE_WITH_LOCAL_DID_API_KEY',
  DID_SOURCE_URL: 'REPLACE_WITH_PUBLIC_SCOOTER_SOURCE_IMAGE_URL',
  HEYGEN_API_KEY: 'REPLACE_WITH_LOCAL_HEYGEN_API_KEY',
  HEYGEN_API_BASE_URL: 'https://api.heygen.com',
  HEYGEN_AVATAR_ID: 'REPLACE_WITH_HEYGEN_AVATAR_ID_OR_USE_HEYGEN_IMAGE_URL'
};

assert.equal(getVoiceStatus(placeholderEnv).configured, false, 'placeholder Fish key/reference and fallback identity must not configure voice');
assert.equal(SCOOTER_MEDIA_IDENTITY.rules.apiKeysRemainEnvOnly, true, 'media identity must not store API keys');
assert.equal(SCOOTER_MEDIA_IDENTITY.rules.talkingScooterIsCoreExperience, true, 'talking Scooter must be core to the intended MVP');
assert.equal(SCOOTER_MEDIA_IDENTITY.rules.textOnlyIsDegradedMode, true, 'text-only/static mode is degraded fallback, not intended experience');
assert.equal(SCOOTER_MEDIA_IDENTITY.approvedPhotoAsset, '/assets/avatar/scooter-avatar-source.png');
assert.equal(SCOOTER_MEDIA_IDENTITY.approvedVoiceSampleAsset, '/assets/avatar/scooter-voice-only.mp3', 'uploaded Scooter MP3 is canonical voice sample / clone source');
assert.equal(SCOOTER_MEDIA_IDENTITY.approvedVoiceSampleBackupAsset, '/assets/avatar/scooter-voice-only.m4a', 'uploaded Scooter M4A is canonical backup voice sample');
assert.equal(SCOOTER_MEDIA_IDENTITY.rules.uploadedScooterMp3IsNotFinishedWelcomeClip, true, 'uploaded Scooter MP3 is not a finished welcome/share clip');
assert.equal(SCOOTER_MEDIA_IDENTITY.rules.didAudioUrlRequiresShortGeneratedOrApprovedAudio, true, 'D-ID audio_url requires short generated or approved clip audio');
assert.equal(SCOOTER_MEDIA_IDENTITY.rules.fishOrDidCloneUsesUploadedSampleForDynamicSpeech, true, 'Fish/D-ID clone uses uploaded sample for dynamic speech');
assert.equal(SCOOTER_MEDIA_IDENTITY.rules.elevenLabsIsFallbackOnly, true, 'ElevenLabs is fallback only');
assert.equal(SCOOTER_MEDIA_IDENTITY.rules.runtimeGeneratedMediaCacheContract, true, 'runtime generated media cache contract is required clip model');
assert.equal(SCOOTER_MEDIA_IDENTITY.rules.dynamicMomentsRequireSessionOrContentHashCache, true, 'dynamic moments require session/content-hash cache scope');
assert.equal(SCOOTER_MEDIA_IDENTITY.avatarProvider, 'did', 'D-ID is the primary avatar provider');
assert.deepEqual([...SCOOTER_MEDIA_IDENTITY.fallbackAvatarProviders], ['heygen'], 'HeyGen is the secondary avatar provider');

const approvedIdentity = { ...SCOOTER_MEDIA_IDENTITY, elevenLabsVoiceId: 'scooter-voice-id' };
let result = await renderScooterVoice({ env: placeholderEnv, body: { moment: 'welcome', text: 'Good products need good stories.' }, fetchImpl: async () => { throw new Error('must not call provider'); } });
assert.equal(result.httpStatus, 503, 'missing voice key must fail safely');
assert.equal(result.body.voiceReady, false);

result = await renderScooterVoice({ env: { ...placeholderEnv, FISH_API_KEY: 'fish-live-ish-key', FISH_VOICE_REFERENCE_ID: 'fish-scooter-reference-id' }, identity: approvedIdentity, body: { moment: 'welcome', text: 'Hi Scooter.' }, fetchImpl: async (url, init) => {
  assert.match(String(url), /api\.fish\.audio\/v1\/tts/);
  assert.equal(init.headers.authorization, 'Bearer fish-live-ish-key');
  assert.equal(init.headers.model, 's2-pro');
  const body = JSON.parse(init.body);
  assert.equal(body.reference_id, 'fish-scooter-reference-id');
  assert.equal(body.format, 'mp3');
  return new Response(new Uint8Array([1,2,3]), { status: 200 });
} });
assert.equal(result.httpStatus, 200, 'configured Fish voice provider should return ready when provider returns audio');
assert.equal(result.body.provider, 'fish_audio');
assert.equal(result.body.audioBase64, 'AQID');

result = await renderScooterVoice({ env: { ...placeholderEnv, FISH_API_KEY: '', FISH_VOICE_REFERENCE_ID: '', ELEVENLABS_API_KEY: 'live-ish-key', VOICE_PROVIDER: 'fish_audio' }, identity: approvedIdentity, body: { moment: 'welcome', text: 'Hi Scooter.' }, fetchImpl: async (url) => {
  assert.match(String(url), /api\.elevenlabs\.io\/v1\/text-to-speech/);
  return new Response(new Uint8Array([4,5,6]), { status: 200 });
} });
assert.equal(result.httpStatus, 200, 'fallback ElevenLabs provider should return ready when Fish is not configured and fallback is configured');
assert.equal(result.body.provider, 'elevenlabs');
assert.equal(result.body.fallbackUsed, true);
assert.equal(result.body.audioBase64, 'BAUG');

const status = getAvatarStatus(placeholderEnv);
assert.equal(status.provider, 'did', 'D-ID must be default avatar provider in 9D');
assert.equal(status.fallbackProvider, 'heygen', 'HeyGen must be secondary avatar provider');
assert.equal(status.enabled, true, 'dynamic avatar video is intended enabled in MVP env, though provider identity/key may be unavailable');
assert.equal(status.configured, false, 'placeholder keys/source URL must not configure avatar video');
assert.equal(status.providerProofRequired, true, 'avatar video must remain proof-gated until provider credentials and source URL are real');

result = await renderScooterAvatar({ env: placeholderEnv, body: { moment: 'final_summary', text: 'This is the final story.' }, fetchImpl: async () => { throw new Error('must not call avatar provider when unconfigured'); } });
assert.equal(result.httpStatus, 503, 'unconfigured avatar render must fail safely with degraded fallback');
assert.equal(result.body.staticFallback, true);
assert.equal(result.body.degradedMode, true);

const invalidAvatar = validateAvatarRequest({ moment: 'final_summary', text: 'x'.repeat(1201) }, placeholderEnv);
assert.equal(invalidAvatar.ok, false, 'avatar script length cap must block oversize scripts');

// Paid video never speaks in a stock voice: with only text (no audioUrl of Scooter's voice) D-ID is refused and never called.
result = await renderScooterAvatar({
  env: { ...placeholderEnv, DID_API_KEY: 'base64-ish-key', DID_SOURCE_URL: 'https://example.com/scooter.png' },
  identity: approvedIdentity,
  body: { moment: 'final_summary', text: 'This summary is worth a short avatar render.' },
  fetchImpl: async () => { throw new Error('D-ID must not be called without Scooter audio'); }
});
assert.equal(result.httpStatus, 503, 'D-ID without audioUrl must be refused');
assert.ok(result.body.providerErrors.some((e) => e.error === 'did_audio_url_required'), 'refusal names the missing audio');

result = await renderScooterAvatar({
  env: { ...placeholderEnv, DID_API_KEY: 'base64-ish-key', DID_SOURCE_URL: 'https://example.com/scooter.png' },
  identity: approvedIdentity,
  body: { moment: 'welcome', audioUrl: 'https://example.com/generated/scooter-welcome-short.mp3' },
  fetchImpl: async (url, init) => {
    assert.match(String(url), /api\.d-id\.com\/talks/);
    const body = JSON.parse(init.body);
    assert.equal(body.script.type, 'audio');
    assert.equal(body.script.audio_url, 'https://example.com/generated/scooter-welcome-short.mp3');
    return new Response(JSON.stringify({ id: 'did-audio-talk-id', status: 'created' }), { status: 201, headers: { 'content-type': 'application/json' } });
  }
});
assert.equal(result.httpStatus, 202, 'configured D-ID provider should queue generated/approved short-audio avatar render');
assert.equal(result.body.provider, 'did');
assert.equal(result.body.providerResponse.id, 'did-audio-talk-id');

result = await renderScooterAvatar({
  env: { ...placeholderEnv, AVATAR_PROVIDER: 'did', DID_API_KEY: '', DID_SOURCE_URL: '', HEYGEN_API_KEY: 'heygen-key', HEYGEN_AVATAR_ID: 'heygen-avatar-id' },
  identity: approvedIdentity,
  body: { moment: 'final_summary', audioUrl: 'https://example.com/generated/scooter-summary.mp3' },
  fetchImpl: async (url, init) => {
    assert.match(String(url), /api\.heygen\.com\/v3\/videos/);
    const body = JSON.parse(init.body);
    assert.equal(body.type, 'avatar');
    assert.equal(body.avatar_id, 'heygen-avatar-id');
    assert.equal(body.audio_url, 'https://example.com/generated/scooter-summary.mp3');
    assert.equal(body.script, undefined, 'HeyGen never gets text to speak in its own voice');
    return new Response(JSON.stringify({ data: { video_id: 'heygen-video-id', status: 'processing' } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
});
assert.equal(result.httpStatus, 202, 'configured HeyGen fallback should queue avatar render');
assert.equal(result.body.provider, 'heygen');
assert.equal(result.body.providerResponse.id, 'heygen-video-id');

console.log('PHASE 6 DOMAIN CONTRACTS PASSED');
