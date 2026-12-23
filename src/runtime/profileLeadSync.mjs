// Sends the founder's profile to West Peek (POST /api/pitch/profile-capture) and never loses it
// silently: a lead the guard refused, or that could not be sent at all, is kept in this browser and
// sent again the next time the practice page opens. 400/413 are the caller's own fault (retrying
// cannot help) and 202 means the guard accepted it, so those are never queued.
import { prepareLeadSession, postLead } from './leadSession.mjs';

export const STORAGE_PROFILE_CAPTURE_STATUS_KEY = 'west-peek-pitch-lab.profile-capture-status.v1';
export const STORAGE_PENDING_PROFILE_LEAD_KEY = 'west-peek-pitch-lab.pending-profile-lead.v1';
// Guard refusals that mean "the lead never reached West Peek": session, challenge, limit, store down.
const RETRYABLE_STATUS = new Set([401, 403, 429, 503]);
function newConsent() {
  return {
    profileCaptureNoticeShown: true,
    consentVersion: 'pitch-lab-profile-v1',
    consentedAt: new Date().toISOString(),
    disclaimersAcknowledged: { ai_disclosure: true, answers_private_until_share: true, no_guaranteed_follow_up: true, network_review_only: true }
  };
}
export async function syncProfileCapture(profile, consent = newConsent()) {
  const pending = (errorCode, message) => {
    saveJson(STORAGE_PENDING_PROFILE_LEAD_KEY, { profile, consent, queuedAt: new Date().toISOString() });
    const status = { ok: false, errorCode, message, capturedAt: null, willRetry: true };
    saveProfileCaptureStatus(status);
    return status;
  };
  try {
    const response = await postLead('/api/pitch/profile-capture', { founder: profile, consent, aiPersona: 'AI Scooter' });
    const body = await response.json().catch(() => ({}));
    if (body?.ok === true) {
      try { localStorage.removeItem(STORAGE_PENDING_PROFILE_LEAD_KEY); } catch { /* storage blocked */ }
      const status = { ok: true, intakeId: body.intake_id || '', profileId: body.profile_id || '', reviewStatus: body.review_status || 'lead_captured', databaseWriteStatus: body.database_write_status || 'stored', capturedAt: new Date().toISOString() };
      saveProfileCaptureStatus(status);
      return status;
    }
    if (RETRYABLE_STATUS.has(response.status)) return pending(body?.error_code || 'NETWORK_OS_UNAVAILABLE', body?.message || 'Profile capture sync is pending.');
    try { localStorage.removeItem(STORAGE_PENDING_PROFILE_LEAD_KEY); } catch { /* storage blocked */ }
    const status = { ok: false, errorCode: body?.error_code || 'NETWORK_OS_UNAVAILABLE', message: body?.message || 'Profile capture sync is pending.', capturedAt: null };
    saveProfileCaptureStatus(status);
    return status;
  } catch {
    return pending('NETWORK_OS_UNAVAILABLE', 'Profile capture sync is pending.');
  }
}
// A lead that could not be sent last time is sent again when the founder is back on the practice page.
export async function flushPendingProfileLead() {
  const queued = loadJson(STORAGE_PENDING_PROFILE_LEAD_KEY, null);
  if (!queued?.profile || !profileComplete(queued.profile)) return;
  await prepareLeadSession();
  await syncProfileCapture(queued.profile, queued.consent || newConsent());
}

function loadJson(key, fallback = null) {
  try { const parsed = JSON.parse(localStorage.getItem(key) || 'null'); return parsed && typeof parsed === 'object' ? parsed : fallback; } catch { return fallback; }
}
function saveJson(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } }
function saveProfileCaptureStatus(status) { saveJson(STORAGE_PROFILE_CAPTURE_STATUS_KEY, status); }
function profileComplete(profile = {}) { return String(profile.name || '').trim().length >= 2 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(profile.email || '').trim()) && String(profile.companyName || '').trim().length >= 2; }
