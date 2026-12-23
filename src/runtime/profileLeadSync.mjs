// Sends the founder's profile to West Peek (POST /api/pitch/profile-capture) and never loses it
// silently: it is written to this browser first, removed only once the server says it received it, and
// sent again (same submission id) on the next visit if it did not. 400/413 are the caller's own fault
// (retrying cannot help): the founder is told which fields to fix. 202 + received:true is received.
import { prepareLeadSession, postLead, postWithSession } from './leadSession.mjs';

export const STORAGE_PROFILE_CAPTURE_STATUS_KEY = 'west-peek-pitch-lab.profile-capture-status.v1';
export const STORAGE_PENDING_PROFILE_LEAD_KEY = 'west-peek-pitch-lab.pending-profile-lead.v1';
// A lead that has waited this long AND failed this many sends is reported once (never dropped).
export const STUCK_AFTER = { attempts: 5, ms: 60 * 60 * 1000 };
// What the server answers when the caller's own input is wrong: retrying the same data cannot help.
const REJECTED_STATUS = new Set([400, 413]);

function newConsent() {
  return {
    profileCaptureNoticeShown: true,
    consentVersion: 'pitch-lab-profile-v1',
    consentedAt: new Date().toISOString(),
    disclaimersAcknowledged: { ai_disclosure: true, answers_private_until_share: true, no_guaranteed_follow_up: true, network_review_only: true }
  };
}
// One random key per submission. It rides along on every try (retry, second tap, next visit) so the
// server stores the founder once. Taps with the same details reuse the queued record, so the same id.
function newSubmissionId() {
  try { if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID().replace(/-/g, ''); } catch { /* old browser */ }
  return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')).join('');
}
const sameProfile = (a = {}, b = {}) => ['name', 'email', 'companyName', 'website'].every((k) => String(a[k] || '').trim().toLowerCase() === String(b[k] || '').trim().toLowerCase());
const inflight = new Map();

// Which fields the server (or this page) says need fixing, from the 400 body.
function fieldsToFix(body) {
  const names = { name: 'name', email: 'email', companyName: 'company or project' };
  const found = Object.keys(body?.errors?.founder || {}).map((k) => names[k]).filter(Boolean);
  return found.length ? found : ['name', 'email', 'company or project'];
}

export function syncProfileCapture(profile, consent = newConsent()) {
  const queued = loadJson(STORAGE_PENDING_PROFILE_LEAD_KEY, null);
  const rec = queued?.id && sameProfile(queued.profile, profile)
    ? { ...queued, profile, consent: queued.consent || consent }
    : { id: newSubmissionId(), profile, consent, queuedAt: new Date().toISOString(), attempts: 0, stuckReported: false };
  return sendRecord(rec);
}

// Written before the send and removed only when this record's id is still the queued one, so a slow
// send finishing late can never delete a newer profile saved meanwhile.
function sendRecord(rec) {
  if (inflight.has(rec.id)) return inflight.get(rec.id);
  const run = (async () => {
    rec.attempts = (rec.attempts || 0) + 1;
    saveJson(STORAGE_PENDING_PROFILE_LEAD_KEY, rec);
    const retry = async (errorCode) => {
      const status = { ok: false, errorCode, willRetry: true, capturedAt: null };
      saveProfileCaptureStatus(status);
      await reportIfStuck(rec, errorCode);
      return status;
    };
    try {
      const response = await postLead('/api/pitch/profile-capture', { founder: rec.profile, consent: rec.consent, aiPersona: 'AI Scooter', submissionId: rec.id });
      const body = await response.json().catch(() => ({}));
      if (body?.ok === true || (response.status === 202 && body?.received === true)) {
        clearQueued(rec.id);
        const status = { ok: true, received: true, reviewPending: body?.ok !== true, intakeId: body.intake_id || '', profileId: body.profile_id || '', reviewStatus: body.review_status || 'lead_captured', databaseWriteStatus: body.database_write_status || 'stored', capturedAt: new Date().toISOString() };
        saveProfileCaptureStatus(status);
        return status;
      }
      if (REJECTED_STATUS.has(response.status)) {
        clearQueued(rec.id);
        const status = { ok: false, rejected: true, fix: fieldsToFix(body), errorCode: body?.error_code || 'VALIDATION_FAILED', capturedAt: null };
        saveProfileCaptureStatus(status);
        return status;
      }
      // 401/403/409/429/503, a 5xx, or an answer that says nothing was received: keep it and send again.
      return await retry(body?.error_code || 'NETWORK_OS_UNAVAILABLE');
    } catch {
      return await retry('NETWORK_OS_UNAVAILABLE');
    } finally { inflight.delete(rec.id); }
  })();
  inflight.set(rec.id, run);
  return run;
}

function clearQueued(id) {
  const queued = loadJson(STORAGE_PENDING_PROFILE_LEAD_KEY, null);
  if (!queued || queued.id === id) { try { localStorage.removeItem(STORAGE_PENDING_PROFILE_LEAD_KEY); } catch { /* storage blocked */ } }
}

// Never silently abandoned: after STUCK_AFTER the browser tells the server once (no personal details
// in the report: the id, attempts, how long it waited, the last error code) and keeps trying.
async function reportIfStuck(rec, errorCode) {
  const waited = Date.now() - Date.parse(rec.queuedAt);
  if (rec.stuckReported || rec.attempts < STUCK_AFTER.attempts || !(waited >= STUCK_AFTER.ms)) return;
  try {
    const response = await postWithSession('/api/pitch/lead-stuck', { submissionId: rec.id, attempts: rec.attempts, queuedAt: rec.queuedAt, lastErrorCode: errorCode });
    if (response?.ok) {
      rec.stuckReported = true;
      const queued = loadJson(STORAGE_PENDING_PROFILE_LEAD_KEY, null);
      if (queued?.id === rec.id) saveJson(STORAGE_PENDING_PROFILE_LEAD_KEY, { ...queued, stuckReported: true });
    }
  } catch { /* reported on a later try */ }
}

// A lead that could not be sent last time is sent again when the founder is back on the practice page.
export async function flushPendingProfileLead() {
  const queued = loadJson(STORAGE_PENDING_PROFILE_LEAD_KEY, null);
  if (!queued?.profile || !profileComplete(queued.profile)) return null;
  if (!queued.id) return syncProfileCapture(queued.profile, queued.consent || newConsent());
  await prepareLeadSession();
  return sendRecord(queued);
}

// The sentence under the profile form for each outcome. Says what is true: received, or kept here.
export function describeCaptureStatus(status = {}) {
  if (status.ok) return status.reviewPending ? 'We received your details. West Peek will review them. You can carry on.' : 'Profile saved to West Peek Network OS. West Peek receives your pitch answers only if you choose to share.';
  if (status.rejected) return `We could not save your profile. Please check your ${(status.fix || []).join(', ')} and submit again.`;
  return 'Your details are saved in this browser and have not reached West Peek yet. You can carry on; they are sent again automatically when you next open Pitch Lab.';
}

function loadJson(key, fallback = null) {
  try { const parsed = JSON.parse(localStorage.getItem(key) || 'null'); return parsed && typeof parsed === 'object' ? parsed : fallback; } catch { return fallback; }
}
function saveJson(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } }
function saveProfileCaptureStatus(status) { saveJson(STORAGE_PROFILE_CAPTURE_STATUS_KEY, status); }
function profileComplete(profile = {}) { return String(profile.name || '').trim().length >= 2 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(profile.email || '').trim()) && String(profile.companyName || '').trim().length >= 2; }
