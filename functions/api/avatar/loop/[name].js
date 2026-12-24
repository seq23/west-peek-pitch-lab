import { LOOP_FILES, loopKey } from '../../../../src/server/avatar/loops.mjs';
import { serveR2Object } from '../../../../src/server/media/r2Serve.mjs';
// Streams one of Scooter's call-window loops (listen, talk) or the poster from the PL_CLIPS bucket.
// The name must be in the fixed list. A missing object is a plain 404: the page then falls back.
export async function onRequestGet(context) {
  const name = String(context.params?.name || '');
  const file = LOOP_FILES[name];
  if (!file) return new Response('Not found', { status: 404 });
  return serveR2Object(context.env?.PL_CLIPS, loopKey(name), context.request, { contentType: file.contentType, cacheControl: 'public, max-age=86400' });
}
export const onRequestHead = onRequestGet;
