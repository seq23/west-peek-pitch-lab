#!/usr/bin/env node
// Talking Scooter on the cheap: route order, R2 voice cache, Fish -> ElevenLabs fallback, no stock voice,
// paid video off by default, recorded clips, range serving, and the pure mouth maths. Every provider is mocked.
import assert from 'node:assert/strict';
import { fakeBucket } from '../helpers/fakeR2.mjs';
import { renderScooterVoice, lookupCachedVoice, getVoiceStatus } from '../../src/server/voice/voiceService.mjs';
import { getAvatarStatus, renderScooterAvatar } from '../../src/server/avatar/avatarService.mjs';
import { clipTagsForSignals, findRecordedClip, recordedClipsBound, isClipTag, clipKey } from '../../src/server/avatar/recordedClips.mjs';
import { isVoiceAudioKey, voiceAudioHash, voiceAudioObjectKey } from '../../src/server/voice/voiceCache.mjs';
import { serveR2Object } from '../../src/server/media/r2Serve.mjs';
import { rmsFromTimeDomain, nextMouthOpening, jawDropPixels, FACE } from '../../src/runtime/talkingScooter.mjs';
import { consumeLimits, resetMemoryStore, PAID_ENDPOINTS } from '../../src/server/security/paidEndpointGuard.mjs';
import * as audioRoute from '../../functions/api/voice/audio/[key].js';
import * as clipRoute from '../../functions/api/avatar/clip/[tag].js';
import * as loopRoute from '../../functions/api/avatar/loop/[name].js';
import * as momentRoute from '../../functions/api/call/moment/[name].js';
import { CALL_MOMENTS, resolveCallMoment } from '../../src/server/avatar/callMoments.mjs';
import { LOOP_FILES, loopKey } from '../../src/server/avatar/loops.mjs';

const FISH = { VOICE_PROVIDER: 'fish_audio', VOICE_DYNAMIC_GENERATION_ENABLED: 'true', FISH_API_KEY: 'fish-test-key', FISH_VOICE_REFERENCE_ID: 'fish-scooter-ref' };
const ELEVEN = { ELEVENLABS_API_KEY: 'eleven-test-key', VOICE_FALLBACK_PROVIDER: 'elevenlabs' };
const IDENTITY = { approvedVoiceSampleAsset: '/assets/avatar/scooter-voice-only.mp3', elevenLabsVoiceId: 'scooterElevenVoiceId123' };
const BODY = { moment: 'final_summary', text: 'Your pitch is clear. Say the ask earlier.' };

// A provider mock that records every call. A paid call outside the allowed list throws, so a stray
// call to D-ID / HeyGen / MakeUGC can never pass quietly.
function providers({ fish = 'ok', eleven = 'ok' } = {}) {
  const calls = { fish: 0, eleven: 0, other: [] };
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('api.fish.audio')) {
      calls.fish += 1;
      calls.fishHeaders = init.headers; calls.fishBody = JSON.parse(init.body);
      return fish === 'ok' ? new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 }) : new Response('down', { status: 503 });
    }
    if (u.includes('api.elevenlabs.io')) {
      calls.eleven += 1; calls.elevenUrl = u;
      return eleven === 'ok' ? new Response(new Uint8Array([9, 8, 7]), { status: 200 }) : new Response('down', { status: 500 });
    }
    calls.other.push(u);
    throw new Error(`unexpected provider call: ${u}`);
  };
  return { calls, fetchImpl };
}

