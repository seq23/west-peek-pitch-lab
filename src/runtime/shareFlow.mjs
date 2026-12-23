import { normalizeDisplayValue } from './normalizeDisplayValue.mjs';
import { DISCLOSURE_COPY, DISCLAIMER_ACKNOWLEDGEMENTS } from './disclaimerModel.mjs';
import { prepareLeadSession, postLead } from './leadSession.mjs';

const aiCardKey = 'west-peek-pitch-lab.phase4.ai-story-card.v1';
const profileKey = 'west-peek-pitch-lab.founder-profile.v1';
const deckKey = 'west-peek-pitch-lab.deck-context.v1';
const shareStatusKey = 'west-peek-pitch-lab.phase7.share-status.v1';
const profileCaptureStatusKey = 'west-peek-pitch-lab.profile-capture-status.v1';
const rehearsalTakesKey = 'west-peek-pitch-lab.practice-out-loud.takes.v2';
const selectedRehearsalKey = 'west-peek-pitch-lab.practice-out-loud.selected.v2';

function escapeHtml(value) { return normalizeDisplayValue(value, { maxLength: 2000 }).summary.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\"','&quot;').replaceAll("'",'&#039;'); }
function readJson(key, fallback=null) { try { const parsed = JSON.parse(localStorage.getItem(key) || 'null'); return parsed || fallback; } catch { return fallback; } }
function readAiStoryCard() { const parsed = readJson(aiCardKey); return parsed?.storyCard ? parsed.storyCard : null; }
function readProfile() { return readJson(profileKey, {}); }
function readDeck() { return readJson(deckKey, { deck_provided: false }); }
function readProfileCaptureStatus() { return readJson(profileCaptureStatusKey, {}); }
function readSelectedRehearsal() {
  const selected = readJson(selectedRehearsalKey, null);
  if (!selected?.id) return null;
  const takes = readJson(rehearsalTakesKey, { takes: [] }).takes || [];
  const take = takes.find((item) => item.id === selected.id);
  if (!take) return null;
  return { ...take, selectedWithConsent: selected.selectedWithConsent === true, selectedAt: selected.selectedAt, consentedAt: selected.consentedAt || null };
}
function profileComplete(profile={}) { return String(profile.name||'').trim().length>=2 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(profile.email||'').trim()) && String(profile.companyName||'').trim().length>=2; }

function renderPacketPreview(card, profile, deck, rehearsal) {
  const rehearsalCopy = rehearsal?.id
    ? `Best take selected: ${escapeHtml(rehearsal.createdAtLabel || 'Recorded locally')}. Transcript saved: ${rehearsal.transcript ? 'Yes' : 'No'}. Packet inclusion consent: ${rehearsal.selectedWithConsent ? 'Yes' : 'No'}.`
    : 'No rehearsal take selected. You can still share the Founder Story Card without camera practice.';
  return `<div class="story-card-grid founder-story-packet"><article class="story-card-section"><h3>Founder</h3><p>${escapeHtml(profile.name)} · ${escapeHtml(profile.email)} · ${escapeHtml(profile.companyName)}</p><p>${escapeHtml(profile.website || 'Website not provided')}</p></article><article class="story-card-section"><h3>One-line pitch</h3><p>${escapeHtml(card.oneLinePitch)}</p></article><article class="story-card-section"><h3>Company summary</h3><p>${escapeHtml(card.companySummary)}</p></article><article class="story-card-section"><h3>Proof / traction</h3><p>${escapeHtml(card.proofTraction)}</p></article><article class="story-card-section"><h3>Relationship routing notes</h3><p>${escapeHtml(card.suggestedNextRelationships || card.nextSteps)}</p></article><article class="story-card-section"><h3>Deck context</h3><p>Deck provided: ${deck?.deck_provided ? 'Yes' : 'No'}. Deck file is not included unless separately consented.</p></article><article class="story-card-section"><h3>Practice Out Loud</h3><p>${rehearsalCopy}</p></article></div>`;
}

