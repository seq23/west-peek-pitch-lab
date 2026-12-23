// Step check for the practice step scroll (item 5, 23 Dec 2026). After a profile submit or a Continue the new
// step heading must be on screen, below the sticky header and the Scooter dock, and the dock must not cover
// the top of the textarea. It reads the real rectangles once the page has stopped scrolling (smooth scroll
// takes a moment); the dock edge is measured from the dock itself, never from the code that does the scrolling.
export const STEP_COVERED = 'STEP_COVERED';
export async function stepCheck(page, { name, heading, textarea = null }) {
  // wait for the scroll to settle: the same scrollY on 4 reads 100 ms apart (max ~3 s)
  let last = -1; let same = 0;
  for (let i = 0; i < 30 && same < 4; i += 1) {
    const y = await page.evaluate(() => Math.round(window.scrollY));
    same = y === last ? same + 1 : 0; last = y;
    await page.waitForTimeout(100);
  }
  const m = await page.evaluate(({ heading, textarea }) => {
    const vh = window.innerHeight;
    const bottomOf = (el) => (el ? el.getBoundingClientRect().bottom : 0);
    const stuck = (el) => el && ['sticky', 'fixed'].includes(getComputedStyle(el).position);
    const header = document.querySelector('.site-header');
    const dock = document.querySelector('.scooter-stage-session.is-live');
    const edge = Math.max(stuck(header) ? bottomOf(header) : 0, stuck(dock) ? bottomOf(dock) : 0);
    const h = document.querySelector(heading);
    const t = textarea ? document.querySelector(textarea) : null;
    const hr = h ? h.getBoundingClientRect() : null;
    const tr = t ? t.getBoundingClientRect() : null;
    const hitsTarget = (el, r) => { const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + 3); return !!hit && (el.contains(hit) || hit.contains(el)); };
    return {
      y: Math.round(window.scrollY), vh, edge: Math.round(edge), dockHeight: dock ? Math.round(dock.getBoundingClientRect().height) : 0,
      headingTop: hr ? Math.round(hr.top) : null, headingBottom: hr ? Math.round(hr.bottom) : null,
      headingClear: hr ? hitsTarget(h, hr) : false,
      textareaTop: tr ? Math.round(tr.top) : null, textareaClear: tr ? hitsTarget(t, tr) : null, textareaBottom: tr ? Math.round(tr.bottom) : null
    };
  }, { heading, textarea });
  const fails = [];
  if (m.headingTop === null) fails.push(`${STEP_COVERED} ${name}: heading ${heading} not found`);
  else {
    if (m.headingTop < m.edge) fails.push(`${STEP_COVERED} ${name}: heading top ${m.headingTop}px is under the sticky header/dock (edge ${m.edge}px)`);
    if (m.headingBottom > m.vh) fails.push(`${STEP_COVERED} ${name}: heading is below the fold (bottom ${m.headingBottom}px, viewport ${m.vh}px; scrollY ${m.y})`);
    if (!m.headingClear) fails.push(`${STEP_COVERED} ${name}: something sits on top of the heading`);
  }
  if (textarea) {
    if (m.textareaTop === null) fails.push(`${STEP_COVERED} ${name}: textarea ${textarea} not found`);
    else {
      if (m.textareaTop < m.edge) fails.push(`${STEP_COVERED} ${name}: textarea top ${m.textareaTop}px is under the sticky header/dock (edge ${m.edge}px)`);
      if (!m.textareaClear) fails.push(`${STEP_COVERED} ${name}: the dock covers the top of the textarea`);
    }
  }
  return { name, ...m, fails };
}