// 1. Fish first, the model is not changed, and the reply is filed in R2.
{
  const bucket = fakeBucket(); const p = providers();
  const env = { ...FISH, PL_CLIPS: bucket };
  const first = await renderScooterVoice({ env, body: BODY, fetchImpl: p.fetchImpl, identity: IDENTITY });
  assert.equal(first.httpStatus, 200); assert.equal(first.body.provider, 'fish_audio'); assert.equal(first.body.cached, false);
  assert.match(first.body.audioUrl, /^\/api\/voice\/audio\/[A-Za-z0-9_-]{43}$/);
  assert.equal(p.calls.fish, 1); assert.equal(p.calls.fishHeaders.model, 's2-pro', 'FISH_TTS_MODEL default is untouched');
  assert.equal(p.calls.fishBody.reference_id, 'fish-scooter-ref', 'Fish speaks with the Scooter clone');
  assert.equal(bucket.objects.size, 1, 'audio is filed in R2');
  // 2. The second identical text is an R2 hit: no provider call at all.
  const second = await renderScooterVoice({ env, body: BODY, fetchImpl: p.fetchImpl, identity: IDENTITY });
  assert.equal(second.body.cached, true); assert.equal(second.body.provider, 'cache'); assert.equal(second.body.audioUrl, first.body.audioUrl);
  assert.equal(p.calls.fish, 1, 'second identical text costs no Fish call');
  const free = await lookupCachedVoice({ env, body: BODY, identity: IDENTITY });
  assert.equal(free.body.cached, true, 'lookupCachedVoice finds it without any provider');
  // different text is a miss
  assert.equal(await lookupCachedVoice({ env, body: { ...BODY, text: 'A different reply.' }, identity: IDENTITY }), null);
  // different cloned voice with the same words is a different object
  const other = await lookupCachedVoice({ env: { ...env, FISH_VOICE_REFERENCE_ID: 'someone-else' }, body: BODY, identity: IDENTITY });
  assert.equal(other, null, 'the cache key includes the voice');
}

// 3. Fish down -> ElevenLabs clone of Scooter (fallback). It uses Scooter's voice id, never a default one.
{
  const bucket = fakeBucket(); const p = providers({ fish: 'down' });
  const r = await renderScooterVoice({ env: { ...FISH, ...ELEVEN, PL_CLIPS: bucket }, body: BODY, fetchImpl: p.fetchImpl, identity: IDENTITY });
  assert.equal(r.httpStatus, 200); assert.equal(r.body.provider, 'elevenlabs'); assert.equal(r.body.fallbackUsed, true);
  assert.ok(p.calls.elevenUrl.endsWith('/scooterElevenVoiceId123'), 'ElevenLabs is called with Scooter\'s cloned voice id');
}

// 4. Both down -> voice_unavailable, never ready, nothing cached, no third voice.
{
  const bucket = fakeBucket(); const p = providers({ fish: 'down', eleven: 'down' });
  const r = await renderScooterVoice({ env: { ...FISH, ...ELEVEN, PL_CLIPS: bucket }, body: BODY, fetchImpl: p.fetchImpl, identity: IDENTITY });
  assert.equal(r.ok, false); assert.equal(r.httpStatus, 503); assert.equal(r.body.voiceReady, false); assert.equal(r.body.status, 'voice_unavailable');
  assert.equal(bucket.objects.size, 0, 'a failed render is never stored');
  assert.deepEqual(p.calls.other, [], 'no other provider (stock voice) was tried');
  // Nothing configured at all is also unavailable.
  const none = await renderScooterVoice({ env: {}, body: BODY, fetchImpl: p.fetchImpl, identity: IDENTITY });
  assert.equal(none.body.voiceReady, false);
  // Fish not configured and ElevenLabs not configured: unavailable, never a default voice.
  assert.equal(getVoiceStatus({ VOICE_PROVIDER: 'fish_audio' }, IDENTITY).configured, false);
}

// 5. Outage in R2 is "unsure": a failed head is a miss (render), a failed put returns the audio inline and says it was not cached.
{
  const p = providers();
  const headDown = fakeBucket({ failHead: true });
  assert.equal(await lookupCachedVoice({ env: { ...FISH, PL_CLIPS: headDown }, body: BODY, identity: IDENTITY }), null, 'failed R2 read is a miss, never a hit');
  const putDown = fakeBucket({ failPut: true });
  const r = await renderScooterVoice({ env: { ...FISH, PL_CLIPS: putDown }, body: BODY, fetchImpl: p.fetchImpl, identity: IDENTITY });
  assert.equal(r.httpStatus, 200); assert.equal(r.body.cacheStored, false); assert.ok(r.body.audioBase64, 'audio comes back inline'); assert.equal(r.body.audioUrl, undefined, 'no URL to audio that is not in R2');
  const noBucket = await renderScooterVoice({ env: { ...FISH }, body: BODY, fetchImpl: p.fetchImpl, identity: IDENTITY });
  assert.equal(noBucket.body.cacheStored, false); assert.ok(noBucket.body.audioBase64);
}

