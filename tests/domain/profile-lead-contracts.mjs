import { profileFormHtml } from '../../src/runtime/profileFormMarkup.mjs';
import assert from 'node:assert/strict';
import { buildPitchLabProfileLeadPayload } from '../../src/server/network/profileLeadContract.mjs';
import { buildPitchLabNetworkPayload } from '../../src/server/network/pitchLabHandoffContract.mjs';
import { getNetworkOsConfig, getNetworkOsProfileConfig, submitPitchLabProfileLead } from '../../src/server/network/networkOsClient.mjs';
import { readFileSync } from 'node:fs';

const founder = { name: 'Gauntlet Founder', email: 'Gauntlet@Example.com', companyName: 'Gauntlet Co', website: 'https://example.com' };
const profileConsent = { profileCaptureNoticeShown: true, consentVersion: 'pitch-lab-profile-v1', consentedAt: new Date().toISOString(), disclaimersAcknowledged: { ai_disclosure: true, answers_private_until_share: true, no_guaranteed_follow_up: true, network_review_only: true } };
const lead = buildPitchLabProfileLeadPayload({ founder, consent: profileConsent });
assert.equal(lead.ok, true);
assert.equal(lead.payload.capture_type, 'founder_profile_lead');
assert.equal(lead.payload.trigger_intent, 'relationship_routing');
assert.equal(lead.payload.execution_allowed, false);
assert.equal(lead.payload.follow_up_guaranteed, false);
assert.equal(lead.payload.founder.email, 'gauntlet@example.com');
assert.equal(JSON.stringify(lead.payload).includes('one_liner'), false, 'profile lead must not contain pitch answers');

const storyCard = { oneLinePitch:'A tool that helps founders practice clearer pitches.', companySummary:'Gauntlet Co helps founders turn rough notes into clear story packets.', customer:'Early founders with messy pitch notes.', problem:'Founders ramble and miss proof.', solution:'Guided AI Scooter coaching.', proofTraction:'Three pilot founders completed the practice flow.', founderEdge:'The team understands founder storytelling and relationship routing.', whyNow:'AI coaching makes lightweight practice easier.', biggestStoryGap:'Proof needs to be specific.', biggestObjection:'Is this just another chatbot?', suggestedNextRelationships:'Founder mentors and operator reviewers.', nextSteps:'Sharpen proof and rehearse.' };
const shareConsent = { shareWithWestPeek: true, consentVersion: 'pitch-lab-share-v1', consentedAt: new Date().toISOString(), disclaimersAcknowledged: { ai_disclosure: true, no_investment_advice: true, no_guaranteed_follow_up: true, network_review_only: true } };
const packet = buildPitchLabNetworkPayload({ founder, storyCard, consent: shareConsent, profileCapture: { intakeId:'intake_profile_123', profileId:'profile_123' } });
assert.equal(packet.ok, true);
assert.equal(packet.payload.capture_type, 'founder_story_packet');
assert.equal(packet.payload.parent_capture_type, 'founder_profile_lead');
assert.equal(packet.payload.append_to_existing_profile, true);
assert.equal(packet.payload.profile_capture_intake_id, 'intake_profile_123');
assert.equal(packet.payload.profile_id, 'profile_123');
assert.equal(packet.payload.trigger_intent, 'relationship_routing');
assert.equal(packet.payload.investment_decision, false);


const derivedFromBase = getNetworkOsProfileConfig({
  NETWORK_OS_HANDOFF_ENABLED: 'true',
  NETWORK_OS_BASE_URL: 'https://network.joinwestpeek.com/',
  NETWORK_OS_SHARED_SECRET: 'local-test-shared-secret-1234'
});
assert.equal(derivedFromBase.enabled, true);
assert.equal(derivedFromBase.intakeUrl, 'https://network.joinwestpeek.com/api/intake/pitch-lab-profile');

const derivedFromPacket = getNetworkOsProfileConfig({
  NETWORK_OS_HANDOFF_ENABLED: 'true',
  NETWORK_OS_PITCH_LAB_ENDPOINT: 'https://network.joinwestpeek.com/api/intake/pitch-lab',
  NETWORK_OS_SHARED_SECRET: 'local-test-shared-secret-1234'
});
assert.equal(derivedFromPacket.intakeUrl, 'https://network.joinwestpeek.com/api/intake/pitch-lab-profile');

const explicitProfile = getNetworkOsProfileConfig({
  NETWORK_OS_HANDOFF_ENABLED: 'false',
  NETWORK_OS_PROFILE_CAPTURE_ENABLED: 'true',
  NETWORK_OS_PITCH_LAB_PROFILE_ENDPOINT: 'https://network.joinwestpeek.com/api/intake/pitch-lab-profile',
  NETWORK_OS_SHARED_SECRET: 'local-test-shared-secret-1234'
});
assert.equal(explicitProfile.enabled, true);

const packetConfig = getNetworkOsConfig({
  NETWORK_OS_HANDOFF_ENABLED: 'true',
  NETWORK_OS_BASE_URL: 'https://network.joinwestpeek.com',
  NETWORK_OS_SHARED_SECRET: 'local-test-shared-secret-1234'
});
assert.equal(packetConfig.intakeUrl, 'https://network.joinwestpeek.com/api/intake/pitch-lab');

