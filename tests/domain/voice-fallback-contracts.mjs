// Voice chain: Fish Audio first, ElevenLabs when Fish fails. No real provider is called: fetch is mocked.
import assert from 'node:assert/strict';
import { renderScooterVoice } from '../../src/server/voice/voiceService.mjs';

const env = {
  FISH_API_KEY: 'test-fish-key-not-real',
  FISH_VOICE_REFERENCE_ID: 'test-ref-0001',
  ELEVENLABS_API_KEY: 'test-eleven-key-not-real',
  VOICE_PROVIDER: 'fish_audio',
  VOICE_FALLBACK_PROVIDER: 'elevenlabs'
};
const body = { text: 'TEST line for the voice chain.', moment: 'welcome' };
const audio = () => new Response(new Uint8Array([1, 2, 3]), { status: 200 });

function mockFetch(fishResult, elevenResult) {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    const target = String(url).includes('fish.audio') ? fishResult : elevenResult;
    if (target === 'throw') throw new Error('network down');
    return target();
  };
  return { impl, calls };
}

// 1. Fish 402 (no credit) then ElevenLabs 200: the founder still hears Scooter.
{
  const m = mockFetch(() => new Response('no credit', { status: 402 }), audio);
  const r = await renderScooterVoice({ env, body, fetchImpl: m.impl });
  assert.equal(r.ok, true, 'ElevenLabs must answer when Fish returns 402');
  assert.equal(r.body.provider, 'elevenlabs');
  assert.equal(r.body.fallbackUsed, true);
  assert.equal(m.calls.length, 2);
}
// 2. Fish throws, ElevenLabs 200.
{
  const m = mockFetch('throw', audio);
  const r = await renderScooterVoice({ env, body, fetchImpl: m.impl });
  assert.equal(r.ok, true);
  assert.equal(r.body.provider, 'elevenlabs');
}
// 3. Both fail: an honest 503 "voice_unavailable", never a made-up success.
{
  const m = mockFetch(() => new Response('x', { status: 402 }), () => new Response('x', { status: 500 }));
  const r = await renderScooterVoice({ env, body, fetchImpl: m.impl });
  assert.equal(r.ok, false);
  assert.equal(r.httpStatus, 503);
  assert.equal(r.body.status, 'voice_unavailable');
  assert.equal(r.body.voiceReady, false);
  assert.equal(r.body.audioBase64, undefined);
}
// 4. Fish works: ElevenLabs is never called (no double spend).
{
  const m = mockFetch(audio, audio);
  const r = await renderScooterVoice({ env, body, fetchImpl: m.impl });
  assert.equal(r.body.provider, 'fish_audio');
  assert.equal(m.calls.length, 1);
}
// 5. Fallback switched off: Fish failing stays unavailable and ElevenLabs is not called.
{
  const m = mockFetch(() => new Response('x', { status: 402 }), audio);
  const r = await renderScooterVoice({ env: { ...env, VOICE_FALLBACK_PROVIDER: 'none' }, body, fetchImpl: m.impl });
  assert.equal(r.ok, false);
  assert.equal(m.calls.length, 1);
}
// 6. Fish fails and ElevenLabs has no key: unavailable, one call only.
{
  const m = mockFetch(() => new Response('x', { status: 402 }), audio);
  const { ELEVENLABS_API_KEY, ...noEleven } = env;
  const r = await renderScooterVoice({ env: noEleven, body, fetchImpl: m.impl });
  assert.equal(r.ok, false);
  assert.equal(m.calls.length, 1);
}
// 7. A failed Fish call is logged with the provider's status, even when ElevenLabs answers.
{
  const logged = []; const real = console.error;
  console.error = (...args) => logged.push(args.join(' '));
  try { await renderScooterVoice({ env, body, fetchImpl: mockFetch(() => new Response('no credit', { status: 402 }), audio).impl }); } finally { console.error = real; }
  assert.match(logged.join('\n'), /fish audio failed.*402/, 'the Fish failure is logged');
}
console.log('voice fallback contracts passed');
