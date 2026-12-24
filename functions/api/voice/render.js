import { renderScooterVoice, lookupCachedVoice } from '../../../src/server/voice/voiceService.mjs';
import { guardPaidRequest, consumeLimits, jsonResponse } from '../../../src/server/security/paidEndpointGuard.mjs';
// Never renders caller text for visitors: only a scriptId the server generated for the same session.
// The R2 audio cache (keyed by voice + text) is the only cache: a hit is free, so it skips the paid-call limits.
export async function onRequestPost(context) {
  const guard = await guardPaidRequest({ request: context.request, env: context.env, endpoint: 'voice_render' });
  if (!guard.ok) return guard.response;
  // Her ruling 23 Dec 2026: no voice over a photo and nothing rendered per visitor. Scooter is his recorded
  // video clips or text. Only the admin Bearer renders a voice (the one-time batch of clips).
  if (!guard.admin) return jsonResponse({ status: 'visitor_renders_off', voiceReady: false, reason: 'Scooter speaks through his recorded video clips. Voice is not rendered per visitor.' }, 403);
  const body = { moment: guard.script.moment, text: guard.script.text };
  const hit = await lookupCachedVoice({ env: context.env, body });
  if (hit) return jsonResponse(hit.body, hit.httpStatus);
  const limited = await consumeLimits(context.env, guard);
  if (limited) return limited;
  const result = await renderScooterVoice({ env: context.env, body, fetchImpl: fetch });
  return jsonResponse(result.body, result.httpStatus);
}
export async function onRequestGet() { return jsonResponse({ status: 'method_not_allowed', voiceReady: false, message: 'Use POST. This endpoint never returns fake voice output.' }, 405); }
