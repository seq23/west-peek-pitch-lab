import { isVoiceAudioKey, voiceAudioObjectKey } from '../../../../src/server/voice/voiceCache.mjs';
import { serveR2Object } from '../../../../src/server/media/r2Serve.mjs';
// Streams cached voice audio from the PL_CLIPS bucket. The key must be a 43-character sha256 hash.
export async function onRequestGet(context) {
  const key = String(context.params?.key || '');
  if (!isVoiceAudioKey(key)) return new Response('Not found', { status: 404 });
  return serveR2Object(context.env?.PL_CLIPS, voiceAudioObjectKey(key), context.request, { contentType: 'audio/mpeg' });
}
export const onRequestHead = onRequestGet;