let observedProfileUrl = '';
const sentProfile = await submitPitchLabProfileLead({ founder, consent: profileConsent }, {
  NETWORK_OS_HANDOFF_ENABLED: 'true',
  NETWORK_OS_BASE_URL: 'https://network.joinwestpeek.com',
  NETWORK_OS_SHARED_SECRET: 'local-test-shared-secret-1234',
  NETWORK_OS_TIMEOUT_MS: '1000'
}, async (url, request) => {
  observedProfileUrl = url;
  assert.equal(request.method, 'POST');
  assert.ok(request.headers['x-pitch-lab-signature']);
  assert.ok(request.headers['x-pitch-lab-submitted-at']);
  return new Response(JSON.stringify({ ok: true, intake_id: 'intake_profile_test_123', profile_id: 'profile_test_123', review_status: 'lead_captured', database_write_status: 'created_new_profile', contact_created: false }), { status: 200, headers: { 'content-type': 'application/json' } });
});
assert.equal(observedProfileUrl, 'https://network.joinwestpeek.com/api/intake/pitch-lab-profile');
assert.equal(sentProfile.ok, true);
assert.equal(sentProfile.intake_id, 'intake_profile_test_123');
assert.equal(sentProfile.profile_id, 'profile_test_123');
assert.equal(sentProfile.database_write_status, 'created_new_profile');

const practiceFlowSource = readFileSync('src/runtime/practiceFlow.mjs', 'utf8');
assert.ok(practiceFlowSource.includes('dataset.profileSyncState'), 'profile UI must expose synced/pending state.');
// What the founder reads comes from describeCaptureStatus (tested in lead-session-contracts.mjs): the sentence
// confirms West Peek has it only for a received save, and says it is still in this browser otherwise.
const { describeCaptureStatus } = await import('../../src/runtime/profileLeadSync.mjs');
assert.match(describeCaptureStatus({ ok: true }), /saved to West Peek Network OS/i, 'profile UI must confirm remote persistence only after success.');
assert.match(describeCaptureStatus({ ok: false, willRetry: true }), /not reached West Peek yet/i, 'profile UI must disclose remote sync failure without blocking practice.');
assert.ok(practiceFlowSource.includes('describeCaptureStatus('), 'the profile UI must show the sentence for the real outcome.');

// Found by opening the page in a browser: prepareLeadSession() was called but never imported, so the profile
// form threw on render and its submit handler was never attached. Every helper practiceFlow calls is imported.
for (const fn of ['prepareLeadSession', 'syncProfileCapture', 'flushPendingProfileLead', 'describeCaptureStatus']) {
  const body = practiceFlowSource.replace(/^import .*$/gm, '');
  if (new RegExp(`\\b${fn}\\(`).test(body)) assert.match(practiceFlowSource, new RegExp(`^import \\{[^}]*\\b${fn}\\b[^}]*\\} from `, 'm'), `practiceFlow calls ${fn} but does not import it`);
}

// Her ruling 22 Dec 2026: the profile form is method="post", so if the page script ever fails to attach its submit
// handler the browser still POSTs (founder details in the request body) and never falls back to a GET with them in the URL.
for (const scripted of [true, false]) assert.match(profileFormHtml({ scripted }), /<form data-profile-form method="post"[^>]*>/, 'the profile form must declare method="post"');
assert.ok(practiceFlowSource.includes('profileFormHtml({'), 'the page script draws the same shared form');

const registry = JSON.parse(readFileSync('config/env.registry.json', 'utf8'));
const registeredKeys = new Set(registry.variables.map((item) => item.key));
for (const key of ['NETWORK_OS_PITCH_LAB_PACKET_ENDPOINT','NETWORK_OS_PITCH_LAB_PROFILE_ENDPOINT','NETWORK_OS_PROFILE_CAPTURE_ENABLED']) {
  assert.ok(registeredKeys.has(key), `env registry missing ${key}`);
  for (const example of ['.env.example','.env.local.example','.env.preview.example','.env.production.example']) {
    assert.ok(readFileSync(example, 'utf8').includes(`${key}=`), `${example} missing ${key}`);
  }
}

console.log('profile lead contracts passed');

// R-PRV-08 (privacy counsel, 12 Dec 2026): step 1 tells the founder, before they submit, that their details join the founder network and how to leave. Legal safety text, so pinned word for word.
for (const flowSource of [profileFormHtml({ scripted: true }), profileFormHtml()]) {
  const networkNotice = "We add your name, email and company to the West Peek founder network so we can invite you to events and make introductions. Leave any time from any email or at Delete / Update My Info.";
  assert.ok(flowSource.includes(networkNotice), 'step 1 must carry the founder-network notice');
  assert.ok(flowSource.indexOf(networkNotice) < flowSource.indexOf('Continue to your first question'), 'the notice must sit above the submit button');
  assert.equal(flowSource.includes('Basic profile details create the session context'), false, 'the old line that hid the network add is gone');
}
