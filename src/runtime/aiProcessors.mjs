// The ONE list of outside AI companies Pitch Lab sends founder text to. Every page that names them
// (the /privacy section, the footer, the trust notes, the "Before you generate" notice) renders from here.
// A domain test (tests/domain/ai-processors-contracts.mjs) scans functions/ and src/server for provider
// hosts and *_API_KEY names and fails when one is missing from this file, or listed here but not in code.
// Written 23 Dec 2026 from the code on main. Paid video is off by default (AVATAR_PAID_VIDEO_ENABLED, PR #32), so
// every sentence names the video companies only "when video recaps are switched on" (walk 23 Dec 2026).

// stage: 'card' = the founder's pitch answers go there; 'recap' = only the short generated summary script goes there.
export const AI_PROCESSORS = [
  { id: 'gemini', name: 'Google Gemini', stage: 'card', job: 'writes your Founder Story Card (first choice)', hosts: ['generativelanguage.googleapis.com'], envKeys: ['GEMINI_API_KEY'], termsLabel: 'Google Gemini API terms', termsUrl: 'https://ai.google.dev/gemini-api/terms' },
  { id: 'openai', name: 'OpenAI', stage: 'card', job: 'writes your Founder Story Card if Gemini is unavailable', hosts: ['api.openai.com'], envKeys: ['OPENAI_API_KEY'], termsLabel: 'OpenAI terms and policies', termsUrl: 'https://openai.com/policies/' },
  { id: 'fish', name: 'Fish Audio', stage: 'recap', job: 'speaks the short summary aloud in Scooter\u2019s voice (first choice)', hosts: ['api.fish.audio'], envKeys: ['FISH_API_KEY', 'FISH_AUDIO_API_KEY'], termsLabel: 'Fish Audio terms of service', termsUrl: 'https://fish.audio/terms/' },
  { id: 'elevenlabs', name: 'ElevenLabs', stage: 'recap', job: 'speaks the short summary aloud if Fish Audio is unavailable', hosts: ['api.elevenlabs.io'], envKeys: ['ELEVENLABS_API_KEY'], termsLabel: 'ElevenLabs terms of service', termsUrl: 'https://elevenlabs.io/terms-of-use' },
  { id: 'did', name: 'D-ID', stage: 'recap', job: 'makes Scooter\u2019s video recap (first choice)', hosts: ['api.d-id.com'], envKeys: ['DID_API_KEY'], termsLabel: 'D-ID privacy policy', termsUrl: 'https://www.d-id.com/privacy-policy/' },
  { id: 'heygen', name: 'HeyGen', stage: 'recap', job: 'makes Scooter\u2019s video recap if D-ID is unavailable', hosts: ['api.heygen.com'], envKeys: ['HEYGEN_API_KEY'], termsLabel: 'HeyGen terms of service', termsUrl: 'https://www.heygen.com/terms' },
  // MakeUGC is called through a base URL set in the server settings (MAKEUGC_API_BASE_URL), so no host is written in code.
  { id: 'makeugc', name: 'MakeUGC', stage: 'recap', job: 'makes Scooter\u2019s video recap when it is switched on', hosts: [], envKeys: ['MAKEUGC_API_KEY'], termsLabel: 'MakeUGC terms of service', termsUrl: 'https://makeugc.ai/terms-of-service' }
];

// Hosts the server calls that are NOT AI services and never receive founder pitch text.
export const NON_AI_HOSTS = {
  'challenges.cloudflare.com': 'Cloudflare Turnstile (bot check)',
  'api.resend.com': 'Resend (a stuck-form alert to West Peek staff)',
  'forms-mailer.internal': 'internal mail relay',
  'developers.cloudflare.com': 'a documentation link in a code comment'
};
export const NON_AI_ENV_KEYS = ['EMAIL_API_KEY'];

const names = (list) => list.map((p) => p.name);
const joinPlain = (arr) => (arr.length < 2 ? arr.join('') : `${arr.slice(0, -1).join(', ')} and ${arr[arr.length - 1]}`);
export const CARD_PROCESSORS = AI_PROCESSORS.filter((p) => p.stage === 'card');
export const RECAP_PROCESSORS = AI_PROCESSORS.filter((p) => p.stage === 'recap');
export const ALL_PROCESSOR_NAMES = joinPlain(names(AI_PROCESSORS));
export const CARD_PROCESSOR_NAMES = joinPlain(names(CARD_PROCESSORS));
export const VOICE_PROCESSOR_NAMES = joinPlain(names(AI_PROCESSORS.filter((p) => ['fish', 'elevenlabs'].includes(p.id))));
export const VIDEO_PROCESSOR_NAMES = joinPlain(names(AI_PROCESSORS.filter((p) => ['did', 'heygen', 'makeugc'].includes(p.id))));

// One sentence, used by the footer, the trust notes and the notice before Generate.
export const PROCESSOR_SENTENCE = `To write your Story Card, your answers are sent to outside AI services (${CARD_PROCESSOR_NAMES}); a short summary then goes to ${VOICE_PROCESSOR_NAMES} (voice) (and, only when video recaps are switched on, to ${VIDEO_PROCESSOR_NAMES} for video) for Scooter\u2019s spoken recap. Some of these companies may keep it and use it to train their models under their own terms.`;