// 6. Route order: recorded -> voice-still. D-ID / HeyGen / MakeUGC are off by default, even when their keys exist.
{
  const paidKeys = { AVATAR_PROVIDER: 'did', AVATAR_DYNAMIC_GENERATION_ENABLED: 'true', DID_API_KEY: 'did-key', DID_SOURCE_URL: 'https://example.com/scooter.png', HEYGEN_API_KEY: 'hey-key', HEYGEN_AVATAR_ID: 'hey-avatar' };
  const bucket = fakeBucket();
  const env = { ...FISH, ...paidKeys, PL_CLIPS: bucket };
  const status = getAvatarStatus(env);
  assert.deepEqual(status.providerOrder, ['recorded', 'voice-still'], 'paid providers are not even listed while AVATAR_PAID_VIDEO_ENABLED is off');
  assert.equal(status.paidVideoEnabled, false);
  assert.equal(status.requestLevelCostGuard.dailyMaxRenders, 3, 'avatar daily cap default is 3');
  let refused = 0;
  const p = providers();
  // No clip in the bucket -> voice-still.
  const noClip = await renderScooterAvatar({ env, body: { moment: 'final_summary', text: BODY.text, clipTags: ['theme_urgency', 'band_3', 'intro'] }, fetchImpl: p.fetchImpl, onBeforePaidCall: () => { refused += 1; return null; } });
  assert.equal(noClip.httpStatus, 200); assert.equal(noClip.body.route, 'voice-still'); assert.equal(noClip.body.status, 'avatar_use_voice');
  // A clip exists for band_3 (not the first tag): the first tag that is in R2 wins.
  bucket.objects.set(clipKey('band_3'), { bytes: new Uint8Array([1]) });
  const withClip = await renderScooterAvatar({ env, body: { moment: 'final_summary', text: BODY.text, clipTags: ['theme_urgency', 'band_3', 'intro'] }, fetchImpl: p.fetchImpl, onBeforePaidCall: () => { refused += 1; return null; } });
  assert.equal(withClip.body.route, 'recorded'); assert.equal(withClip.body.clipTag, 'band_3'); assert.equal(withClip.body.clipUrl, '/api/avatar/clip/band_3');
  assert.equal(refused, 0, 'the free routes never ask for a paid-call slot');
  assert.deepEqual(p.calls.other, [], 'no paid video provider was called');
  // R2 outage reading a clip falls through to the voice route.
  const down = await renderScooterAvatar({ env: { ...env, PL_CLIPS: fakeBucket({ failHead: true }) }, body: { moment: 'final_summary', text: BODY.text, clipTags: ['intro'] }, fetchImpl: p.fetchImpl });
  assert.equal(down.body.route, 'voice-still');
  // Nothing free is available (no bucket, no voice) and paid is off: unavailable, never a fake clip.
  const nothing = await renderScooterAvatar({ env: { ...paidKeys }, body: { moment: 'final_summary', text: BODY.text }, fetchImpl: p.fetchImpl });
  assert.equal(nothing.ok, false); assert.equal(nothing.httpStatus, 503); assert.equal(nothing.body.avatarReady, false);
  assert.deepEqual(p.calls.other, []);
}

