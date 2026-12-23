// The scroll check of the walk standard (SCROLL_JUMP). It scrolls a page the way a person does and
// returns findings; the caller fails the test on any item in `fails`.
//
//  - layout shift: cumulative layout-shift during the walk (hadRecentInput false) > 0.1 fails, 0.05-0.1 warns
//  - scroll jump: after a step, scrollY differs from the expected position by more than 24 px (unless at the
//    page bottom), or the page height changes by more than 24 px during the walk
//  - sticky/fixed (except the site header, which every element passes under): changes height by more than
//    8 px mid-scroll, or covers a fully visible input, button or footer link
//  - footer: every footer link is reachable (not covered) at the bottom; links under 44 px tall on a
//    touch viewport are reported in `flags` (the footer design is a separate decision)
// Docs: https://web.dev/articles/cls, https://developer.mozilla.org/en-US/docs/Web/API/LayoutShift
import fs from 'node:fs';
import path from 'node:path';

export const SCROLL_JUMP = 'SCROLL_JUMP';
export const THRESHOLDS = { clsFail: 0.1, clsWarn: 0.05, jumpPx: 24, heightPx: 24, stickyHeightPx: 8, footerTargetPx: 44 };

// Must run before the page loads, so the observer sees every shift.
export async function installShiftObserver(page) {
  await page.addInitScript(() => {
    window.__shifts = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shifts.push({ value: e.value, t: Math.round(e.startTime), dbg: (e.sources || []).slice(0, 3).map((x) => JSON.stringify([x.previousRect && Math.round(x.previousRect.y), x.currentRect && Math.round(x.currentRect.y), x.currentRect && Math.round(x.currentRect.height)])).join(';') + ' stage=' + (document.querySelector('[data-scooter-stage]')?.className || 'none'), nodes: (e.sources || []).map((x) => x.node ? `${x.node.nodeName.toLowerCase()}.${String(x.node.className || '').split(' ')[0]}` : '?').slice(0, 3) });
      }).observe({ type: 'layout-shift', buffered: true });
    } catch { window.__shifts = null; }
  });
}

