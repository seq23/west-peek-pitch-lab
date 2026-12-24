// The minimized call: a small square picture-in-picture tile (his face and four controls) that stays
// on screen while the page scrolls, like a video call's self-view. Her ask, 23 Dec 2026: "the 'minimize
// scooter' button should minimize into a square with just scooter's face and the controls. not a long bar"
// and "a traveling scooter down the page to follow me ... a button to get him to greet you and help with
// the initial steps".
//
// - The tile is position:fixed in CSS (the same call window, never moved in the DOM, so a clip keeps playing).
// - Drag it and it snaps to the nearest corner; the corner is remembered for the browser session.
// - It steps out of the way (to a free corner, else a free spot on a side edge) of the focused field, any
//   step heading on screen and the primary button. It never decides by wording, only by rectangles.
// - "Greet me" plays the welcome moment, then Scooter says one short line (as chat text) at each step heading
//   (an element with data-scooter-step) as the founder reaches it. Voice only comes from the cached moments:
//   no new paid call is ever made here.
const KEY = 'west-peek-pitch-lab.pip.v1';
const CORNERS = ['br', 'bl', 'tr', 'tl'];
const FALLBACK_SPOTS = ['mr', 'ml'];
const GREETING = 'Hi, I\u2019m AI Scooter, your pitch-practice coach (an AI, not a person).';

function readPrefs() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) || '{}');
    return { min: typeof raw.min === 'boolean' ? raw.min : null, corner: CORNERS.includes(raw.corner) ? raw.corner : 'br', closed: raw.closed === true };
  } catch { return { min: null, corner: 'br', closed: false }; }
}
function writePrefs(p) { try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode: it just is not remembered */ } }