// 7. Paid video only with the flag; then it needs Scooter's audioUrl (never a stock voice) and asks for the limit first.
{
  const paid = { AVATAR_PROVIDER: 'did', AVATAR_DYNAMIC_GENERATION_ENABLED: 'true', AVATAR_PAID_VIDEO_ENABLED: 'true', DID_API_KEY: 'did-key', DID_SOURCE_URL: 'https://example.com/scooter.png' };
  assert.deepEqual(getAvatarStatus(paid).providerOrder.slice(0, 3), ['recorded', 'voice-still', 'did']);
  let didBodies = []; let asked = 0;
  const fetchImpl = async (url, init) => { assert.match(String(url), /api\.d-id\.com/); didBodies.push(JSON.parse(init.body)); return Response.json({ id: 'talk-1' }, { status: 201 }); };
  const noAudio = await renderScooterAvatar({ env: paid, body: { moment: 'final_summary', text: 'Say this in a stock voice.' }, fetchImpl, onBeforePaidCall: () => { asked += 1; return null; } });
  assert.equal(noAudio.httpStatus, 503, 'D-ID without Scooter audio is refused');
  assert.equal(didBodies.length, 0, 'D-ID is never called with text to read in its own voice');
  const withAudio = await renderScooterAvatar({ env: paid, body: { moment: 'final_summary', audioUrl: 'https://example.com/scooter-summary.mp3' }, fetchImpl, onBeforePaidCall: () => { asked += 1; return null; } });
  assert.equal(withAudio.httpStatus, 202);
  assert.deepEqual(didBodies[0].script, { type: 'audio', audio_url: 'https://example.com/scooter-summary.mp3' });
  assert.equal(didBodies[0].script.provider, undefined, 'no voice provider (GuyNeural or any other) in the D-ID request');
  assert.ok(!JSON.stringify(didBodies).includes('GuyNeural') && !JSON.stringify(didBodies).includes('en-US'), 'never a default en-US voice');
  assert.equal(asked, 1, 'the daily limit is asked once, right before the paid call');
  // A refused limit stops the paid call.
  let called = 0;
  const limited = await renderScooterAvatar({ env: paid, body: { moment: 'final_summary', audioUrl: 'https://example.com/a.mp3' }, fetchImpl: async () => { called += 1; return Response.json({ id: 'x' }); }, onBeforePaidCall: () => new Response('busy', { status: 429 }) });
  assert.equal(limited.httpStatus, 429); assert.equal(called, 0, 'a refused limit means no paid call');
  // MakeUGC cannot speak in Scooter's voice, so it never renders.
  const makeugc = await renderScooterAvatar({ env: { AVATAR_PROVIDER: 'makeugc', AVATAR_PAID_VIDEO_ENABLED: 'true', AVATAR_DYNAMIC_GENERATION_ENABLED: 'true', MAKEUGC_API_KEY: 'k' }, body: { moment: 'final_summary', audioUrl: 'https://example.com/a.mp3' }, fetchImpl: async () => { throw new Error('MakeUGC must not be called'); } });
  assert.notEqual(makeugc.httpStatus, 202);
}

// 7b. The avatar daily ceiling defaults to 3 paid renders, then a calm 429.
{
  resetMemoryStore();
  const guard = { policy: PAID_ENDPOINTS.avatar_render, endpoint: 'avatar_render', admin: true, sid: 's', request: new Request('https://x.test/', { headers: { 'cf-connecting-ip': '203.0.113.9' } }), nowMs: Date.UTC(2026, 11, 23, 12) };
  const codes = [];
  for (let i = 0; i < 4; i += 1) codes.push((await consumeLimits({}, guard))?.status ?? 'ok');
  assert.deepEqual(codes, ['ok', 'ok', 'ok', 429], 'the fourth paid avatar render of the day is refused');
  resetMemoryStore();
}

// 8. Clip tags from the story strength signals: boundaries (empty, unknown, all strong, all weak).
{
  assert.deepEqual(clipTagsForSignals([]), ['intro']);
  assert.deepEqual(clipTagsForSignals(undefined), ['intro']);
  assert.deepEqual(clipTagsForSignals([{ category: 'Mystery', signal: 'Blah' }]), ['band_1', 'intro'], 'unknown labels never throw and earn nothing');
  const cats = ['Clarity', 'Problem Urgency', 'Proof / Traction', 'Founder Edge', 'Ask / Next Relationship', 'Memorability'];
  const all = (signal) => cats.map((category) => ({ category, signal }));
  assert.deepEqual(clipTagsForSignals(all('Strong')), ['band_5', 'intro']);
  assert.deepEqual(clipTagsForSignals(all('Needs Sharpening')), ['theme_clarity', 'band_1', 'intro']);
  const mixed = all('Strong'); mixed[1] = { category: 'Problem Urgency', signal: 'Needs Sharpening' };
  assert.equal(clipTagsForSignals(mixed)[0], 'theme_urgency', 'the weakest category picks the coaching theme clip');
  for (const tag of clipTagsForSignals(mixed)) assert.ok(isClipTag(tag));
  assert.equal(isClipTag('../../etc/passwd'), false);
  assert.equal(recordedClipsBound({}), false); assert.equal(recordedClipsBound({ PL_CLIPS: fakeBucket() }), true);
  assert.equal(await findRecordedClip({ PL_CLIPS: fakeBucket() }, ['../x', 'nope']), null, 'unknown tags are never looked up');
}

