import { resolveCallMoment, isCallMoment } from '../../../../src/server/avatar/callMoments.mjs';
// Which video plays at one of the call's three moments (welcome, goodbye). Read-only: it looks in the
// R2 bucket and never calls a voice or video provider, so a visitor can never cause a paid call here.
export async function onRequestGet(context) {
  const name = String(context.params?.name || '');
  if (!isCallMoment(name)) return new Response(JSON.stringify({ route: 'none' }), { status: 404, headers: { 'content-type': 'application/json' } });
  const body = await resolveCallMoment(context.env, name);
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
