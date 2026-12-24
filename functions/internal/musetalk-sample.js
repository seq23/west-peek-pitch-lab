// TEMPORARY, INTERNAL: the one-off MuseTalk sample for the coordinator to watch. Not linked from any page,
// not in the clip manifest, never served on the real domain (only *.pages.dev previews), noindex, no-store.
// Remove this file before landing (docs/SCOOTER_CLIP_LIBRARY.md lists it under "Not built").
export async function onRequestGet({ request, env }) {
  const host = new URL(request.url).hostname;
  const headers = { 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store' };
  if (!host.endsWith('.pages.dev') || !env?.PL_CLIPS) return new Response('Not found', { status: 404, headers });
  const object = await env.PL_CLIPS.get('internal/musetalk-sample.mp4');
  if (!object) return new Response('Not found', { status: 404, headers });
  return new Response(object.body, { status: 200, headers: { ...headers, 'content-type': 'video/mp4', 'content-length': String(object.size) } });
}
