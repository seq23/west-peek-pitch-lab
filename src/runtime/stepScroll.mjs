// After the founder submits the profile or taps Continue, bring the NEW step's heading into view with
// the sticky header and the sticky Scooter dock measured at call time (never a constant: the dock is
// compact on phones and open on desktop, and it only sticks once the page script made it live).
// Without this the page stays where the old step ended (measured on prod 23 Dec 2026: y=979, trust/footer area)
// or the dock covers the top of the textarea.
// Docs: https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollIntoView ,
//       https://developer.mozilla.org/en-US/docs/Web/CSS/scroll-padding (scrollIntoView honours the page's
//       scroll-padding-top and the target's scroll-margin-top; here the padding is zeroed for the call so only the margin counts).
// Reduced motion and animation: the call jumps (smooth scrolling is switched off for it), so there is nothing to respect or stall; the page CSS also turns smooth scrolling off under
// prefers-reduced-motion (styles.css). Focus is taken with preventScroll, so there is never a second jump.

const GAP_PX = 16; // breathing room under the dock, not a stand-in for its height

// Pure: how far from the top of the viewport the heading must sit, from what the browser reports now.
export function stepOffset({ headerBottom = 0, headerSticky = false, dockSticky = false, dockTop = 0, dockHeight = 0, gap = GAP_PX } = {}) {
  const num = (n) => (Number.isFinite(n) && n > 0 ? n : 0);
  const header = headerSticky ? num(headerBottom) : 0;
  const dock = dockSticky ? num(dockTop) + num(dockHeight) : 0;
  return Math.max(header, dock) + gap;
}

function liveOffset(doc) {
  const win = doc.defaultView;
  const header = doc.querySelector('.site-header');
  const dock = doc.querySelector('.scooter-stage-session.is-live');
  const headerStyle = header ? win.getComputedStyle(header) : null;
  const dockStyle = dock ? win.getComputedStyle(dock) : null;
  return stepOffset({
    headerBottom: header ? header.getBoundingClientRect().bottom : 0,
    headerSticky: Boolean(headerStyle && (headerStyle.position === 'sticky' || headerStyle.position === 'fixed')),
    dockSticky: Boolean(dockStyle && dockStyle.position === 'sticky'),
    dockTop: dockStyle ? parseFloat(dockStyle.top) : 0,
    dockHeight: dock ? dock.getBoundingClientRect().height : 0
  });
}

export function scrollStepHeadingIntoView(heading, doc = document) {
  if (!heading || typeof heading.scrollIntoView !== 'function') return false;
  const offset = liveOffset(doc);
  // Engines differ on whether scrollIntoView adds the page's scroll-padding-top to the target's scroll-margin-top
  // (WebKit overshot by it, CI 23 Dec 2026). Take the padding out for this one call so the heading lands exactly
  // `offset` below the top in both; the scroll target is fixed when the call starts, so restoring it right after is safe.
  const root = doc.documentElement;
  const priorPadding = root.style.scrollPaddingTop;
  const priorBehavior = root.style.scrollBehavior;
  root.style.scrollPaddingTop = '0px';
  // A new step is a change of view, not a journey: jump (no smooth animation). WebKit stalled or dropped the animated
  // scroll when the page changed height under it (CI 23 Dec 2026, phone-webkit: heading left 164px above the fold).
  root.style.scrollBehavior = 'auto';
  heading.style.scrollMarginTop = `${offset}px`;
  heading.scrollIntoView({ block: 'start', behavior: 'auto' });
  root.style.scrollPaddingTop = priorPadding;
  root.style.scrollBehavior = priorBehavior;
  return true;
}

// The step the founder is on now: the question heading when the questions are showing, else the deck
// choice. Call it right after the step has rendered (and after anything above it has changed height).
export function revealCurrentStep(doc = document) {
  const questions = doc.querySelector('[data-practice-root]');
  const deck = doc.querySelector('[data-deck-context-root]');
  const heading = (questions && !questions.hidden && questions.querySelector('#practice-step-title, #practice-complete-title'))
    || (deck && !deck.hidden && deck.querySelector('#deck-context-title'));
  return scrollStepHeadingIntoView(heading || null, doc);
}
