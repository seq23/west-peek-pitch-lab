import { normalizeDisplayValue } from './normalizeDisplayValue.mjs';
import { createLocalDraftStoryCard } from './storyCard.mjs';
import { copyTextToClipboard, formatStoryCardForClipboard } from './clipboard.mjs';
import { DISCLOSURE_COPY } from './disclaimerModel.mjs';
import { SCOOTER_COMPANION_STATES, SCOOTER_MEDIA_MOMENTS } from './scooterJourneyModel.mjs';
import { SCOOTER_MVP_V1_MEDIA_CONTRACT } from './scooterMediaContract.mjs';
import { getCallWindow } from './callWindow.mjs';
import { unlockAudio, createTalkingStage, base64ToObjectUrl, STILL_URL } from './talkingScooter.mjs';
import { readSavedAiCard, REGENERATE_LABEL } from './savedStoryCard.mjs';

const answersKey = 'west-peek-pitch-lab.phase3.answers.v1';
const aiCardKey = 'west-peek-pitch-lab.phase4.ai-story-card.v1';

// Pitch Lab has no login (owner ruling 2026-11-03). Paid endpoints need a short-lived session token
// the server signs on page load, plus a Cloudflare Turnstile token on the step that starts paid work.
let paidSession = null;
let turnstileWidgetId = null;
async function loadPaidSession(force = false) {
  if (paidSession && !force) return paidSession;
  try {
    const response = await fetch('/api/session', { headers: { accept: 'application/json' } });
    const body = await response.json();
    paidSession = response.ok && body.sessionToken ? body : null;
  } catch { paidSession = null; }
  if (paidSession?.turnstileSiteKey) mountTurnstile(paidSession.turnstileSiteKey);
  return paidSession;
}
function mountTurnstile(siteKey) {
  const slot = document.querySelector('[data-turnstile-slot]');
  if (!slot || turnstileWidgetId !== null || slot.dataset.mounted) return;
  slot.dataset.mounted = 'true';
  const render = () => { turnstileWidgetId = window.turnstile.render(slot, { sitekey: siteKey, appearance: 'interaction-only', action: 'story_card' }); };
  if (window.turnstile) { render(); return; }
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async = true; script.defer = true; script.onload = render;
  document.head.appendChild(script);
}
async function turnstileToken() {
  if (!paidSession?.turnstileSiteKey || !window.turnstile || turnstileWidgetId === null) return '';
  for (let i = 0; i < 20; i += 1) {
    const token = window.turnstile.getResponse(turnstileWidgetId);
    if (token) return token;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return '';
}
function resetTurnstile() { try { if (window.turnstile && turnstileWidgetId !== null) window.turnstile.reset(turnstileWidgetId); } catch {} }
async function paidPost(path, payload, { withTurnstile = false } = {}) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const session = await loadPaidSession(attempt > 0);
    const body = withTurnstile ? { ...payload, turnstileToken: await turnstileToken() } : payload;
    const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pitch-lab-session': session?.sessionToken || '' }, body: JSON.stringify(body) });
    if (withTurnstile) resetTurnstile();
    if (response.status !== 401 || attempt > 0) return response;
  }
}

