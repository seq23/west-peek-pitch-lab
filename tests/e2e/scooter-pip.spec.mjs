// The minimized call is a small square picture-in-picture tile that follows the customer down the page.
// Her ask, 23 Dec 2026: "the 'minimize scooter' button should minimize into a square with just scooter's
// face and the controls. not a long bar." and "a traveling scooter down the page to follow me and u
// should be able to push a button to get him to greet you and help with u the initial steps no?"
//
// Real Playwright against the BUILT site, Chromium and WebKit, at 320, 390 and 1440 wide. Paid providers are
// never called: every /api/* call is answered here (loops, the welcome moment and its recorded clip are stubs).
// Rows (each one has a mutation that turns it red, see the PR body):
//   SQUARE    the tile is a 96 px (phone) or 160 px (desktop) square, width equals height within 2 px
//   FACE      his face is in it: the photo has loaded and the tile's centre belongs to the call window
//   CONTROLS  expand, close, mute and greet are each at least 44 x 44 px
//   FOLLOWS   after scrolling 3 screens the tile is still fully inside the viewport (position: fixed)
//   CLEAR     it never covers the step heading or the primary button, wherever the page is scrolled to
//   GREET     "Greet me" plays the welcome moment and shows the step-1 line, then the next question's line
//   SNAP      a drag lands in the nearest corner and the corner is remembered for the session
// Any console error, page error or 4xx/5xx from our own site fails the run (WALK_ERROR).
// Docs: https://playwright.dev/docs/api/class-mouse (down, move, up), https://playwright.dev/docs/network
// (route.fulfill), https://developer.mozilla.org/docs/Web/API/Document/elementFromPoint
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173';
const OUT = process.env.PIP_WALK_OUT || path.join('test-results', 'pip-walk');
const BROWSERS = ['chromium', 'webkit'];
const VIEWPORTS = [
  { name: '320', width: 320, height: 640, touch: true, side: 96 },
  { name: '390', width: 390, height: 844, touch: true, side: 96 },
  { name: '1440', width: 1440, height: 900, touch: false, side: 160 }
];
const CLIP_PATH = '/api/clips/recorded/TEST-welcome.webm';
const PIP_KEY = 'west-peek-pitch-lab.pip.v1';

const MEDIA_DIR = path.join(OUT, 'stub-media');
fs.mkdirSync(MEDIA_DIR, { recursive: true });
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args]);
ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=2', '-c:v', 'libvpx', '-b:v', '200k', '-an', path.join(MEDIA_DIR, 'loop.webm'));
ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', path.join(MEDIA_DIR, 'loop.mp4'));
ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=1', '-frames:v', '1', path.join(MEDIA_DIR, 'poster.jpg'));
const LOOP_WEBM = fs.readFileSync(path.join(MEDIA_DIR, 'loop.webm'));
const LOOP_MP4 = fs.readFileSync(path.join(MEDIA_DIR, 'loop.mp4'));
const POSTER = fs.readFileSync(path.join(MEDIA_DIR, 'poster.jpg'));