// 9. Audio and clip routes: only real keys, Range (iOS), 404, 416, 503.
{
  const bucket = fakeBucket();
  const hash = await voiceAudioHash('fish:ref', 'hello');
  assert.ok(isVoiceAudioKey(hash)); assert.equal(isVoiceAudioKey('../clips/intro'), false); assert.equal(isVoiceAudioKey('a'.repeat(42)), false);
  await bucket.put(voiceAudioObjectKey(hash), new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), { httpMetadata: { contentType: 'audio/mpeg' } });
  const ctx = (key, headers = {}, method = 'GET') => ({ params: { key }, env: { PL_CLIPS: bucket }, request: new Request(`https://x.test/api/voice/audio/${key}`, { method, headers }) });
  const full = await audioRoute.onRequestGet(ctx(hash));
  assert.equal(full.status, 200); assert.equal(full.headers.get('content-type'), 'audio/mpeg'); assert.equal(full.headers.get('accept-ranges'), 'bytes');
  assert.equal((await full.arrayBuffer()).byteLength, 10);
  const part = await audioRoute.onRequestGet(ctx(hash, { range: 'bytes=2-5' }));
  assert.equal(part.status, 206); assert.equal(part.headers.get('content-range'), 'bytes 2-5/10'); assert.equal((await part.arrayBuffer()).byteLength, 4);
  assert.equal((await audioRoute.onRequestGet(ctx(hash, { range: 'bytes=50-60' }))).status, 416, 'unsatisfiable range is 416');
  assert.equal((await audioRoute.onRequestGet(ctx('not-a-hash'))).status, 404, 'a bad key never reaches the bucket');
  assert.equal((await audioRoute.onRequestGet(ctx(await voiceAudioHash('x', 'missing')))).status, 404);
  const down = { ...ctx(hash), env: { PL_CLIPS: fakeBucket({ failGet: new Error('r2 down') }) } };
  assert.equal((await audioRoute.onRequestGet(down)).status, 503, 'an R2 outage is 503, not a fake 200');
  assert.equal((await audioRoute.onRequestGet({ ...ctx(hash), env: {} })).status, 404, 'no bucket bound is 404');
  // The audio route can only read voice/, not clips: a clip key is not a valid voice key.
  assert.equal((await clipRoute.onRequestGet({ params: { tag: 'nope' }, env: { PL_CLIPS: bucket }, request: new Request('https://x.test/api/avatar/clip/nope') })).status, 404, 'unknown clip tag is 404');
  await bucket.put(clipKey('intro'), new Uint8Array([1, 2, 3]));
  const clip = await clipRoute.onRequestGet({ params: { tag: 'intro' }, env: { PL_CLIPS: bucket }, request: new Request('https://x.test/api/avatar/clip/intro') });
  assert.equal(clip.status, 200); assert.equal(clip.headers.get('content-type'), 'video/mp4');
  assert.equal((await serveR2Object(null, 'k', new Request('https://x.test/'))).status, 404);
}

