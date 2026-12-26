// The founder's own yes to "Add me to the West Peek founder network" (her legal call, 23 Dec 2026:
// an unticked box, nobody is added without it). This is the one place that says whether a person may
// be added to the network sheet. Everything that adds a founder asks here first, and every failure
// (no KV, a write that throws, a read that throws, an old copy version) answers "no": never "yes".
//
// What is stored, per person: whether they said yes, when, and which wording they saw. The key is a
// hash of the lower-cased email, so the record holds no address. It lives in the PITCH_LAB_LIMITS KV
// (the only store this site has: https://developers.cloudflare.com/kv/api/).
import { sha256 } from '../security/paidEndpointGuard.mjs';

// Bump this when the checkbox wording (NETWORK_OPT_IN_LABEL in runtime/networkOptIn.mjs) changes. A yes
// given to older wording is not a yes to the new wording, so it stops counting.
import { NETWORK_OPT_IN_VERSION } from '../../runtime/networkOptIn.mjs';
export { NETWORK_OPT_IN_VERSION };

const KEY_PREFIX = 'pl:netconsent:';
const normalise = (email) => String(email || '').trim().toLowerCase();

function kvOf(env) {
  const kv = env?.PITCH_LAB_LIMITS;
  return kv && typeof kv.get === 'function' && typeof kv.put === 'function' ? kv : null;
}
const keyFor = async (email) => `${KEY_PREFIX}${await sha256(normalise(email))}`;

// True only when the request itself carries the explicit yes for the current wording. A forged,
// missing or stale flag is false. `consent` is the allow-listed consent object (sanitizeProfileBody).
export function consentIsExplicit(consent) {
  return consent?.networkOptIn === true && consent?.networkOptInVersion === NETWORK_OPT_IN_VERSION;
}

// Writes the record and reads it back. Returns true only when the record is really there.
export async function recordNetworkConsent(env, email, { at = new Date().toISOString() } = {}) {
  const kv = kvOf(env);
  if (!kv || !normalise(email)) return false;
  try {
    const key = await keyFor(email);
    await kv.put(key, JSON.stringify({ optIn: true, version: NETWORK_OPT_IN_VERSION, at }));
    return await hasNetworkConsent(env, email);
  } catch {
    return false;
  }
}

// The person has now said no (submitted or shared with the box unticked): a stored yes stops counting.
export async function revokeNetworkConsent(env, email, { at = new Date().toISOString() } = {}) {
  if (!normalise(email)) return true;
  const kv = kvOf(env);
  try {
    const key = await keyFor(email);
    // A failed read leaves the prior consent unknown. Attempt the withdrawal anyway.
    const withdrawnOrMissing = await kv.get(key)
      .then((raw) => raw == null || JSON.parse(String(raw))?.optIn === false)
      .catch(() => false);
    if (!withdrawnOrMissing) {
      await kv.put(key, JSON.stringify({ optIn: false, version: NETWORK_OPT_IN_VERSION, at }));
    }
    return true;
  } catch {
    console.error('pitch lab network consent not withdrawn');
    return false;
  }
}

// True only for a stored yes to the current wording. Any failure to read is "no".
export async function hasNetworkConsent(env, email) {
  const kv = kvOf(env);
  if (!kv || !normalise(email)) return false;
  try {
    const raw = await kv.get(await keyFor(email));
    if (!raw) return false;
    const record = JSON.parse(String(raw));
    return record?.optIn === true && record?.version === NETWORK_OPT_IN_VERSION;
  } catch {
    return false;
  }
}
