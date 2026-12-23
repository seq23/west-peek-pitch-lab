import { mountCallWindow } from './callWindow.mjs';
import { setupPip } from './scooterPip.mjs';

const body = document.body;

function setupMobileNavigation() {
  const toggle = document.querySelector('[data-mobile-nav-toggle]');
  const nav = document.querySelector('[data-primary-nav]');
  if (!toggle || !nav) return;
  const close = () => { toggle.setAttribute('aria-expanded', 'false'); nav.dataset.open = 'false'; };
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!open));
    nav.dataset.open = String(!open);
  });
  nav.addEventListener('click', (event) => { if (event.target.closest('a')) close(); });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') { close(); toggle.focus(); } });
}

// Each moment plays once per session, so walking back to the lobby does not make him say hello again.
const PLAYED_KEY = 'west-peek-pitch-lab.call-played.v1';
const readPlayed = () => { try { return JSON.parse(sessionStorage.getItem(PLAYED_KEY) || '[]'); } catch { return []; } };

// One moment: the server says whether Scooter's own clip, the cloned-voice line or nothing is ready.
// Nothing ready: he just keeps listening and the written line stays on the page. No paid call is made here.
async function playMoment(win, kind, { force = false } = {}) {
  if (!win || !kind) return 'none';
  if (!force && readPlayed().includes(kind)) return 'skipped';
  try {
    const response = await fetch(`/api/call/moment/${kind}`, { headers: { accept: 'application/json' } });
    const found = response.ok ? await response.json() : { route: 'none' };
    let result = 'failed';
    if (found.route === 'recorded' && found.clipUrl) result = await win.play({ kind, clipUrl: found.clipUrl });
    else if (found.route === 'voice-loop' && found.audioUrl) result = await win.play({ kind, audio: found.audioUrl });
    if (result === 'playing') { try { sessionStorage.setItem(PLAYED_KEY, JSON.stringify([...new Set([...readPlayed(), kind])])); } catch { /* private mode */ } }
    return result;
  } catch { return 'failed'; }
}

// The minimized call is a small square that follows the reader; "Greet me" plays the welcome and walks the first steps.
function setupScooter() {
  const stage = document.querySelector('[data-scooter-stage]');
  const win = mountCallWindow();
  if (!stage || !win) return;
  const play = (kind, options) => playMoment(win, kind, options);
  setupPip({ stage, phone: window.matchMedia('(max-width: 720px)'), win, playMoment: play });
  const kind = win.root.dataset.callMomentName;
  if (kind) play(kind);
}

function focusableWithin(element) {
  return [...element.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])')];
}

function setupDraftSheet() {
  const trigger = document.querySelector('[data-story-draft-trigger]');
  const sheet = document.querySelector('[data-story-draft-sheet]');
  const closeButton = document.querySelector('[data-draft-sheet-close]');
  const backdrop = document.querySelector('[data-draft-sheet-backdrop]');
  if (!trigger || !sheet || !closeButton || !backdrop) return;
  let previousFocus = null;
  const open = () => {
    previousFocus = document.activeElement;
    sheet.hidden = false;
    backdrop.hidden = false;
    body.classList.add('draft-sheet-open');
    trigger.setAttribute('aria-expanded', 'true');
    closeButton.focus();
  };
  const close = () => {
    sheet.hidden = true;
    backdrop.hidden = true;
    body.classList.remove('draft-sheet-open');
    trigger.setAttribute('aria-expanded', 'false');
    (previousFocus || trigger).focus();
  };
  trigger.addEventListener('click', open);
  closeButton.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  document.addEventListener('keydown', (event) => {
    if (sheet.hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Tab') return;
    const focusable = focusableWithin(sheet);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
}

function mirrorDraftToSheet() {
  const preview = document.querySelector('[data-story-card-preview]');
  const sheetContent = document.querySelector('[data-story-card-sheet-content]');
  if (!preview || !sheetContent) return;
  sheetContent.innerHTML = preview.innerHTML;
}

document.addEventListener('pitchlab:draft-visibility', (event) => {
  const visible = event.detail?.visible === true;
  const trigger = document.querySelector('[data-story-draft-trigger]');
  if (trigger) trigger.hidden = !visible;
  mirrorDraftToSheet();
});

document.addEventListener('pitchlab:draft-updated', mirrorDraftToSheet);

setupMobileNavigation();
setupScooter();
setupDraftSheet();