function renderShareForm(root, card) {
  const profile = readProfile();
  const deck = readDeck();
  const profileCapture = readProfileCaptureStatus();
  const rehearsal = readSelectedRehearsal();
  if (!profileComplete(profile)) {
    root.innerHTML = `<div class="boundary-card"><h2>Start with your founder profile.</h2><div class="next-step-card attention-ready"><strong>Next:</strong> go to Practice, enter the minimal founder profile, then answer Scooter’s prompts.</div><p>${escapeHtml(DISCLOSURE_COPY.profileGate)}</p><a class="button primary attention-ready" href="/practice">Go to practice</a></div>`;
    return;
  }
  if (!card) {
    root.innerHTML = `<div class="boundary-card"><h2>Create your AI-enhanced Founder Story Card first.</h2><div class="next-step-card attention-ready"><strong>Next:</strong> create the AI Pitch Story Card. Text appears first; Scooter’s talking summary follows as the coaching moment.</div><p>Sharing with West Peek requires the completed AI Pitch Story Card. No placeholder submission is allowed.</p><a class="button primary attention-ready" href="/story-card">Review Founder Story Card</a></div>`;
    return;
  }
  root.innerHTML = `<form data-share-form class="share-form" novalidate><div class="boundary-card"><h2>Share your Founder Story Card with West Peek?</h2><div class="next-step-card attention-ready"><strong>Next:</strong> check the Story Card preview, tick the consent box, then submit only if the story is ready to be seen by West Peek.</div><p>Share your Founder Story Card with West Peek so we can understand what you’re building and consider whether there’s a useful relationship, next step, or fit within the network. No guarantees — and you can always update your story and come back later.</p><p class="phase-note">${escapeHtml(DISCLOSURE_COPY.shareConsent)}</p></div>${renderPacketPreview(card, profile, deck, rehearsal)}<label class="checkbox-row"><input name="shareWithWestPeek" type="checkbox" required /> ${escapeHtml(DISCLOSURE_COPY.shareConsent)}</label><label class="checkbox-row"><input name="includeDeckFile" type="checkbox" /> Include my uploaded deck file with my Founder Story Card, if upload storage is enabled later.</label><label class="checkbox-row"><input name="includePracticeVideo" type="checkbox" ${rehearsal?.selectedWithConsent ? 'checked' : ''} ${rehearsal?.id ? '' : 'disabled'} /> Include my selected Practice Out Loud take transcript/status with my Founder Story Card. The video file remains local until upload storage is enabled.</label><div class="actions"><button class="button primary attention-ready" type="submit" title="Submit only after reviewing the Story Card and consent language.">Share my Founder Story Card with West Peek</button></div><p class="field-error" data-share-error hidden></p><div data-share-result></div></form>`;
  const form = root.querySelector('[data-share-form]'); prepareLeadSession(form); const error = root.querySelector('[data-share-error]'); const result = root.querySelector('[data-share-result]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault(); error.hidden = true; result.innerHTML = '';
    const data = new FormData(form);
    const payload = {
      founder: profile,
      consent: {
        shareWithWestPeek: data.get('shareWithWestPeek') === 'on',
        includeDeckFile: data.get('includeDeckFile') === 'on',
        includePracticeVideo: data.get('includePracticeVideo') === 'on',
        consentVersion: 'pitch-lab-share-v1',
        consentedAt: new Date().toISOString(),
        disclaimersAcknowledged: DISCLAIMER_ACKNOWLEDGEMENTS
      },
      storyCard: card,
      deckContext: deck,
      profileCapture,
      practiceRehearsal: rehearsal && data.get('includePracticeVideo') === 'on' ? {
        selected_take_id: rehearsal.id,
        selected_at: rehearsal.selectedAt || '',
        recorded_at: rehearsal.createdAt || '',
        duration_seconds: rehearsal.durationSeconds || 0,
        transcript: rehearsal.transcript || '',
        local_video_only: true,
        upload_storage_enabled: false
      } : null,
      aiPersona: 'AI Scooter'
    };
    if (!payload.consent.shareWithWestPeek) { error.textContent = 'Consent is required before sharing with West Peek.'; error.hidden = false; return; }
    result.innerHTML = '<p class="phase-note">Submitting Founder Story Card to West Peek for review…</p>';
    try {
      const response = await postLead('/api/pitch/share', payload);
      const body = await response.json();
      if(!response.ok || body.ok !== true) { result.innerHTML = `<div class="boundary-card"><h3>Submission was not completed.</h3><p>${escapeHtml(body.message || body.error_code || 'The sharing service is unavailable right now.')}</p><p>Your Founder Story Card is still available to copy. Nothing was shared.</p></div>`; return; }
      const status = { ok:true, reviewStatus: body.review_status || 'pending_network_review', contactCreated: body.contact_created === true, intakeId: body.intake_id || '', profileId: body.profile_id || profileCapture.profileId || '', linkedProfileIntakeId: body.linked_profile_intake_id || profileCapture.intakeId || '', databaseWriteStatus: body.database_write_status || 'stored', submittedAt: new Date().toISOString() };
      localStorage.setItem(shareStatusKey, JSON.stringify(status));
      result.innerHTML = `<div class="boundary-card"><h3>Founder Story Card shared with West Peek for network review.</h3><p>Intake status: ${escapeHtml(status.reviewStatus)}. Contact created: ${status.contactCreated ? 'Unexpected' : 'No'}.</p><p>This does not guarantee funding, investment review, a response, a meeting, an intro, acceptance, follow-up, or personal Scooter review.</p><a class="button primary" href="/thank-you">Continue</a></div>`;
    } catch { result.innerHTML = '<div class="boundary-card"><h3>Submission was not completed.</h3><p>The sharing service is unavailable right now. No submitted state was recorded.</p></div>'; }
  });
}

export function hydrateThankYouStatus() {
  const root = document.querySelector('[data-thank-you-status]'); if(!root) return;
  const status = readJson(shareStatusKey, null);
  if(!status?.ok) { root.innerHTML = `<div class="boundary-card"><h3>No confirmed submission found in this browser.</h3><p>This page only confirms a share after the app receives a confirmed receipt. Your Pitch Story Card may still be available on the Story Card page.</p><a class="button primary" href="/story-card">Return to Founder Story Card</a></div>`; return; }
  root.innerHTML = `<div class="boundary-card"><h3>Your Founder Story Card was shared with West Peek for network review.</h3><p>Status: ${escapeHtml(status.reviewStatus || 'pending_network_review')}.</p><p>Contact created automatically: ${status.contactCreated ? 'Unexpected — please verify.' : 'No'}</p><p>${escapeHtml(DISCLOSURE_COPY.thankYou)}</p><a class="button secondary" href="/story-card">Update and come back later</a></div>`;
}

export function hydrateShareFlow() { const root = document.querySelector('[data-share-boundary]'); if(!root) return; renderShareForm(root, readAiStoryCard()); }

hydrateShareFlow();
hydrateThankYouStatus();
