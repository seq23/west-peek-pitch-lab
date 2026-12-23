import { buildPitchLabNetworkPayload, signPitchLabPayload } from './pitchLabHandoffContract.mjs';
import { buildPitchLabProfileLeadPayload } from './profileLeadContract.mjs';

function enabledFlag(value, fallback = false) {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (!normalized) return fallback;
  return normalized === 'true';
}

function trimTrailingSlash(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

function endpointFromBase(baseUrl, path) {
  const base = trimTrailingSlash(baseUrl);
  return base ? `${base}${path}` : '';
}

function deriveProfileEndpoint(env = {}) {
  const explicit = String(env.NETWORK_OS_PITCH_LAB_PROFILE_ENDPOINT || env.NETWORK_OS_PROFILE_CAPTURE_ENDPOINT || '').trim();
  if (explicit) return explicit;

  const baseDerived = endpointFromBase(env.NETWORK_OS_BASE_URL, '/api/intake/pitch-lab-profile');
  if (baseDerived) return baseDerived;

  const packetEndpoint = String(env.NETWORK_OS_PITCH_LAB_PACKET_ENDPOINT || env.NETWORK_OS_PITCH_LAB_ENDPOINT || env.NETWORK_OS_INTAKE_URL || '').trim();
  if (/\/api\/intake\/pitch-lab\/?$/i.test(packetEndpoint)) {
    return packetEndpoint.replace(/\/api\/intake\/pitch-lab\/?$/i, '/api/intake/pitch-lab-profile');
  }
  return '';
}

export function getNetworkOsConfig(env = {}) {
  const intakeUrl = String(env.NETWORK_OS_PITCH_LAB_PACKET_ENDPOINT || env.NETWORK_OS_PITCH_LAB_ENDPOINT || env.NETWORK_OS_INTAKE_URL || endpointFromBase(env.NETWORK_OS_BASE_URL, '/api/intake/pitch-lab')).trim();
  return {
    enabled: enabledFlag(env.NETWORK_OS_HANDOFF_ENABLED),
    intakeUrl,
    sharedSecret: String(env.NETWORK_OS_SHARED_SECRET || '').trim(),
    timeoutMs: Number(env.NETWORK_OS_TIMEOUT_MS || 15000)
  };
}

export function getNetworkOsProfileConfig(env = {}) {
  const handoffEnabled = enabledFlag(env.NETWORK_OS_HANDOFF_ENABLED);
  return {
    enabled: enabledFlag(env.NETWORK_OS_PROFILE_CAPTURE_ENABLED, handoffEnabled),
    intakeUrl: deriveProfileEndpoint(env),
    sharedSecret: String(env.NETWORK_OS_SHARED_SECRET || '').trim(),
    timeoutMs: Number(env.NETWORK_OS_TIMEOUT_MS || 15000)
  };
}

export async function submitPitchLabProfileLead({ founder, consent, aiPersona = 'AI Scooter' }, env = {}, fetchImpl = fetch) {
  const config = getNetworkOsProfileConfig(env);
  const payloadResult = buildPitchLabProfileLeadPayload({ founder, consent, aiPersona });
  if (!payloadResult.ok) return { ok: false, error_code: 'VALIDATION_FAILED', errors: payloadResult.errors };
  if (!config.enabled) return { ok: false, error_code: 'NETWORK_OS_PROFILE_CAPTURE_DISABLED', message: 'Network OS profile capture is not enabled.' };
  if (!config.intakeUrl) return { ok: false, error_code: 'NETWORK_OS_PROFILE_URL_MISSING', message: 'Network OS profile capture URL is not configured.' };
  if (!config.sharedSecret || config.sharedSecret.length < 16) return { ok: false, error_code: 'NETWORK_OS_SECRET_MISSING', message: 'Network OS shared secret is not configured.' };

  const bodyText = JSON.stringify(payloadResult.payload);
  const submittedAt = payloadResult.payload.submitted_at;
  const signature = await signPitchLabPayload(config.sharedSecret, bodyText, submittedAt);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const response = await fetchImpl(config.intakeUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-pitch-lab-signature': signature,
        'x-pitch-lab-submitted-at': submittedAt
      },
      body: bodyText,
      signal: controller.signal
    });
    const data = await safeJson(response);
    if (!response.ok || data?.ok !== true) {
      return { ok: false, error_code: publicErrorCode(data?.error_code), message: 'Network OS rejected the profile capture.' };
    }
    return {
      ok: true,
      intake_id: data.intake_id,
      profile_id: data.profile_id,
      review_status: data.review_status || 'lead_captured',
      database_write_status: data.database_write_status || 'stored',
      contact_created: data.contact_created === true
    };
  } catch {
    return { ok: false, error_code: 'NETWORK_OS_UNAVAILABLE', message: 'Network OS is unavailable. Profile capture sync is pending.' };
  } finally {
    clearTimeout(timeout);
  }
}

export async function submitPitchLabShare({ founder, storyCard, consent, deckContext = {}, profileCapture = {}, aiPersona = 'AI Scooter' }, env = {}, fetchImpl = fetch) {
  const config = getNetworkOsConfig(env);
  const payloadResult = buildPitchLabNetworkPayload({ founder, storyCard, consent, deckContext, profileCapture, aiPersona });
  if (!payloadResult.ok) return { ok: false, error_code: 'VALIDATION_FAILED', errors: payloadResult.errors };
  if (!config.enabled) return { ok: false, error_code: 'NETWORK_OS_DISABLED', message: 'Network OS sharing is not enabled.' };
  if (!config.intakeUrl) return { ok: false, error_code: 'NETWORK_OS_URL_MISSING', message: 'Network OS intake URL is not configured.' };
  if (!config.sharedSecret || config.sharedSecret.length < 16) return { ok: false, error_code: 'NETWORK_OS_SECRET_MISSING', message: 'Network OS shared secret is not configured.' };

  const bodyText = JSON.stringify(payloadResult.payload);
  const submittedAt = payloadResult.payload.submitted_at;
  const signature = await signPitchLabPayload(config.sharedSecret, bodyText, submittedAt);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const response = await fetchImpl(config.intakeUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-pitch-lab-signature': signature,
        'x-pitch-lab-submitted-at': submittedAt
      },
      body: bodyText,
      signal: controller.signal
    });
    const data = await safeJson(response);
    if (!response.ok || data?.ok !== true) {
      return { ok: false, error_code: publicErrorCode(data?.error_code), message: 'Network OS rejected the intake.' };
    }
    if (data.contact_created === true) return { ok: false, error_code: 'CONTACT_AUTO_CREATE_GUARD', message: 'Network OS reported contact creation; Pitch Lab requires human review first.' };
    return { ok: true, intake_id: data.intake_id, profile_id: data.profile_id, linked_profile_intake_id: data.linked_profile_intake_id, review_status: data.review_status, database_write_status: data.database_write_status, contact_created: data.contact_created === true }; 
  } catch {
    return { ok: false, error_code: 'NETWORK_OS_UNAVAILABLE', message: 'Network OS is unavailable. No submitted state was recorded.' };
  } finally {
    clearTimeout(timeout);
  }
}

// Upstream text (a Google or Network OS error message) is never passed on to the browser: only a short
// upper-case code, or a fixed fallback.
function publicErrorCode(code) {
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{2,59}$/.test(code) ? code : 'NETWORK_OS_REJECTED';
}

async function safeJson(response) {
  try { return await response.json(); } catch { return {}; }
}
