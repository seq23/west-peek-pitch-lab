import { renderScooterAvatar } from '../../../src/server/avatar/avatarService.mjs';
import { guardPaidRequest, consumeLimits, readRenderCache, writeRenderCache, jsonResponse } from '../../../src/server/security/paidEndpointGuard.mjs';
// Never renders caller text or caller audio for visitors: only a scriptId the server generated for the same session.
// The recorded-clip and cloned-voice routes cost nothing, so the daily paid-video ceiling is only spent
// right before a paid provider is called (consumeLimits runs inside onBeforePaidCall).
export async function onRequestPost(context) {
  const guard = await guardPaidRequest({ request: context.request, env: context.env, endpoint: 'avatar_render' });
  if (!guard.ok) return guard.response;
  const cached = guard.cacheKey ? await readRenderCache(context.env, guard.cacheKey) : null;
  if (cached && cached.status === 'avatar_render_queued') return jsonResponse({ ...cached, cached: true }, 202);
  const result = await renderScooterAvatar({
    env: context.env,
    body: { moment: guard.script.moment, text: guard.script.text, audioUrl: guard.script.audioUrl, clipTags: guard.script.clipTags },
    fetchImpl: fetch,
    onBeforePaidCall: () => consumeLimits(context.env, guard)
  });
  if (result.response) return result.response;
  if (result.httpStatus === 202 && guard.cacheKey) await writeRenderCache(context.env, guard.cacheKey, result.body);
  return jsonResponse(result.body, result.httpStatus);
}
export async function onRequestGet() { return jsonResponse({ status: 'method_not_allowed', avatarReady: false, message: 'Use POST. This endpoint never returns fake avatar video.' }, 405); }