function overlap(a, b, pad = 4) {
  const w = Math.min(a.right + pad, b.right) - Math.max(a.left - pad, b.left);
  const h = Math.min(a.bottom + pad, b.bottom) - Math.max(a.top - pad, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

export function setupPip({ stage, phone, win, playMoment }) {
  const visual = stage.querySelector('.scooter-stage-visual');
  const toggle = stage.querySelector('[data-scooter-stage-toggle]');
  const bubble = stage.querySelector('[data-pip-bubble]');
  const bubbleText = stage.querySelector('[data-pip-bubble-text]');
  const reopen = stage.querySelector('[data-pip="reopen"]');
  const muteBtn = stage.querySelector('.pip-controls [data-pip="mute"]');
  if (!visual || !toggle) return null;
  const prefs = readPrefs();
  let muted = false; let dragging = false; let bubbleTimer = 0; let guide = false; const announced = new Set(); let frame = 0;

  const isTile = () => stage.classList.contains('is-minimized');
  const save = () => writePrefs(prefs);

  function apply() {
    const min = prefs.closed || (prefs.min === null ? phone.matches : prefs.min);
    stage.classList.toggle('is-minimized', min);
    stage.classList.toggle('is-open', !min);
    stage.classList.toggle('is-closed', prefs.closed);
    if (reopen) reopen.hidden = !prefs.closed;
    toggle.setAttribute('aria-expanded', String(!min));
    toggle.textContent = min ? 'Expand Scooter' : 'Minimize Scooter';
    if (prefs.closed && bubble) bubble.hidden = true;
    stage.dataset.corner = prefs.corner;
    place();
  }

  // ---- where the tile sits: the remembered corner unless something is in the way ----
  function obstacles() {
    const out = [];
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement && !stage.contains(active)) out.push(active.getBoundingClientRect()); // any focused control: a field, a link, a button
    for (const el of document.querySelectorAll('[data-scooter-step], .button.primary')) {
      if (stage.contains(el) || el.closest('[hidden]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) out.push(r);
    }
    return out;
  }
  // While a finger or mouse is down on the tile, it stays put: a tap that moves the tile out from under the press never becomes a click.
  let pressing = false;
  function place() {
    frame = 0;
    if (!isTile() || dragging || pressing || prefs.closed) return;
    const things = obstacles();
    const order = [prefs.corner, ...CORNERS.filter((c) => c !== prefs.corner), ...FALLBACK_SPOTS];
    // The tile is laid out at the bottom right; any other corner is a transform. A moved top/left counts as a layout
    // shift on a scroll (measured 0.2 to 0.66 in the scroll walk), a transform does not. Each candidate corner is
    // measured by data-measure and put back before the browser paints, so nothing flickers.
    visual.style.transform = 'none';
    delete stage.dataset.measure;
    const base = visual.getBoundingClientRect();
    let best = prefs.corner; let bestCost = Infinity; let bestRect = base;
    for (const c of order) {
      stage.dataset.measure = c;
      const r = visual.getBoundingClientRect();
      const cost = things.reduce((sum, t) => sum + overlap(r, t), 0);
      if (cost < bestCost) { best = c; bestCost = cost; bestRect = r; }
      if (cost === 0) break;
    }
    delete stage.dataset.measure;
    visual.style.transform = '';
    stage.dataset.corner = best;
    stage.style.setProperty('--pip-dx', `${Math.round(bestRect.left - base.left)}px`);
    stage.style.setProperty('--pip-dy', `${Math.round(bestRect.top - base.top)}px`);
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(place); };
  window.addEventListener('scroll', () => { schedule(); scheduleScan(); }, { passive: true });
  window.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('resize', schedule);
  document.addEventListener('focusin', (event) => {
    if (stage.contains(event.target)) return; // pressing one of his own controls moves focus off the field; the tile must not hop away from under the press
    if (bubble && !stage.contains(event.target) && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) hideBubble();
    place(); // at once, not on the next frame: a field the person just tabbed to is never left under the tile
  });

  stage.addEventListener('pointerdown', () => { pressing = true; }, true);
  const released = () => { if (!pressing) return; pressing = false; schedule(); };
  window.addEventListener('pointerup', released, true);
  window.addEventListener('pointercancel', released, true);

  // ---- the chat bubble: his written line, beside the tile, dismissable, never cut mid-sentence ----
  function hideBubble() { if (bubble) bubble.hidden = true; clearTimeout(bubbleTimer); }
  function say(text) {
    if (!bubble || !bubbleText || prefs.closed || !text) return;
    bubbleText.textContent = text; bubble.hidden = false;
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(hideBubble, Math.min(20000, 6000 + text.length * 45));
  }
  bubble?.querySelector('[data-pip="dismiss"]')?.addEventListener('click', hideBubble);

  // ---- the four controls ----
  function setMuted(v) {
    muted = v; win?.setMuted?.(v);
    if (muteBtn) { muteBtn.setAttribute('aria-pressed', String(v)); muteBtn.setAttribute('aria-label', v ? 'Unmute Scooter' : 'Mute Scooter'); const g = muteBtn.querySelector('span'); if (g) g.textContent = v ? '\u{1F507}' : '\u{1F50A}'; }
  }
  function setMin(min) { prefs.closed = false; prefs.min = min; save(); apply(); }
  function expand() { setMin(false); stage.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  function close() { prefs.closed = true; save(); win?.stop?.(); apply(); }
  async function greet() {
    guide = true; announced.clear();
    if (prefs.closed) { prefs.closed = false; save(); apply(); }
    const steps = [...document.querySelectorAll('[data-scooter-step]')];
    const first = steps[0];
    say(first ? `${GREETING} ${first.dataset.scooterStep}` : GREETING);
    if (first) { announced.add(stepKey(first)); const r = first.getBoundingClientRect(); if (r.top < 0 || r.top > window.innerHeight * 0.6) first.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    try { await playMoment('welcome', { force: true }); } catch { /* the written greeting is already showing */ }
  }
  stage.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-pip]'); if (!btn || !stage.contains(btn)) return;
    const what = btn.dataset.pip;
    if (what === 'expand') expand();
    else if (what === 'close') close();
    else if (what === 'mute') setMuted(!muted);
    else if (what === 'greet') greet();
    else if (what === 'reopen') { prefs.closed = false; save(); apply(); }
  });
  toggle.addEventListener('click', () => setMin(!isTile()));
  phone.addEventListener('change', apply);

  // ---- drag, then snap to the nearest corner ----
  let start = null; let droppedAt = 0;
  visual.addEventListener('pointerdown', (event) => {
    if (!isTile() || event.button > 0 || event.target.closest('.pip-btn')) return;
    const r = visual.getBoundingClientRect();
    start = { x: event.clientX, y: event.clientY, left: r.left, top: r.top, id: event.pointerId };
  });
  window.addEventListener('pointermove', (event) => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x; const dy = event.clientY - start.y;
    if (!dragging && Math.hypot(dx, dy) < 6) return;
    if (!dragging) { dragging = true; visual.classList.add('is-dragging'); }
    const size = visual.offsetWidth;
    visual.style.right = 'auto'; visual.style.bottom = 'auto'; visual.style.transform = 'none';
    visual.style.left = `${Math.max(0, Math.min(window.innerWidth - size, start.left + dx))}px`;
    visual.style.top = `${Math.max(0, Math.min(window.innerHeight - size, start.top + dy))}px`;
  });
  const drop = (event) => {
    if (!start || event.pointerId !== start.id) return;
    const wasDragging = dragging; start = null; dragging = false;
    if (!wasDragging) return;
    droppedAt = Date.now();
    const r = visual.getBoundingClientRect();
    const left = r.left + r.width / 2 < window.innerWidth / 2; const top = r.top + r.height / 2 < window.innerHeight / 2;
    visual.style.left = visual.style.top = visual.style.right = visual.style.bottom = visual.style.transform = '';
    visual.classList.remove('is-dragging');
    prefs.corner = `${top ? 't' : 'b'}${left ? 'l' : 'r'}`; save();
    stage.dataset.corner = prefs.corner;
    place();
  };
  // Listen on the window, not the tile: a quick flick leaves the tile before the first move is read, and the drag must still follow.
  window.addEventListener('pointerup', drop);
  window.addEventListener('pointercancel', drop);
  // A drag that ends over the Hear Scooter button must not also press it.
  visual.addEventListener('click', (event) => { if (Date.now() - droppedAt < 400) { event.stopPropagation(); event.preventDefault(); } }, true);

  // ---- the step guide: after "Greet me", one short written line at each step heading as it comes into reach ----
  const stepKey = (el) => `${el.id}|${el.dataset.scooterStep}`;
  let scanFrame = 0;
  function scan() {
    scanFrame = 0;
    if (!guide || prefs.closed) return;
    const header = document.querySelector('.site-header')?.getBoundingClientRect().bottom || 0;
    for (const el of document.querySelectorAll('[data-scooter-step]')) {
      const key = stepKey(el); if (announced.has(key)) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom > header && r.top < window.innerHeight * 0.65) { announced.add(key); say(el.dataset.scooterStep); break; }
    }
  }
  function scheduleScan() { if (guide && !scanFrame) scanFrame = requestAnimationFrame(scan); }
  new MutationObserver(scheduleScan).observe(document.body, { childList: true, subtree: true });

  // A video moment (verdict, goodbye) shows its written text in the bubble while he is a tile.
  stage.addEventListener('call-moment', (event) => {
    if (!isTile() || event.detail?.kind === 'welcome') return;
    setTimeout(() => { const t = stage.querySelector('[data-scooter-companion-script]')?.textContent?.trim(); if (t) say(t); }, 60);
  });

  stage.classList.add('is-live');
  apply();
  return { say, place, greet, setMuted, isTile };
}