// 10. The mouth maths: silence is shut, speech opens, release is slow, the jaw never leaves the photo.
{
  assert.equal(rmsFromTimeDomain(new Uint8Array(0)), 0);
  assert.equal(rmsFromTimeDomain(new Uint8Array(64).fill(128)), 0, 'silence has no loudness');
  const loud = new Uint8Array(64).map((_, i) => (i % 2 ? 255 : 1));
  assert.ok(rmsFromTimeDomain(loud) > 0.9);
  assert.equal(nextMouthOpening(0.01, 0), 0, 'room noise keeps the mouth shut');
  assert.equal(nextMouthOpening(1, 0), 1, 'loud speech opens it fully');
  assert.ok(nextMouthOpening(0, 1) > 0.7 && nextMouthOpening(0, 1) < 1, 'it closes slowly, not in one frame');
  assert.equal(jawDropPixels(0, 400), 0);
  assert.equal(jawDropPixels(5, 400), jawDropPixels(1, 400), 'opening is clamped');
  assert.ok(jawDropPixels(1, 400) <= FACE.maxDrop * 400 + 0.1);
  assert.ok(FACE.jawTop < FACE.chin && FACE.chin < 1);
}

// The call window: loops and the three video moments. Read-only for visitors: no provider is ever called.
{
  const bucket = fakeBucket(); const env = { ...FISH, ...ELEVEN, PL_CLIPS: bucket };
  const get = (route, name, headers = {}) => route.onRequestGet({ params: { name }, env, request: new Request(`https://x.test/${name}`, { headers }) });
  // loops: fixed names only, right content type, a missing file is 404, a broken bucket is 503 (never a fake video)
  assert.deepEqual(Object.keys(LOOP_FILES).sort(), ['listen.mp4', 'listen.webm', 'poster.jpg', 'talk.mp4', 'talk.webm']);
  assert.equal((await get(loopRoute, '../clips/intro.mp4')).status, 404, 'a name outside the list is refused');
  assert.equal((await get(loopRoute, 'talk.webm')).status, 404, 'no object yet is a 404');
  bucket.objects.set(loopKey('talk.webm'), { bytes: new Uint8Array([1, 2, 3]) });
  const served = await get(loopRoute, 'talk.webm');
  assert.equal(served.status, 200); assert.equal(served.headers.get('content-type'), 'video/webm');
  const brokenLoop = await loopRoute.onRequestGet({ params: { name: 'talk.webm' }, env: { PL_CLIPS: fakeBucket({ failGet: new Error('r2 down') }) }, request: new Request('https://x.test/a') });
  assert.equal(brokenLoop.status, 503);
  // moments: nothing in R2 -> none; the unknown name -> 404 none
  assert.deepEqual(await resolveCallMoment(env, 'welcome'), { route: 'none' });
  assert.equal((await get(momentRoute, 'verdict')).status, 404);
  // staff seeded the fixed welcome line once: a visitor now gets the cached audio and costs nothing
  const p = providers();
  await renderScooterVoice({ env, body: { moment: CALL_MOMENTS.welcome.voiceMoment, text: CALL_MOMENTS.welcome.text }, fetchImpl: p.fetchImpl });
  assert.equal(p.calls.fish, 1);
  const calls = p.calls.fish + p.calls.eleven;
  const welcome = await (await get(momentRoute, 'welcome')).json();
  assert.equal(welcome.route, 'voice-loop'); assert.match(welcome.audioUrl, /^\/api\/voice\/audio\/[\w-]{43}$/);
  assert.equal(p.calls.fish + p.calls.eleven, calls, 'reading a moment never calls a provider');
  assert.deepEqual(await resolveCallMoment(env, 'goodbye'), { route: 'none' }, 'the goodbye line was not seeded');
  // recorded clips win: welcome -> intro, goodbye -> theme_ask (and never the intro)
  bucket.objects.set(clipKey('intro'), { bytes: new Uint8Array([1]) });
  assert.equal((await resolveCallMoment(env, 'welcome')).route, 'recorded');
  assert.deepEqual(await resolveCallMoment(env, 'goodbye'), { route: 'none' }, 'the intro clip is not a goodbye');
  bucket.objects.set(clipKey('theme_ask'), { bytes: new Uint8Array([1]) });
  const bye = await resolveCallMoment(env, 'goodbye');
  assert.equal(bye.route, 'recorded'); assert.equal(bye.tag, 'theme_ask');
  // a failed R2 read is "none": the window stays on the listen loop and the chat carries on
  assert.deepEqual(await resolveCallMoment({ ...FISH, PL_CLIPS: fakeBucket({ failHead: true }) }, 'welcome'), { route: 'none' });
}

console.log('talking-scooter contracts passed');
