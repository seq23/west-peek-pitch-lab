import { isClipTag, clipKey } from '../../../../src/server/avatar/recordedClips.mjs';
import { serveR2Object } from '../../../../src/server/media/r2Serve.mjs';
// Streams one of Scooter's own recorded clips from the PL_CLIPS bucket. The tag must be in the fixed list.
export async function onRequestGet(context) {
  const tag = String(context.params?.tag || '');
  if (!isClipTag(tag)) return new Response('Not found', { status: 404 });
  return serveR2Object(context.env?.PL_CLIPS, clipKey(tag), context.request, { contentType: 'video/mp4' });
}
export const onRequestHead = onRequestGet;