function escapeHtml(value) { return normalizeDisplayValue(value, { maxLength: 2000 }).summary.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\"','&quot;').replaceAll("'",'&#039;'); }
function readAnswers() { try { return JSON.parse(localStorage.getItem(answersKey) || '{}'); } catch { return {}; } }
function updateScooter(status, script) { const s=document.querySelector('[data-scooter-companion-status]'); const c=document.querySelector('[data-scooter-companion-script]'); if(s) s.textContent=status; if(c&&script) c.textContent=script; }
function renderStoryStrengthSignals(signals=[]) { if(!Array.isArray(signals)||!signals.length) return ''; return `<div class="strength-panel" aria-label="Story Strength Snapshot"><h3>Story Strength Snapshot</h3><p class="phase-note">Qualitative coaching signals only. This is not a funding prediction, investment rating, or West Peek investment decision.</p><div class="strength-grid">${signals.map((item)=>`<article class="strength-item"><h4>${escapeHtml(item.category)}</h4><span>${escapeHtml(item.signal)}</span><p>${escapeHtml(item.guidance)}</p></article>`).join('')}</div></div>`; }

function deriveFinalSummary(result) {
  const card = result.storyCard || {};
  const strongest = card.founderEdge || 'the founder edge';
  const gap = card.biggestStoryGap || result.critique?.needsStrongerProof || 'proof and specificity';
  return `Here’s what I’m hearing. The strongest part of your story is ${strongest}. The biggest gap is ${gap}. Before you share this, add one concrete proof point so the story is easier to believe.`.slice(0, 520);
}

function renderAiCard(result) {
  const card = result.storyCard;
  const finalSummary = result.finalScooterSummary?.script || deriveFinalSummary(result);
  const rows = [
    ['One-line pitch', card.oneLinePitch], ['Company summary', card.companySummary], ['Customer', card.customer], ['Problem', card.problem], ['Solution', card.solution], ['Proof / traction', card.proofTraction], ['Founder edge', card.founderEdge], ['Why now', card.whyNow], ['Biggest story gap', card.biggestStoryGap], ['Biggest objection', card.biggestObjection], ['Suggested next relationships', card.suggestedNextRelationships], ['Next steps', card.nextSteps]
  ];
  return `<div class="card-status" data-ai-enhanced="true">AI-enhanced Founder Story Card · text ready</div><p class="phase-note">${escapeHtml(result.disclosure || DISCLOSURE_COPY.storyCard)}</p>${renderStoryStrengthSignals(result.storyStrengthSignals)}<div class="ai-scooter-final-summary" data-final-scooter-summary><h3>AI Scooter final summary</h3><p>${escapeHtml(finalSummary)}</p><p class="phase-note">Your written story is ready now. Scooter’s talking summary follows without blocking the card.</p></div><div data-avatar-lane class="boundary-card media-runway-card"><h3>AI Scooter final talking summary</h3><div class="talking-scooter" data-talking-stage hidden></div><p data-avatar-status aria-live="polite">Text coaching is ready. Scooter’s short personalized media summary is preparing as the non-blocking coaching moment.</p></div><div class="actions"><button type="button" class="button secondary" data-copy-ai-card>Copy Founder Story Card</button><span class="copy-status" data-ai-copy-status></span></div><div class="critique-panel"><h3>AI Scooter critique</h3><ul><li><strong>Clear:</strong> ${escapeHtml(result.critique.whatIsClear)}</li><li><strong>Confusing:</strong> ${escapeHtml(result.critique.whatIsConfusing)}</li><li><strong>Generic:</strong> ${escapeHtml(result.critique.whatSoundsGeneric)}</li><li><strong>Proof:</strong> ${escapeHtml(result.critique.needsStrongerProof)}</li><li><strong>Likely objection:</strong> ${escapeHtml(result.critique.likelyObjection)}</li><li><strong>Better story angle:</strong> ${escapeHtml(result.critique.betterStoryAngle)}</li><li><strong>Next question:</strong> ${escapeHtml(result.critique.suggestedNextQuestion)}</li></ul></div><div class="story-card-grid">${rows.map(([label,value])=>`<article class="story-card-section"><h3>${escapeHtml(label)}</h3><p>${escapeHtml(value)}</p></article>`).join('')}</div>`;
}

const VOICE_OFF = 'Scooter’s voice is unavailable right now, so he can’t speak your summary. The written feedback above is complete.';
const VOICE_ON_NOTE = 'This is an AI voice cloned from Scooter’s approved sample, speaking over his photo. The words are the written summary above.';

async function postJson(path, scriptId) {
  const response = await paidPost(path, { scriptId });
  let body = {};
  try { body = await response.json(); } catch { body = {}; }
  return { response, body };
}

// Plays what the server found, in order: a clip Scooter recorded, else his cloned voice over his photo.
// Any failure ends on the written feedback plus one plain line: never another voice, never a fake video.
async function requestAvatarLane(target, scriptId, unlocked) {
  const status = target.querySelector('[data-avatar-status]');
  const stage = target.querySelector('[data-talking-stage]');
  if (!status || !stage) return;
  const fail = () => { stage.hidden = true; status.textContent = VOICE_OFF; };
  status.textContent = 'Scooter is getting ready to talk through your summary…';
  try {
    const { response, body } = await postJson('/api/avatar/render', scriptId);
    const call = getCallWindow(); // the call window plays the verdict; the canvas below is only for when no loop loaded
    const inCall = Boolean(call && call.hasLoops());
    if (body.route === 'recorded' && body.clipUrl && inCall) {
      stage.hidden = true; call.root.scrollIntoView({ block: 'center', behavior: 'auto' });
      const result = await call.play({ kind: 'verdict', clipUrl: body.clipUrl });
      if (result === 'failed') return fail();
      status.textContent = result === 'needs_press' ? 'Press Hear Scooter in the call window to play his reply.' : 'Scooter recorded this reply himself.';
      return;
    }
    if (body.route === 'voice-still' && inCall) {
      const voice = await postJson('/api/voice/render', scriptId);
      if (!voice.response.ok || !voice.body.voiceReady || !(voice.body.audioUrl || voice.body.audioBase64)) return fail();
      stage.hidden = true; call.root.scrollIntoView({ block: 'center', behavior: 'auto' });
      const src = voice.body.audioUrl || base64ToObjectUrl(voice.body.audioBase64, voice.body.audioContentType || 'audio/mpeg');
      unlocked.audio.onended = null; unlocked.audio.src = src;
      const result = await call.play({ kind: 'verdict', audio: unlocked.audio, ctx: unlocked.ctx });
      if (result === 'failed') return fail();
      status.textContent = result === 'needs_press' ? 'Press Hear Scooter in the call window. ' + VOICE_ON_NOTE : VOICE_ON_NOTE;
      return;
    }
    if (body.route === 'recorded' && body.clipUrl) {
      stage.hidden = false;
      stage.innerHTML = '<video class="talking-scooter-video" controls playsinline preload="auto" data-talking-video></video>';
      stage.scrollIntoView({ block: 'center', behavior: 'auto' });
      const video = stage.querySelector('video'); video.poster = STILL_URL; video.src = body.clipUrl;
      video.addEventListener('error', fail, { once: true });
      status.textContent = 'Scooter recorded this reply himself.';
      try { await video.play(); } catch { /* the controls stay: a press plays it */ }
      return;
    }
    if (body.route === 'voice-still') {
      const voice = await postJson('/api/voice/render', scriptId);
      if (!voice.response.ok || !voice.body.voiceReady || !(voice.body.audioUrl || voice.body.audioBase64)) return fail();
      stage.hidden = false;
      const talker = createTalkingStage(stage, unlocked);
      stage.scrollIntoView({ block: 'center', behavior: 'auto' }); // the founder pressed far above: bring his face to them
      const src = voice.body.audioUrl || base64ToObjectUrl(voice.body.audioBase64, voice.body.audioContentType || 'audio/mpeg');
      const result = await talker.speak(src, { onEnded: () => { status.textContent = VOICE_ON_NOTE; } });
      if (result === 'failed') { talker.destroy(); return fail(); }
      status.textContent = result === 'needs_press' ? 'Press play to hear Scooter. ' + VOICE_ON_NOTE : VOICE_ON_NOTE;
      return;
    }
    if (response.status === 202 || body.status === 'avatar_render_queued') { status.textContent = 'Scooter’s talking video is being made. The written feedback is ready now.'; stage.hidden = true; return; }
    fail();
  } catch { fail(); }
}

export function attachAiStoryCardControls() {
  const target = document.querySelector('[data-ai-story-card-root]'); const button = document.querySelector('[data-generate-ai-card]'); if(!target||!button) return;
  const wireCopy = (data) => target.querySelector('[data-copy-ai-card]')?.addEventListener('click', async () => { const copy = await copyTextToClipboard(formatStoryCardForClipboard(data.storyCard, { title:'Founder Story Card', storyStrengthSignals:data.storyStrengthSignals || [] })); const status=target.querySelector('[data-ai-copy-status]'); if(status) status.textContent = copy.ok ? 'Copied.' : copy.reason; });
  // "Continue to sharing" sits after the critique and only appears once there is a card to share.
  const showContinue = () => document.querySelector('[data-continue-to-sharing]')?.removeAttribute('hidden');
  // A founder who comes back keeps the card she already has. A damaged or old-shape value is "no saved card".
  const saved = readSavedAiCard(localStorage);
  if (saved) {
    target.innerHTML = renderAiCard(saved);
    target.querySelector('[data-avatar-lane]')?.remove(); // no talking-summary job is running for a card restored from this browser
    target.querySelector('[data-final-scooter-summary] .phase-note')?.remove();
    wireCopy(saved);
    button.textContent = REGENERATE_LABEL;
    showContinue();
  }
  button.addEventListener('click', async () => {
    const unlocked = unlockAudio(); // inside the press, or iOS Safari will not let Scooter speak later
    if (button.disabled) return;
    const answers = readAnswers(); const localCard = createLocalDraftStoryCard(answers);
    if (localCard.validation && !localCard.validation.ok) { target.innerHTML = `<div class="boundary-card"><h3>Finish the local practice flow first.</h3><p>AI generation requires all required founder answers to pass validation. The final context prompt is optional.</p></div>`; return; }
    button.disabled = true; button.setAttribute('aria-busy', 'true'); // one request at a time; the finally below re-enables it so a failed call can be retried
    updateScooter(SCOOTER_COMPANION_STATES.story_reviewing, 'AI Scooter is sharpening your story. Your written card appears first.');
    target.innerHTML = '<p class="phase-note">AI Scooter is sharpening your story…</p>';
    try {
      const response = await paidPost('/api/pitch/story-card', { answers }, { withTurnstile: true });
      const data = await response.json();
      if(!response.ok || data.status === 'ai_unavailable') { target.innerHTML = `<div class="boundary-card"><h3>AI coaching is unavailable.</h3><p>${escapeHtml(data.reason || 'Provider is unavailable or not configured.')}</p><p>No fake AI output was generated.</p></div>`; updateScooter(SCOOTER_COMPANION_STATES.final_video_unavailable, 'AI coaching is unavailable. No fake output was generated.'); return; }
      const finalScript = data.finalScooterSummary?.script || deriveFinalSummary(data);
      const scriptId = data.finalScooterSummary?.scriptId || '';
      data.finalScooterSummary = { script: finalScript, scriptId, moment: SCOOTER_MEDIA_MOMENTS.final_summary_dynamic.label, comfortRangeWords: SCOOTER_MVP_V1_MEDIA_CONTRACT.scriptGuidance.final_summary.comfortRangeWords, reviewAboveWords: SCOOTER_MVP_V1_MEDIA_CONTRACT.scriptGuidance.final_summary.reviewAboveWords };
      localStorage.setItem(aiCardKey, JSON.stringify(data));
      target.innerHTML = renderAiCard(data);
      updateScooter(SCOOTER_COMPANION_STATES.story_text_ready, finalScript);
      wireCopy(data);
      button.textContent = REGENERATE_LABEL;
      showContinue();
      if (scriptId) requestAvatarLane(target, scriptId, unlocked);
    } catch { target.innerHTML = '<div class="boundary-card"><h3>AI coaching is unavailable.</h3><p>The request failed safely. No fake AI output was generated.</p></div>'; updateScooter(SCOOTER_COMPANION_STATES.final_video_unavailable, 'The request failed safely. No fake AI output was generated.'); }
    finally { button.disabled = false; button.removeAttribute('aria-busy'); }
  });
}

attachAiStoryCardControls();
if (document.querySelector('[data-generate-ai-card]')) loadPaidSession();