function serveBytes(route, bytes, type) {
  const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || '');
  if (!range) return route.fulfill({ status: 200, headers: { 'content-type': type, 'accept-ranges': 'bytes' }, body: bytes });
  const start = Number(range[1]); const end = Math.min(range[2] ? Number(range[2]) : bytes.length - 1, bytes.length - 1);
  return route.fulfill({ status: 206, headers: { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${bytes.length}` }, body: bytes.subarray(start, end + 1) });
}

async function stubProviders(context, loops, clips = 'on') {
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.startsWith('/api/avatar/loop/')) {
      if (loops === 'off') return route.fulfill({ status: 404, contentType: 'text/plain', body: 'no loop' });
      return url.pathname.endsWith('.jpg') ? serveBytes(route, POSTER, 'image/jpeg') : url.pathname.endsWith('.mp4') ? serveBytes(route, LOOP_MP4, 'video/mp4') : serveBytes(route, LOOP_WEBM, 'video/webm');
    }
    if (url.pathname === '/api/call/moment/welcome') return json(200, clips === 'on' ? { route: 'recorded', clipUrl: CLIP_PATH, tag: 'welcome' } : { route: 'none' });
    if (url.pathname === CLIP_PATH) return serveBytes(route, LOOP_WEBM, 'video/webm');
    if (url.hostname === 'challenges.cloudflare.com') return route.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.turnstile={render(){return "w"},getResponse(){return "t"},reset(){}};' });
    if (url.pathname === '/api/session') return json(200, { sessionToken: 'TEST-session', turnstileSiteKey: '' });
    if (url.pathname.startsWith('/api/')) return json(503, { status: 'unstubbed', path: url.pathname });
    return route.continue();
  });
}

const rectOf = (page, selector) => page.evaluate((s) => {
  const el = document.querySelector(s); if (!el) return null;
  const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}, selector);
const overlapArea = (a, b) => {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left); const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? Math.round(w * h) : 0;
};
const scrollTo = (page, y) => page.evaluate(async (top) => {
  document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, top);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}, y);

for (const browserName of BROWSERS) {
  for (const vp of VIEWPORTS) {
    for (const loops of ['on', 'off']) {
      if (loops === 'off' && vp.name === '320') continue; // the poster fallback needs one phone and one desktop, not every width
      test(`scooter PiP tile: ${browserName} ${vp.name}px loops-${loops}`, async ({ playwright }) => {
        test.setTimeout(120_000);
        const browser = await playwright[browserName].launch();
        const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, isMobile: vp.touch && browserName === 'chromium', reducedMotion: 'no-preference' });
        const problems = [];
        try {
          await stubProviders(context, loops);
          const page = await context.newPage(); page.setDefaultTimeout(20_000);
          const origin = new URL(BASE).origin;
          page.on('console', (m) => { if (m.type() === 'error' && !(loops === 'off' && /status of 404/.test(m.text()))) problems.push(`WALK_ERROR console: ${m.text().slice(0, 160)}`); });
          page.on('pageerror', (e) => problems.push(`WALK_ERROR pageerror: ${String(e.message).slice(0, 160)}`));
          page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(origin) && !(loops === 'off' && r.url().includes('/api/avatar/loop/'))) problems.push(`WALK_ERROR ${r.status()} ${new URL(r.url()).pathname}`); });

          await page.goto(`${BASE}/practice/`, { waitUntil: 'load' });
          await page.waitForSelector('[data-scooter-stage].scooter-stage-session', { state: 'attached' });
          // Phones start minimized; on a desktop the call opens big, so press Minimize like a customer would.
          if (!(await page.evaluate(() => document.querySelector('[data-scooter-stage]').classList.contains('is-minimized')))) await page.click('[data-scooter-stage-toggle]');
          await page.waitForSelector('[data-scooter-stage].is-minimized .scooter-stage-visual'); // the section itself is 0 px high when minimized, so wait on the tile
          expect(await page.locator('[data-scooter-step]').count(), 'the page has a step heading to guide').toBeGreaterThan(0);
          const fails = [];
          const tileSel = '.scooter-stage-session.is-minimized .scooter-stage-visual';

          // SQUARE
          const tile = await rectOf(page, tileSel);
          if (!tile) fails.push('SQUARE no tile');
          else if (Math.abs(tile.width - tile.height) > 2 || Math.abs(tile.width - vp.side) > 2) fails.push(`SQUARE tile is ${tile.width.toFixed(1)}x${tile.height.toFixed(1)}, wanted ${vp.side}x${vp.side}`);
          // The old long bar is gone from the minimized state.
          if (await page.evaluate(() => { const p = document.querySelector('.scooter-stage-session.is-minimized .scooter-stage-presence'); return !!p && p.getBoundingClientRect().width > 0 && getComputedStyle(p).display !== 'none'; })) fails.push('SQUARE the "AI Scooter" bar still shows beside the tile');

          // AI LABEL: the bar is hidden here, so the tile itself must say AI, inside the tile and clear of every button.
          const ai = await page.evaluate((sel) => {
            const visual = document.querySelector(sel); const b = visual && visual.querySelector('[data-call-ai-badge]');
            if (!b || getComputedStyle(b).display === 'none') return { ok: false, why: 'no AI mark on the tile' };
            const r = b.getBoundingClientRect(); const t = visual.getBoundingClientRect();
            if (!/^AI$/.test(b.textContent.trim()) || r.width < 8) return { ok: false, why: `AI mark reads "${b.textContent}" at ${r.width}px` };
            if (r.left < t.left || r.right > t.right || r.top < t.top || r.bottom > t.bottom) return { ok: false, why: 'AI mark sticks out of the tile' };
            for (const btn of visual.querySelectorAll('.pip-btn')) {
              const c = btn.getBoundingClientRect(); const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
              if (Math.max(r.left, cx - 14) < Math.min(r.right, cx + 14) && Math.max(r.top, cy - 14) < Math.min(r.bottom, cy + 14)) return { ok: false, why: `AI mark covers the ${btn.dataset.pip} button` };
            }
            return { ok: true };
          }, tileSel);
          if (!ai.ok) fails.push(`AI_LABEL ${ai.why}`);

          // FACE
          const face = await page.evaluate((sel) => {
            const visual = document.querySelector(sel); if (!visual) return { ok: false, why: 'no tile' };
            const r = visual.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            const img = visual.querySelector('.call-photo'); const win = visual.querySelector('[data-call-window]').getBoundingClientRect();
            return { inTile: !!hit && visual.contains(hit), photo: !!img && img.complete && img.naturalWidth > 0, fill: win.width * win.height / (r.width * r.height) };
          }, tileSel);
          if (!face.inTile) fails.push('FACE the tile centre is not his call window');
          if (!face.photo) fails.push('FACE the photo has not loaded');
          if (face.fill < 0.9) fails.push(`FACE the call window fills only ${(face.fill * 100).toFixed(0)}% of the tile`);

          // CONTROLS
          for (const name of ['expand', 'close', 'mute', 'greet']) {
            const b = await rectOf(page, `${tileSel} [data-pip="${name}"]`);
            if (!b || b.width < 44 - 0.5 || b.height < 44 - 0.5) fails.push(`CONTROLS ${name} is ${b ? `${b.width.toFixed(0)}x${b.height.toFixed(0)}` : 'missing'}, needs 44x44`);
          }

          // FOLLOWS: pad the page when it is shorter than 4 screens so there is 3 screens to scroll (the padding is added below the content).
          await page.evaluate((vh) => { const need = 4 * vh - document.documentElement.scrollHeight; if (need > 0) { const pad = document.createElement('div'); pad.style.height = `${need}px`; pad.setAttribute('aria-hidden', 'true'); document.body.append(pad); } }, vp.height);
          await scrollTo(page, 3 * vp.height);
          const scrolled = await page.evaluate(() => Math.round(window.scrollY));
          if (scrolled < 2.5 * vp.height) fails.push(`FOLLOWS only scrolled ${scrolled}px of ${3 * vp.height}`);
          await expect.poll(async () => {
            const r = await rectOf(page, tileSel); if (!r) return 'no tile';
            return r.left >= 0 && r.top >= 0 && r.right <= vp.width && r.bottom <= vp.height ? 'inside' : `outside ${JSON.stringify(r)}`;
          }, { message: 'FOLLOWS the tile is in the viewport after 3 screens' }).toBe('inside').catch((e) => fails.push(String(e.message).split('\n')[0].slice(0, 200)));

          // CLEAR: scroll each target to the middle of the screen and to the bottom; the tile must not sit on it.
          for (const target of ['[data-scooter-step]', '.button.primary']) {
            for (const where of ['center', 'end']) {
              await page.evaluate(async ([sel, block]) => {
                document.documentElement.style.scrollBehavior = 'auto';
                [...document.querySelectorAll(sel)].find((el) => !el.closest('[hidden]'))?.scrollIntoView({ block, behavior: 'instant' });
                await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
              }, [target, where]);
              const verdict = await expect.poll(async () => {
                const t = await rectOf(page, tileSel); const o = await page.evaluate((sel) => { const el = [...document.querySelectorAll(sel)].find((e) => !e.closest('[hidden]')); if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }, target);
                if (!t || !o) return 'missing';
                return overlapArea(t, o) === 0 ? 'clear' : `covers ${overlapArea(t, o)}px2`;
              }, { message: `CLEAR ${target} at ${where}`, timeout: 4000 }).toBe('clear').then(() => 'ok', (e) => String(e.message).split('\n')[0].slice(0, 200));
              if (verdict !== 'ok') fails.push(`CLEAR the tile covers ${target} (${where}): ${verdict}`);
            }
          }

          // SNAP: drag from the tile's middle into the opposite corner; it lands in a corner and the corner is remembered.
          await scrollTo(page, 0);
          const before = await page.evaluate(() => document.querySelector('[data-scooter-stage]').dataset.corner);
          const from = await rectOf(page, tileSel);
          const toCorner = before === 'tl' ? 'br' : 'tl';
          const header = await page.evaluate(() => document.querySelector('.site-header')?.getBoundingClientRect().height || 0);
          const dest = toCorner === 'tl' ? { x: 24, y: header + 24 } : { x: vp.width - 24, y: vp.height - 24 };
          await page.mouse.move(from.left + from.width / 2, from.top + from.height / 2);
          const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 40)}` : 'nothing'; }, [from.left + from.width / 2, from.top + from.height / 2]);
          await page.mouse.down();
          await page.mouse.move((from.left + dest.x) / 2, (from.top + dest.y) / 2, { steps: 6 });
          await page.mouse.move(dest.x, dest.y, { steps: 6 });
          await page.mouse.up();
          const snapped = await page.evaluate((key) => ({ corner: document.querySelector('[data-scooter-stage]').dataset.corner, saved: JSON.parse(sessionStorage.getItem(key) || '{}').corner }), PIP_KEY);
          if (snapped.corner !== toCorner) fails.push(`SNAP dragged to ${toCorner}, tile says ${snapped.corner} (pressed on ${hit}, tile was ${JSON.stringify(from)})`);
          if (snapped.saved !== toCorner) fails.push(`SNAP corner not remembered (sessionStorage says ${snapped.saved})`);
          await expect.poll(async () => {
            const r = await rectOf(page, tileSel); if (!r) return 'no tile';
            const nearX = r.left <= 32 || vp.width - r.right <= 32; const nearY = r.top <= header + 32 || vp.height - r.bottom <= 32;
            return nearX && nearY ? 'in a corner' : `not in a corner ${JSON.stringify(r)}`;
          }, { message: 'SNAP the tile rests in a corner' }).toBe('in a corner').catch((e) => fails.push(String(e.message).split('\n')[0].slice(0, 200)));

          expect(fails, fails.join('\n')).toEqual([]);
          expect(problems, problems.join('\n')).toEqual([]);
        } finally { await browser.close(); }
      });
    }
  }
  // The text-mode runs are what ships while the clips are on hold, so they cover phone, tablet and desktop.
  const greetRuns = [
    ...VIEWPORTS.map((vp) => ({ vp, textMode: false })),
    ...[VIEWPORTS[1], { name: '820', width: 820, height: 1180, touch: true }, VIEWPORTS[2]].map((vp) => ({ vp, textMode: true }))
  ];
  for (const { vp, textMode } of greetRuns) {
    test(`scooter PiP greet${textMode ? ' (text mode)' : ''}: ${browserName} ${vp.name}px`, async ({ playwright }) => {
      test.setTimeout(120_000);
      const browser = await playwright[browserName].launch();
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, isMobile: vp.touch && browserName === 'chromium', reducedMotion: 'no-preference' });
      const problems = [];
      try {
        await stubProviders(context, textMode ? 'off' : 'on', textMode ? 'off' : 'on');
        const page = await context.newPage(); page.setDefaultTimeout(20_000);
        const origin = new URL(BASE).origin;
        page.on('console', (m) => { if (m.type() === 'error' && !(textMode && /status of 404/.test(m.text()))) problems.push(`WALK_ERROR console: ${m.text().slice(0, 160)}`); });
        page.on('pageerror', (e) => problems.push(`WALK_ERROR pageerror: ${String(e.message).slice(0, 160)}`));
        page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(origin) && !(textMode && r.url().includes('/api/avatar/loop/'))) problems.push(`WALK_ERROR ${r.status()} ${new URL(r.url()).pathname}`); });
        const fails = [];

        // Step 1 is the profile gate (no profile saved): Greet plays the welcome and says the step-1 line.
        await page.goto(`${BASE}/practice/`, { waitUntil: 'load' });
        await page.waitForSelector('[data-scooter-stage].scooter-stage-session', { state: 'attached' });
        if (!(await page.evaluate(() => document.querySelector('[data-scooter-stage]').classList.contains('is-minimized')))) await page.click('[data-scooter-stage-toggle]');
        await page.waitForSelector('[data-scooter-stage].is-minimized .scooter-stage-visual'); // the section itself is 0 px high when minimized, so wait on the tile
        const line1 = await page.evaluate(() => document.querySelector('[data-scooter-step]')?.getAttribute('data-scooter-step') || '');
        if (!/^Step 1/.test(line1)) fails.push(`GREET the first heading's line is "${line1}"`);
        await page.evaluate(() => { const w = document.querySelector('[data-call-window]'); window.__states = [w.dataset.callState || '']; new MutationObserver(() => window.__states.push(w.dataset.callState || '')).observe(w, { attributes: true, attributeFilter: ['data-call-state'] }); });
        await page.click('.scooter-stage-session.is-minimized [data-pip="greet"]');
        if (textMode) {
          // No clip and no loop files: he answers in writing in the call screen, over his photo, and never speaks.
          await expect.poll(() => page.evaluate(() => document.querySelector('[data-pip-bubble-text]')?.textContent || ''), { message: 'GREET text reply' }).toContain(line1).catch(() => fails.push('GREET text mode: no written reply'));
          await page.waitForTimeout(1500);
          const call = await page.evaluate(() => { const w = document.querySelector('[data-call-window]'); const l = w.querySelector('[data-call-listen]'); const p = w.querySelector('.call-photo'); return { states: window.__states, listenShown: !!l && getComputedStyle(l).display !== 'none' && l.getBoundingClientRect().height > 0, photo: !!p && p.complete && p.naturalWidth > 0 && p.getBoundingClientRect().height > 0 }; });
          if (call.states.includes('speaking')) fails.push(`GREET text mode: he "spoke" with no clip (${JSON.stringify(call.states)})`);
          if (call.listenShown) fails.push('GREET text mode: an empty video box is on screen');
          if (!call.photo) fails.push('GREET text mode: his photo does not show');
        } else {
          await expect.poll(() => page.evaluate(() => document.querySelector('[data-call-window]').dataset.callState || ''), { message: 'GREET welcome moment is speaking', timeout: 8000 }).toMatch(/speaking/).catch((e) => fails.push(String(e.message).split('\n')[0].slice(0, 200)));
        }
        const said = await page.evaluate(() => document.querySelector('[data-pip-bubble-text]')?.textContent || '');
        if (!said.includes(line1)) fails.push(`GREET bubble says "${said.slice(0, 120)}", wanted the step-1 line`);
        if (!(await page.evaluate(() => !document.querySelector('[data-pip-bubble]').hidden))) fails.push('GREET the bubble is not showing');

        // Step 2: with a saved profile the first practice question is the step; answering moves to the next, and he says its line.
        await page.evaluate(() => {
          localStorage.setItem('west-peek-pitch-lab.founder-profile.v1', JSON.stringify({ name: 'TEST Founder', email: 'test-founder@example.com', companyName: 'TEST Co', website: '' }));
          localStorage.setItem('west-peek-pitch-lab.deck-context.v1', JSON.stringify({ deck_provided: false, deck_context_used: false }));
        });
        await page.goto(`${BASE}/practice/`, { waitUntil: 'load' });
        await page.waitForSelector('#practice-step-title');
        const q1 = await page.evaluate(() => document.querySelector('#practice-step-title').getAttribute('data-scooter-step'));
        // A timeline of what the press did, printed only when the bubble stays empty: which events reached the page, and where the tile was at each.
        await page.evaluate(() => {
          window.__pipLog = []; const stageEl = document.querySelector('[data-scooter-stage]');
          for (const type of ['pointerdown', 'pointerup', 'click', 'focusin']) document.addEventListener(type, (e) => { const t = stageEl.querySelector('.scooter-stage-visual').getBoundingClientRect(); window.__pipLog.push(`${type}@${Math.round(performance.now() % 100000)} on ${e.target.tagName}${e.target.dataset?.pip ? `[${e.target.dataset.pip}]` : ''} tile=${Math.round(t.left)},${Math.round(t.top)} corner=${stageEl.dataset.corner}`); }, true);
        });
        await page.click('.scooter-stage-session [data-pip="greet"]:visible');
        await expect.poll(() => page.evaluate(() => document.querySelector('[data-pip-bubble-text]').textContent), { message: 'GREET says the question 1 line' }).toContain(q1).catch(async (e) => fails.push(`${String(e.message).split('\n')[0].slice(0, 80)}: bubble said "${(await page.evaluate(() => document.querySelector('[data-pip-bubble-text]').textContent)).slice(0, 120)}" hidden=${await page.evaluate(() => document.querySelector('[data-pip-bubble]').hidden)} stage=${await page.evaluate(() => document.querySelector('[data-scooter-stage]').className)} prefs=${await page.evaluate((k) => sessionStorage.getItem(k), PIP_KEY)} bubbles=${await page.locator('[data-pip-bubble-text]').count()} greets=${await page.locator('[data-pip=greet]:visible').count()} focus=${await page.evaluate(() => document.activeElement?.tagName)} timeline=[${(await page.evaluate(() => window.__pipLog || [])).join(' | ')}]`));
        await page.fill('#answer', 'A guided pitch practice room for pre-seed founders who need a clearer story they can repeat in one breath.');
        await page.click('[data-next-question]');
        await page.waitForFunction((was) => document.querySelector('#practice-step-title')?.getAttribute('data-scooter-step') !== was, q1);
        const q2 = await page.evaluate(() => document.querySelector('#practice-step-title').getAttribute('data-scooter-step'));
        await expect.poll(() => page.evaluate(() => document.querySelector('[data-pip-bubble-text]').textContent), { message: 'GREET says the next question line', timeout: 6000 }).toContain(q2).catch(async (e) => fails.push(`${String(e.message).split('\n')[0].slice(0, 80)}: bubble said "${(await page.evaluate(() => document.querySelector('[data-pip-bubble-text]').textContent)).slice(0, 120)}" hidden=${await page.evaluate(() => document.querySelector('[data-pip-bubble]').hidden)} stage=${await page.evaluate(() => document.querySelector('[data-scooter-stage]').className)} prefs=${await page.evaluate((k) => sessionStorage.getItem(k), PIP_KEY)} bubbles=${await page.locator('[data-pip-bubble-text]').count()} greets=${await page.locator('[data-pip=greet]:visible').count()} focus=${await page.evaluate(() => document.activeElement?.tagName)}`));
        if (q1 === q2) fails.push('GREET the next question has the same line as the first');

        expect(fails, fails.join('\n')).toEqual([]);
        expect(problems, problems.join('\n')).toEqual([]);
      } finally { await browser.close(); }
    });
  }
}
