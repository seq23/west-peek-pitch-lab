// Stubs for driving the real functions/practice/index.js handler: a Map-backed KV, the Network OS queue,
// the sheet door and the forms mailer. Replaces globalThis.fetch, so nothing leaves the machine.
const SHEET = 'https://network.example.test/api/intake/site-form';
const QUEUE = 'https://network.example.test/api/intake/pitch-lab';
export const FOUNDER = { name: 'TEST Founder', email: 'test-founder@example.com', companyName: 'TEST Co', website: '', network_opt_in: 'yes' };

export function createPlainFormHarness() {
  const kv = new Map();
  const queue = []; const sheet = []; const mail = [];
  const state = { down: false };
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u !== SHEET && !u.startsWith(QUEUE)) throw new Error(`unexpected call in test: ${u}`);
    if (state.down) return Response.json({ ok: false }, { status: 500 });
    (u === SHEET ? sheet : queue).push(JSON.parse(init.body));
    return Response.json({ ok: true, intake_id: 'i1', profile_id: 'p1', review_status: 'lead_captured', database_write_status: 'stored', contact_created: false });
  };
  const env = {
    PITCH_LAB_LIMITS: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, String(v)); }, delete: async (k) => { kv.delete(k); } },
    WP_NETWORK_OS_INTAKE_URL: SHEET,
    WP_NETWORK_OS_INTAKE_SECRET: 'x'.repeat(32),
    NETWORK_OS_HANDOFF_ENABLED: 'true',
    NETWORK_OS_PITCH_LAB_PACKET_ENDPOINT: QUEUE,
    NETWORK_OS_PROFILE_CAPTURE_ENABLED: 'true',
    NETWORK_OS_PROFILE_CAPTURE_ENDPOINT: `${QUEUE}-profile`,
    NETWORK_OS_SHARED_SECRET: 'q'.repeat(32),
    FORMS_MAILER_SECRET: 'm'.repeat(32),
    FORMS_MAILER: { fetch: async (_url, init) => { mail.push(JSON.parse(init.body)); return Response.json({ ok: true }); } }
  };
  return { env, queue, sheet, mail, state, writes: () => queue.length + sheet.length, reset: () => { kv.clear(); queue.length = 0; sheet.length = 0; mail.length = 0; state.down = false; } };
}
