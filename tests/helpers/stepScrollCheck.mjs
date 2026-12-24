// Step check for the practice step scroll (item 5, 23 Dec 2026). After a profile submit or a Continue the new
// step heading must be on screen, below the sticky header and the Scooter dock, and the dock must not cover
// the top of the textarea. It reads the real rectangles once the page has stopped scrolling (smooth scroll
// takes a moment); the dock edge is measured from the dock itself, never from the code that does the scrolling.
export const STEP_COVERED = 'STEP_COVERED';
// wait for the scroll to settle: the same scrollY on 4 reads 100 ms apart (max ~3 s)
export async function settleScroll(page) {
  let last = -1; let same = 0;
  for (let i = 0; i < 30 && same < 4; i += 1) {
    const y = await page.evaluate(() => Math.round(window.scrollY));
    same = y === last ? same + 1 : 0; last = y;
    await page.waitForTimeout(100);
  }
}
export async function stepCheck(page, { name, heading, textarea = null }) {
  await settleScroll(page);
  const m = await page.evaluate(({ heading, textarea }) => {
    const vh = window.innerHeight;
    const bottomOf = (el) => (el ? el.getBoundingClientRect().bottom : 0);
    const stuck = (el) => el && ['sticky', 'fixed'].includes(getComputedStyle(el).position);
    const header = document.querySelector('.site-header');
    const session = document.querySelector('.scooter-stage-session.is-live');
    // Minimized, the call is a small fixed tile (the section itself is 0 px high): measure the tile. It sits in a corner and
    // moves clear of fields, so it never pushes content down; it must simply not sit on the heading or the textarea.
    const tile = session && session.classList.contains('is-minimized') ? session.querySelector('.scooter-stage-visual') : null;
    const dock = tile || session;
    const edge = Math.max(stuck(header) ? bottomOf(header) : 0, !tile && stuck(dock) ? bottomOf(dock) : 0);
    const tr0 = tile ? tile.getBoundingClientRect() : null;
    const under = (r) => !!(tr0 && r && Math.min(tr0.right, r.right) - Math.max(tr0.left, r.left) > 1 && Math.min(tr0.bottom, r.bottom) - Math.max(tr0.top, r.top) > 1);
    const h = document.querySelector(heading);
    const t = textarea ? document.querySelector(textarea) : null;
    const hr = h ? h.getBoundingClientRect() : null;
    const tr = t ? t.getBoundingClientRect() : null;
    const hitsTarget = (el, r) => { const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + 3); return !!hit && (el.contains(hit) || hit.contains(el)); };
    return {
      y: Math.round(window.scrollY), vh, edge: Math.round(edge), dockHeight: dock ? Math.round(dock.getBoundingClientRect().height) : 0,
      headingTop: hr ? Math.round(hr.top) : null, headingBottom: hr ? Math.round(hr.bottom) : null,
      headingClear: hr ? hitsTarget(h, hr) : false, headingUnderTile: under(hr), textareaUnderTile: under(tr),
      textareaTop: tr ? Math.round(tr.top) : null, textareaClear: tr ? hitsTarget(t, tr) : null, textareaBottom: tr ? Math.round(tr.bottom) : null
    };
  }, { heading, textarea });
  const fails = [];
  if (m.headingTop === null) fails.push(`${STEP_COVERED} ${name}: heading ${heading} not found`);
  else {
    if (m.headingTop < m.edge) fails.push(`${STEP_COVERED} ${name}: heading top ${m.headingTop}px is under the sticky header/dock (edge ${m.edge}px)`);
    if (m.headingBottom > m.vh) fails.push(`${STEP_COVERED} ${name}: heading is below the fold (bottom ${m.headingBottom}px, viewport ${m.vh}px; scrollY ${m.y})`);
    if (!m.headingClear) fails.push(`${STEP_COVERED} ${name}: something sits on top of the heading`);
    if (m.headingUnderTile) fails.push(`${STEP_COVERED} ${name}: the Scooter tile sits on the heading`);
  }
  if (textarea) {
    if (m.textareaTop === null) fails.push(`${STEP_COVERED} ${name}: textarea ${textarea} not found`);
    else {
      if (m.textareaTop < m.edge) fails.push(`${STEP_COVERED} ${name}: textarea top ${m.textareaTop}px is under the sticky header/dock (edge ${m.edge}px)`);
      if (!m.textareaClear) fails.push(`${STEP_COVERED} ${name}: the dock covers the top of the textarea`);
      if (m.textareaUnderTile) fails.push(`${STEP_COVERED} ${name}: the Scooter tile covers the textarea`);
    }
  }
  return { name, ...m, fails };
}

// Dock label check (23 Dec 2026): the "AI Scooter" name in the dock must show whole, on one line, inside the
// panel (the green walk frames showed "AI Scoote" clipped at 390 px). The status text may end in an ellipsis
// by design, so only the name is held to this.
export const LABEL_CLIPPED = 'LABEL_CLIPPED';
export async function dockLabelCheck(page, { name, selector = '.scooter-stage-session' }) {
  const m = await page.evaluate((selector) => {
    const dock = document.querySelector(selector);
    const pill = dock && dock.querySelector('.scooter-stage-presence');
    const visual = dock && dock.querySelector('.scooter-stage-visual');
    if (!dock || !pill || !visual) return { found: false };
    const vr = visual.getBoundingClientRect(); const pr = pill.getBoundingClientRect();
    const labels = [...pill.querySelectorAll('span')].filter((s) => !s.classList.contains('presence-dot') && !s.classList.contains('presence-state') && !s.hasAttribute('data-scooter-companion-status'));
    return {
      found: true,
      tile: dock.classList.contains('is-minimized'),
      photoName: visual.querySelector('.call-photo')?.alt || '',
      labels: labels.map((s) => {
        const r = s.getBoundingClientRect(); const cs = getComputedStyle(s);
        const range = document.createRange(); range.selectNodeContents(s);
        const lines = new Set([...range.getClientRects()].map((q) => Math.round(q.top))).size;
        return { text: s.textContent.trim(), shown: r.width > 0 && cs.display !== 'none' && cs.visibility !== 'hidden', right: Math.round(r.right), visualRight: Math.round(vr.right), pillRight: Math.round(pr.right), wraps: lines > 1, overflows: s.scrollWidth > s.clientWidth + 1 };
      })
    };
  }, selector);
  const fails = [];
  if (!m.found) fails.push(`${LABEL_CLIPPED} ${name}: the dock label was not found`);
  // The minimized tile is his face and the controls only (her ruling), so it carries no visible name: its photo names him.
  else if (m.tile) {
    if (!/AI Scooter/.test(m.photoName)) fails.push(`${LABEL_CLIPPED} ${name}: the minimized tile's photo does not name AI Scooter`);
  } else {
    if (!m.labels.some((l) => l.shown)) fails.push(`${LABEL_CLIPPED} ${name}: no dock label is showing`);
    for (const l of m.labels.filter((x) => x.shown)) {
      if (l.right > l.visualRight + 0.5 || l.right > l.pillRight + 0.5 || l.overflows) fails.push(`${LABEL_CLIPPED} ${name}: "${l.text}" runs past its panel (right ${l.right}px, panel ${Math.min(l.visualRight, l.pillRight)}px)`);
      if (l.wraps) fails.push(`${LABEL_CLIPPED} ${name}: "${l.text}" wraps onto a second line`);
    }
  }
  return { name, ...m, fails };
}