async function snapshot(page) {
  return page.evaluate(() => {
    const vh = window.innerHeight;
    const max = Math.max(0, document.documentElement.scrollHeight - vh);
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const sticky = [...document.querySelectorAll('body *')].filter((el) => {
      const p = getComputedStyle(el).position;
      return (p === 'fixed' || p === 'sticky') && visible(el) && !el.closest('.site-header') && !el.closest('[hidden]');
    });
    const label = (el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`;
    const stickyHeights = Object.fromEntries(sticky.map((el, i) => [`${i}:${label(el)}`, Math.round(el.getBoundingClientRect().height)]));
    const targets = [...document.querySelectorAll('input:not([type=hidden]), select, textarea, button, a.button, .site-footer a[href]')]
      .filter((el) => visible(el) && !el.closest('.site-header') && !el.closest('.sr-only'));
    const covered = [];
    for (const el of targets) {
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > vh || r.left < 0 || r.right > window.innerWidth) continue; // only fully visible ones
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!top || el.contains(top) || top.contains(el)) continue;
      let cover = top; let fixedCover = null;
      while (cover && cover !== document.body) { const p = getComputedStyle(cover).position; if (p === 'fixed' || p === 'sticky') { fixedCover = cover; break; } cover = cover.parentElement; }
      if (fixedCover && !fixedCover.closest('.site-header')) {
        // A control passing under a sticky dock while the page scrolls is normal. It is a bug when a keyboard
        // user tabbing to it still lands under the dock: focus it (the browser scrolls it into view) and look again.
        const root = document.documentElement; const y0 = window.scrollY; const prior = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        try { el.focus(); } catch { /* not focusable: stays covered */ }
        // WebKit does not scroll a control that is already inside the viewport on focus(): ask the browser the same
        // question a keyboard or screen-reader user triggers (scroll it into view); scroll-padding must keep it clear of the dock.
        { const a = el.getBoundingClientRect(); const at = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2); if (!at || !(el.contains(at) || at.contains(el))) el.scrollIntoView({ block: 'nearest', behavior: 'instant' }); }
        const r2 = el.getBoundingClientRect();
        const t2 = document.elementFromPoint(r2.left + r2.width / 2, r2.top + r2.height / 2);
        const clear = r2.top >= 0 && r2.bottom <= vh && !!t2 && (el.contains(t2) || t2.contains(el));
        window.scrollTo({ top: y0, behavior: 'instant' }); root.style.scrollBehavior = prior;
        if (clear) continue;
      }
      if (fixedCover && !fixedCover.closest('.site-header')) covered.push(`${label(el)} "${(el.textContent || el.name || '').trim().slice(0, 24)}" covered by ${label(fixedCover)}`);
    }
    return { y: Math.round(window.scrollY), height: document.documentElement.scrollHeight, vh, max, stickyHeights, covered };
  });
}

export async function scrollCheck(page, { name, outDir, shot = true }) {
  const fails = []; const warns = []; const flags = [];
  const first = await snapshot(page);
  const stepPx = Math.max(1, Math.round(first.vh * 0.7));
  const steps = [];
  let expected = 0; let step = 0;
  const saveShot = async (label) => {
    if (!shot || !outDir) return;
    fs.mkdirSync(outDir, { recursive: true });
    await page.screenshot({ path: path.join(outDir, `${name}-${label}.png`) }).catch(() => {});
  };
  await saveShot('00-top');
  // down
  for (;;) {
    const before = await snapshot(page);
    expected = Math.min(before.y + stepPx, before.max);
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), expected);
    await page.waitForTimeout(250);
    const after = await snapshot(page);
    step += 1;
    steps.push({ step, expected, ...after });
    const atBottom = after.y >= after.max - 1;
    if (!atBottom && Math.abs(after.y - expected) > THRESHOLDS.jumpPx) fails.push(`${SCROLL_JUMP} ${name} step ${step}: scrollY ${after.y}, expected ${expected}`);
    if (Math.abs(after.height - first.height) > THRESHOLDS.heightPx) fails.push(`${SCROLL_JUMP} ${name} step ${step}: page height ${first.height} -> ${after.height}`);
    for (const [k, h] of Object.entries(after.stickyHeights)) {
      const h0 = first.stickyHeights[k];
      if (h0 !== undefined && Math.abs(h - h0) > THRESHOLDS.stickyHeightPx) fails.push(`${SCROLL_JUMP} ${name} step ${step}: sticky ${k} height ${h0} -> ${h}`);
    }
    for (const c of after.covered) fails.push(`${SCROLL_JUMP} ${name} step ${step}: ${c}`);
    await saveShot(String(step).padStart(2, '0'));
    if (atBottom || step > 60) break;
  }
  // footer at the bottom: reachable, and big enough on touch viewports
  const footer = await page.evaluate((minPx) => {
    const links = [...document.querySelectorAll('.site-footer a[href]')].filter((a) => a.getBoundingClientRect().width > 0);
    const vh = window.innerHeight;
    // A footer taller than the screen is fine: a person scrolls to each link. Bring each one
    // into view (as far as the page allows), then check nothing fixed (the dock) sits on it.
    const out = links.map((a) => {
      a.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = a.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, Math.min(vh - 1, Math.max(0, r.top + r.height / 2)));
      return { text: a.textContent.trim().slice(0, 24), h: Math.round(r.height), reachable: r.bottom <= vh + 1 && r.top >= 0 && !!top && (a.contains(top) || top.contains(a)) };
    });
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    return out;
  }, THRESHOLDS.footerTargetPx);
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  for (const l of footer) {
    if (!l.reachable) fails.push(`${SCROLL_JUMP} ${name} footer link "${l.text}" not reachable at the bottom`);
    if (touch && l.h < THRESHOLDS.footerTargetPx) flags.push(`footer link "${l.text}" is ${l.h}px tall (<${THRESHOLDS.footerTargetPx})`);
  }
  // back up once, then read the layout shift total
  for (let y = (await snapshot(page)).y; y > 0; y -= stepPx) {
    await page.evaluate((v) => window.scrollTo({ top: Math.max(0, v), behavior: 'instant' }), y - stepPx);
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(250);
  const end = await snapshot(page);
  if (end.y > THRESHOLDS.jumpPx) fails.push(`${SCROLL_JUMP} ${name}: back at top, scrollY ${end.y}`);
  const shifts = await page.evaluate(() => window.__shifts);
  if (shifts === null) warns.push(`${name}: layout-shift observer unsupported in this browser`);
  const cls = (shifts || []).reduce((s, e) => s + e.value, 0);
  if (cls > THRESHOLDS.clsFail) fails.push(`${SCROLL_JUMP} ${name}: layout shift ${cls.toFixed(3)} > ${THRESHOLDS.clsFail} (${[...new Set((shifts || []).flatMap((e) => e.nodes || []))].join(', ') || 'no source'}) DBG ${JSON.stringify((shifts || []).map((e) => [e.value.toFixed(3), e.t, e.dbg]))}`); // DEBUG-TEMP
  else if (cls > THRESHOLDS.clsWarn) warns.push(`${name}: layout shift ${cls.toFixed(3)} (warn >${THRESHOLDS.clsWarn})`);
  return { name, cls: Number(cls.toFixed(4)), steps: steps.length, pageHeight: first.height, fails, warns, flags, footer };
}
