import { MOMENT_FOR_ROUTE, LOOP_BASE } from '../runtime/callWindow.mjs';
import { getScooterMomentForRoute, SCOOTER_COMPANION_STATES, SCOOTER_MEDIA_MOMENTS } from '../runtime/scooterJourneyModel.mjs';

const ROUTE_STATUS = {
  '/': SCOOTER_COMPANION_STATES.welcome_ready,
  '/practice': SCOOTER_COMPANION_STATES.profile_gate_ready,
  '/story-card': SCOOTER_COMPANION_STATES.story_reviewing,
  '/share': SCOOTER_COMPANION_STATES.share_decision,
  '/thank-you': SCOOTER_COMPANION_STATES.update_later
};

function escapeAttribute(value = '') {
  return String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function renderScooterStage(route, { lobby = false } = {}) {
  const moment = getScooterMomentForRoute(route);
  const status = ROUTE_STATUS[route] || SCOOTER_COMPANION_STATES.welcome_ready;
  const titleId = `scooter-stage-title-${route.replaceAll('/', '') || 'home'}`;
  const requiredSpeakingMoment = [SCOOTER_MEDIA_MOMENTS.welcome_cached.label, SCOOTER_MEDIA_MOMENTS.final_summary_dynamic.label, SCOOTER_MEDIA_MOMENTS.share_close_cached.label].includes(moment.label);
  const pip = lobby ? '' : `
          <div class="pip-controls" data-pip-controls>
            <button class="pip-btn pip-expand" type="button" data-pip="expand" aria-label="Expand Scooter" title="Expand"><span aria-hidden="true">\u2922</span></button>
            <button class="pip-btn pip-close" type="button" data-pip="close" aria-label="Close Scooter" title="Close"><span aria-hidden="true">\u2715</span></button>
            <button class="pip-btn pip-mute" type="button" data-pip="mute" aria-label="Mute Scooter" aria-pressed="false" title="Mute"><span aria-hidden="true">\u{1F50A}</span></button>
            <button class="pip-btn pip-greet" type="button" data-pip="greet" aria-label="Greet me" title="Greet me"><span aria-hidden="true">\u{1F44B}</span></button>
          </div>`;
  const bubble = lobby ? '' : `
      <div class="pip-bubble" data-pip-bubble role="status" aria-live="polite" hidden><p data-pip-bubble-text></p><button class="pip-dismiss" type="button" data-pip="dismiss" aria-label="Dismiss message"><span aria-hidden="true">\u2715</span></button></div>
      <button class="pip-reopen" type="button" data-pip="reopen" hidden>Call Scooter</button>`;
  return `
    <section class="scooter-stage avatar-card ${lobby ? 'scooter-stage-lobby' : 'scooter-stage-session'}" data-scooter-stage${lobby ? '' : ' data-corner="br"'} data-scooter-companion data-scooter-moment="${escapeAttribute(moment.label)}" data-media-kind="${escapeAttribute(moment.kind)}" aria-labelledby="${titleId}">
      <div class="scooter-stage-visual">
        <div class="call-window" data-call-window data-call-state="listening" data-call-moment-name="${MOMENT_FOR_ROUTE[route] || ''}">
          <img class="scooter-stage-photo avatar-photo call-photo" src="${moment.posterPath}" alt="AI Scooter" loading="eager" />
          <video class="call-video call-listen" data-call-listen muted loop playsinline autoplay preload="auto" poster="${LOOP_BASE}/poster.jpg" aria-hidden="true"><source src="${LOOP_BASE}/listen.mp4" type="video/mp4"><source src="${LOOP_BASE}/listen.webm" type="video/webm"></video>
          <video class="call-video call-moment" data-call-moment-video playsinline preload="none" aria-hidden="true"></video>
          <button class="call-hear" type="button" data-call-hear hidden>Hear Scooter</button>
          <span class="call-ai-badge" data-call-ai-badge aria-hidden="true">AI</span>
        </div>${pip}
        <div class="scooter-stage-presence">
          <span class="presence-dot" aria-hidden="true"></span>
          <span>AI Scooter</span>
          <span class="presence-kind">&middot; AI pitch coach</span>
          <span class="presence-state" data-scooter-companion-status>${status}</span>
        </div>
      </div>
      <div class="scooter-stage-content">
        <div class="scooter-stage-kicker"><span>Coaching room</span> <span>${escapeAttribute(moment.label)}</span></div>
        <h2 id="${titleId}">Make the story easier to repeat.</h2>
        <p class="scooter-transcript" data-scooter-companion-script>${moment.script}</p>
        <p class="scooter-boundary">AI Scooter is an AI pitch-practice coach—not a live human reviewer or investment committee.</p>
        ${requiredSpeakingMoment ? '<span class="contract-anchor" data-required-speaking-moment>Required talking Scooter moment</span>' : ''}
        ${lobby ? '' : '<div class="stage-actions"><button class="stage-toggle" type="button" data-scooter-stage-toggle aria-expanded="true">Minimize Scooter</button><button class="stage-toggle greet-button" type="button" data-pip="greet">Greet me</button></div>'}
      </div>${bubble}
    </section>`;
}

export function renderSessionFrame({ route, eyebrow, title, description, progress, content }) {
  return `
    <section class="session-shell" data-session-shell data-session-route="${route}">
      ${renderScooterStage(route)}
      <div class="session-context-bar" aria-label="Session context">
        <div><span class="eyebrow">${eyebrow}</span><h1>${title}</h1></div>
        <div class="session-context-meta"><span>${progress}</span><span>Shared with West Peek only if you choose</span></div>
        <p>${description}</p>
      </div>
      ${content}
    </section>`;
}
