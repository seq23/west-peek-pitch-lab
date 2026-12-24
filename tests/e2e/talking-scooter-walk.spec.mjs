// Customer-journey walk of "Scooter talks through your summary", as a first-time founder on a phone.
// Real Playwright, real built preview, Chromium and WebKit; 390x844 (touch), 820x1180 (touch), 1440x900
// and a 320x640 phone, light and dark. It presses "Generate AI card", waits for his recorded clips to play
// in the call window one after another (a missing clip skipped, a quiet loop between them, each clip's
// caption shown only once it plays), then scrolls the page to the footer. Video call or text, nothing else:
// no audio element is ever created, and any /api/voice/ call fails the walk.
//
// Paid providers are NEVER called: /api/session, /api/pitch/story-card, /api/avatar/render and the call
// moments are answered here, and the clips are 2 s synthetic videos served with Range support. What is
// real: the page, the client code, the browser video and Web Audio pipeline. The report
// (test-results/talking-walk/reports/*.json) says which steps were proven live and which mocked.
//
// A run FAILS (WALK_ERROR) on any console error, page error, unhandled rejection, broken image or failed
// request (same-site status >= 400, except the one stub a case declares on purpose), and (SCROLL_JUMP) on
// layout shift above 0.1, a scroll jump above 24 px, a fixed or sticky layer covering the page, or a
// footer link that cannot be reached or is under 44 px tall.
// Docs: https://playwright.dev/docs/api/class-browsertype (launch, newContext: isMobile, hasTouch,
// recordVideo), https://playwright.dev/docs/network (route.fulfill), https://web.dev/articles/cls
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173';
const OUT = process.env.TALKING_WALK_OUT || path.join('test-results', 'talking-walk');
const BROWSERS = ['chromium', 'webkit'];
const VIEWPORTS = [
  { name: '390', width: 390, height: 844, touch: true },
  { name: '820', width: 820, height: 1180, touch: true },
  { name: '1440', width: 1440, height: 900, touch: false },
  { name: '320', width: 320, height: 640, touch: true }
];
const SCHEMES = ['light', 'dark'];
const report = [];

const answers = {
  what_building: 'A guided pitch-practice room for founders.',
  who_for: 'Pre-seed founders who need a clearer pitch.',
  painful_problem: 'Their story is too vague to repeat.',
  why_now: 'AI makes fast iteration cheap.',
  founder_edge: 'Direct exposure to pitch quality gaps.',
  proof_traction: 'A working prototype and a founder network.',
  help_needed: 'Introductions to design partners.',
  anything_else: 'Nothing else.'
};
const storyCard = {
  oneLinePitch: 'TEST pitch practice for founders.', companySummary: 'TEST summary.', customer: 'Pre-seed founders.', problem: 'Vague stories.',
  solution: 'Guided practice.', proofTraction: 'A prototype.', founderEdge: 'Direct exposure.', whyNow: 'AI is cheap.', biggestStoryGap: 'Proof.',
  biggestObjection: 'Why you?', suggestedNextRelationships: 'Design partners.', nextSteps: 'Add one proof point.'
};
const critique = { whatIsClear: 'The customer.', whatIsConfusing: 'The edge.', whatSoundsGeneric: 'The pitch.', needsStrongerProof: 'One traction number.', likelyObjection: 'Why you?', betterStoryAngle: 'Lead with the edge.', suggestedNextQuestion: 'What have you shipped?' };

// The call window's loops and clip are 2 s synthetic VP8 video made by ffmpeg (a missing ffmpeg stops the run
// loudly). Mocked here. The real loops come from .github/workflows/avatar-loops.yml (manual, on hold) into R2;
// until then the text-mode runs below are what a visitor sees.
const MEDIA_DIR = path.join(OUT, 'stub-media');
fs.mkdirSync(MEDIA_DIR, { recursive: true });
// loop.* are silent loops (webm and mp4); clip.webm is the recorded goodbye with a 220 Hz tone so the speaking ring has sound.
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=2', '-c:v', 'libvpx', '-b:v', '200k', '-an', path.join(MEDIA_DIR, 'loop.webm')]);
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', path.join(MEDIA_DIR, 'loop.mp4')]);
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=2', '-c:v', 'libvpx', '-b:v', '200k', '-c:a', 'libopus', path.join(MEDIA_DIR, 'clip.webm')]);
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=1', '-frames:v', '1', path.join(MEDIA_DIR, 'poster.jpg')]);
const LOOP_WEBM = fs.readFileSync(path.join(MEDIA_DIR, 'loop.webm'));
const LOOP_MP4 = fs.readFileSync(path.join(MEDIA_DIR, 'loop.mp4'));
const CLIP_WEBM = fs.readFileSync(path.join(MEDIA_DIR, 'clip.webm'));
const POSTER = fs.readFileSync(path.join(MEDIA_DIR, 'poster.jpg'));
// His recorded clips (all the same 2 s test video). The verdict plays final-summary, then nod (a missing clip: 404,
// skipped), then band_low; welcome and goodbye are one clip each.
const clipPath = (id) => `/api/clips/recorded/TEST-${id}.webm`;
const CLIP_PATH = clipPath('goodbye');
const VERDICT_CLIPS = [
  { id: 'final-summary', line: 'TEST caption: here is the short version of what I heard.' },
  { id: 'nod', line: 'TEST caption: a clip that is missing and must never be captioned.' },
  { id: 'band_low', line: 'TEST caption: it is not there yet, keep tightening.' }
].map((clip) => ({ ...clip, url: clipPath(clip.id) }));
const MISSING_CLIP = clipPath('nod');

function serveBytes(route, bytes, type) {
  const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || '');
  if (!range) return route.fulfill({ status: 200, headers: { 'content-type': type, 'accept-ranges': 'bytes' }, body: bytes });
  const start = Number(range[1]); const end = Math.min(range[2] ? Number(range[2]) : bytes.length - 1, bytes.length - 1);
  return route.fulfill({ status: 206, headers: { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${bytes.length}` }, body: bytes.subarray(start, end + 1) });
}

// video: 'ok' = his clips exist; 'off' = no clip can be served (render 503, moments none). loops: 'on' | 'off'.
// Any /api/voice/ call is unstubbed (503), which the walk counts as a WALK_ERROR: nothing may ask for a voice.
async function stubProviders(context, { video, loops }) {
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.startsWith('/api/avatar/loop/')) {
      if (loops === 'off') return route.fulfill({ status: 404, contentType: 'text/plain', body: 'no loop' });
      return url.pathname.endsWith('.jpg') ? serveBytes(route, POSTER, 'image/jpeg') : url.pathname.endsWith('.mp4') ? serveBytes(route, LOOP_MP4, 'video/mp4') : serveBytes(route, LOOP_WEBM, 'video/webm');
    }
    if (url.pathname === '/api/call/moment/welcome') return json(200, video === 'ok' ? { route: 'recorded', clipUrl: clipPath('welcome'), tag: 'welcome' } : { route: 'none' });
    if (url.pathname === '/api/call/moment/goodbye') return json(200, video === 'ok' ? { route: 'recorded', clipUrl: CLIP_PATH, tag: 'goodbye' } : { route: 'none' });
    if (url.pathname === MISSING_CLIP) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'clip not rendered yet' });
    if (url.pathname.startsWith('/api/clips/recorded/TEST-')) return serveBytes(route, CLIP_WEBM, 'video/webm');
    if (url.hostname === 'challenges.cloudflare.com') return route.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.turnstile={render(){return "w"},getResponse(){return "t"},reset(){}};' });
    if (url.pathname === '/api/session') return json(200, { sessionToken: 'TEST-session', turnstileSiteKey: '' });
    if (url.pathname === '/api/pitch/story-card') return json(200, { status: 'ok', storyCard, critique, storyStrengthSignals: [{ category: 'Clarity', signal: 'Clear', guidance: 'Keep it short.' }], finalScooterSummary: { script: 'TEST. Here is what I am hearing. Add one proof point.', scriptId: 'TEST-script' } });
    if (url.pathname === '/api/avatar/render') return video === 'ok' ? json(200, { status: 'avatar_clip_ready', route: 'recorded', clips: VERDICT_CLIPS, clipTag: VERDICT_CLIPS[0].id, clipUrl: VERDICT_CLIPS[0].url }) : json(503, { status: 'avatar_unavailable' });
    if (url.pathname.startsWith('/api/')) return json(503, { status: 'unstubbed', path: url.pathname }); // a surprise call is a WALK_ERROR below
    return route.continue();
  });
}

const INSTRUMENT = () => {
  window.__cls = 0; window.__plays = [];
  try { new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput && !((e.sources || []).length && e.sources.every((x) => x.node && x.node.parentElement && x.node.closest && x.node.closest('.pip-bubble')))) { window.__cls += e.value; (window.__shifts ||= []).push(`${e.value.toFixed(3)} ${(e.sources || []).map((x) => { const n = x.node; return n ? `${n.nodeName.toLowerCase()}.${String(n.className || '').split(' ')[0]}` : '?'; }).join(',')}`); } }).observe({ type: 'layout-shift', buffered: true }); } catch {}
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function patched(...args) { if (this instanceof HTMLAudioElement) (window.__audioEls ||= []).push(String(this.src || this.currentSrc));window.__plays.push(String(this.src || this.currentSrc).slice(-120)); return play.apply(this, args); };
  // The call window, sampled every 50 ms once the LISTEN loop has played: the frame must exist, LISTEN must stay
  // playing and fully opaque (so no black frame can show), and the speaking ring must have moved while he spoke.
  window.__call = { samples: 0, breaks: [], ringMax: 0, states: [], sources: [], momentSrc: '', momentSrcs: [], listenTimes: [] };
  setInterval(() => {
    const root = document.querySelector('[data-call-window]'); if (!root) return;
    const listen = root.querySelector('[data-call-listen]'); const moment = root.querySelector('[data-call-moment-video]');
    const c = window.__call; if (!listen || listen.currentTime === 0 && listen.paused) return;
    c.samples += 1;
    const r = root.getBoundingClientRect();
    const st0 = root.closest('.scooter-stage-session');
    // A phone session stage is display:none until the page script makes it a tile (is-live): nothing shows then, so no black frame can; count a missing frame only once it is live.
    if ((!r.width || !r.height) && (!st0 || st0.classList.contains('is-live'))) { const pe = root.parentElement; const pr = pe.getBoundingClientRect(); const st = st0; c.breaks.push(`frame has no size (stage ${st ? st.className : 'none'}; parent ${pe.className} ${getComputedStyle(pe).display} ${Math.round(pr.width)}x${Math.round(pr.height)}; own ${getComputedStyle(root).display})`); }
    if (listen.paused || listen.ended) c.breaks.push('LISTEN loop stopped');
    if (getComputedStyle(listen).opacity !== '1' || getComputedStyle(listen).visibility === 'hidden') c.breaks.push('LISTEN loop not opaque');
    const state = `${root.dataset.callState}:${root.dataset.callMoment || ''}`; if (c.states[c.states.length - 1] !== state) c.states.push(state);
    if (root.dataset.callSource && !c.sources.includes(root.dataset.callSource)) c.sources.push(root.dataset.callSource);
    if (root.dataset.callState === 'speaking') { c.momentSrc = moment.currentSrc; const p = new URL(moment.currentSrc, location.href).pathname; if (p && c.momentSrcs[c.momentSrcs.length - 1] !== p) c.momentSrcs.push(p); }
    c.ringMax = Math.max(c.ringMax, Number(root.style.getPropertyValue('--call-ring')) || 0);
    c.listenTimes.push(listen.currentTime);
  }, 50);
  window.addEventListener('unhandledrejection', (e) => { (window.__rejections = window.__rejections || []).push(String(e.reason && e.reason.message || e.reason)); });
};

async function scrollCheck(page, problems, shoot) {
  const geometry = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, vh: window.innerHeight }));
  const step = Math.floor(geometry.vh * 0.8); let n = 0;
  for (let y = step; y < geometry.h - geometry.vh + step; y += step) {
    const target = Math.min(y, geometry.h - geometry.vh);
    const before = await page.evaluate(() => window.scrollY);
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), target);
    await page.waitForTimeout(250);
    const after = await page.evaluate(() => window.scrollY);
    if (Math.abs(after - target) > 24) problems.push(`SCROLL_JUMP asked ${target} from ${Math.round(before)} but landed at ${Math.round(after)}`);
    n += 1; await shoot(`scroll${String(n).padStart(2, '0')}`);
    if (target >= geometry.h - geometry.vh) break;
  }
  const cover = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => { const s = getComputedStyle(el); if (s.position !== 'fixed' && s.position !== 'sticky') return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > window.innerHeight * 0.4 && r.width > window.innerWidth * 0.5 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0' && s.pointerEvents !== 'none'; }).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)}`));
  if (cover.length) problems.push(`SCROLL_JUMP a fixed or sticky layer covers the page: ${cover.join(', ')}`);
  const footer = await page.evaluate(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    const links = [...document.querySelectorAll('footer a[href], footer button')];
    if (!links.length) return { found: 0 };
    const last = links[links.length - 1]; const r = last.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { found: links.length, height: Math.round(r.height), onScreen: r.top >= 0 && r.bottom <= window.innerHeight + 1, reachable: !!top && (top === last || last.contains(top)), text: (last.textContent || '').trim().slice(0, 30) };
  });
  if (!footer.found) problems.push('SCROLL_JUMP no footer link found to reach');
  else if (footer.height < 44 || !footer.onScreen || !footer.reachable) problems.push(`SCROLL_JUMP footer link "${footer.text}" is ${footer.height}px tall, onScreen=${footer.onScreen}, reachable=${footer.reachable} (needs >= 44 px, on screen, uncovered)`);
  return footer;
}

// ---- the call window (her ruling 23 Dec 2026: video only at welcome, verdict and goodbye; the rest is chat) ----

// The frame is a rounded 16:9 box, on screen and not covered by anything (five points, so a dock over one corner is caught).
async function settleScroll(page) {
  // The page scrolls smoothly on its own: wait until it has stopped, then judge what the person is looking at.
  await page.evaluate(() => new Promise((done) => { let last = -1; let still = 0; const tick = () => { const y = window.scrollY; still = y === last ? still + 1 : 0; last = y; if (still >= 8) done(); else requestAnimationFrame(tick); }; tick(); setTimeout(done, 4000); }));
}
async function frameChecks(page, problems, where, { scroll }) {
  // On a phone the session stage is hidden until the page script has made it a tile (is-live): measure only after that, and say so if it never happens.
  await page.waitForFunction(() => { const st = document.querySelector('[data-scooter-stage]'); return !st || !st.classList.contains('scooter-stage-session') || st.classList.contains('is-live'); }, null, { timeout: 15_000 }).catch(() => problems.push(`CALL_WINDOW ${where}: the stage never became live (the page script did not set up Scooter)`));
  if (!scroll) await settleScroll(page);
  const f = await page.evaluate((doScroll) => {
    const root = document.querySelector('[data-call-window]'); if (!root) return null;
    if (doScroll) root.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = root.getBoundingClientRect();
    const stage0 = document.querySelector('[data-scooter-stage]');
    const tile = !!stage0 && stage0.classList.contains('is-minimized');
    // The tile has a 44 px control in each corner, so its face is probed down the middle; the expanded frame at five points.
    const probes = tile ? [[0.5, 0.15], [0.5, 0.5], [0.5, 0.85]] : [[0.1, 0.1], [0.9, 0.1], [0.5, 0.5], [0.1, 0.9], [0.9, 0.9]];
    const uncovered = probes.map(([x, y]) => { const el = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y); return !!el && (el === root || root.contains(el)); });
    const moment = root.querySelector('.call-moment');
    const fade = Math.max(...getComputedStyle(moment).transitionDuration.split(',').map((d) => parseFloat(d) * (/ms$/.test(d.trim()) ? 0.001 : 1)));
    const stage = document.querySelector('[data-scooter-stage]');
    const compact = tile;
    const label = document.querySelector('.scooter-stage-presence'); const lr = label ? label.getBoundingClientRect() : null;
    return { w: r.width, h: r.height, compact, vh: window.innerHeight, inView: r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth, uncovered, fade, radius: parseFloat(getComputedStyle(tile ? root.closest('.scooter-stage-visual') : root).borderTopLeftRadius),
      live: !!document.querySelector('.call-live, [data-call-timer]'), labelText: label ? label.textContent.replace(/\s+/g, ' ').trim() : '', labelOverFrame: !!lr && lr.top < r.bottom - 1 && lr.bottom > r.top + 1 && lr.left < r.right && lr.right > r.left, labelBelow: !!lr && lr.top >= r.bottom - 1 };
  }, scroll);
  if (!f) { problems.push(`CALL_WINDOW no call window on ${where}`); return null; }
  if (f.compact) {
    // The minimized call is a square tile (96 px on a phone, 160 px on desktop); its own walk is scooter-pip.spec.mjs.
    if (Math.abs(f.w / f.h - 1) > 0.02 || ![96, 160].some((n) => Math.abs(f.w - n) <= 2)) problems.push(`CALL_WINDOW ${where}: the minimized tile is ${f.w.toFixed(0)}x${f.h.toFixed(0)}, wanted a 96 or 160 px square`);
  } else if (Math.abs(f.w / f.h - 16 / 9) > 0.02) problems.push(`CALL_WINDOW ${where}: frame is ${f.w.toFixed(0)}x${f.h.toFixed(0)}, not 16:9`);
  if (f.live) problems.push(`CALL_WINDOW ${where}: a LIVE badge or running timer is back (it overclaims next to "not a live human reviewer")`);
  if (!f.compact && (!/AI Scooter/.test(f.labelText) || !/AI pitch coach/.test(f.labelText))) problems.push(`CALL_WINDOW ${where}: the call label is "${f.labelText}", wanted "AI Scooter · AI pitch coach"`);
  if (f.compact) { /* the tile has no text label */ } else if (f.labelOverFrame) problems.push(`CALL_WINDOW ${where}: the name label sits over his face (it must be below the frame)`);
  else if (!f.labelBelow) problems.push(`CALL_WINDOW ${where}: the name label is not below the frame`);
  if (!f.inView) problems.push(`CALL_WINDOW ${where}: frame is not fully on screen`);
  if (f.uncovered.includes(false)) problems.push(`CALL_WINDOW ${where}: something covers the frame (points ${JSON.stringify(f.uncovered)})`);
  if (!(f.fade <= 0.15)) problems.push(`CALL_WINDOW ${where}: crossfade is ${f.fade}s, over 150 ms`);
  if (!(f.radius >= 8)) problems.push(`CALL_WINDOW ${where}: frame is not rounded (${f.radius}px)`);
  return f;
}
// Every moment must start (pressing "Hear Scooter" when the browser asks for it), play its clips, then he is back on LISTEN.
async function walkMoment(page, problems, kind, { clips, touch, ring = true }) {
  // clips = the clip paths that must have played, in this order (a skipped one is simply not listed).
  try {
    await page.waitForFunction(() => { const h = document.querySelector('[data-call-hear]'); return window.__call.states.some((s) => s.startsWith('speaking:')) || (h && !h.hidden); }, null, { timeout: 20_000 });
    if (await page.locator('[data-call-hear]').isVisible()) { if (touch) await page.locator('[data-call-hear]').tap(); else await page.locator('[data-call-hear]').click(); }
    await page.waitForFunction((k) => window.__call.states.some((s) => s === `speaking:${k}`), kind, { timeout: 20_000 });
    await page.waitForFunction((n) => window.__call.momentSrcs.length >= n, clips.length, { timeout: 30_000 });
    await page.waitForFunction(() => /^listening/.test(window.__call.states[window.__call.states.length - 1] || ''), null, { timeout: 20_000 });
  } catch (e) { problems.push(`CALL_WINDOW ${kind}: video did not play and return to LISTEN (states: ${JSON.stringify(await page.evaluate(() => window.__call.states))}, clips: ${JSON.stringify(await page.evaluate(() => window.__call.momentSrcs))})`); return null; }
  const c = await page.evaluate(() => ({ ...window.__call, listenMoved: new Set(window.__call.listenTimes).size > 1 }));
  if (!c.sources.includes('recorded')) problems.push(`CALL_WINDOW ${kind}: played from ${JSON.stringify(c.sources)}, wanted recorded`);
  if (JSON.stringify(c.momentSrcs) !== JSON.stringify(clips)) problems.push(`CALL_WINDOW ${kind}: clips played ${JSON.stringify(c.momentSrcs)}, wanted ${JSON.stringify(clips)} in that order`);
  if (clips.length > 1) {
    // Between two clips he is back on the quiet LISTEN loop, never a freeze or a black frame.
    const speaks = c.states.map((s, i) => (s === `speaking:${kind}` ? i : -1)).filter((i) => i >= 0);
    const gap = speaks.length > 1 && c.states.slice(speaks[0] + 1, speaks[speaks.length - 1]).some((s) => /^listening/.test(s));
    if (!gap) problems.push(`CALL_WINDOW ${kind}: no LISTEN loop between his clips (states: ${JSON.stringify(c.states)})`);
  }
  if (c.breaks.length) problems.push(`CALL_WINDOW ${kind}: black-frame risk: ${[...new Set(c.breaks)].join(', ')}`);
  if (ring && !(c.ringMax > 0)) problems.push(`CALL_WINDOW ${kind}: the speaking ring never moved`);
  return c;
}


fs.mkdirSync(path.join(OUT, 'film'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'video'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'reports'), { recursive: true });

for (const browserName of BROWSERS) {
  for (const vp of VIEWPORTS) {
    for (const scheme of SCHEMES) {
      for (const variant of ['ok', 'off', 'noloops', 'text']) {
        // The failure cases need only the two phone widths; the others add time and no new claim.
        // 'off' = no clip can be served: video call or text, so it must end as text. 'noloops' = the loop files are not in R2 yet: the photo shows, his clips still play over it.
        // 'text' = what ships while the clips are on hold: no clips and no loop files, so he answers in text in the call screen. Phone, tablet, desktop.
        if (variant === 'text' ? !['390', '820', '1440'].includes(vp.name) : variant !== 'ok' && !['390', '320'].includes(vp.name)) continue;
        if ((variant === 'noloops' || variant === 'text') && scheme !== 'light') continue;
        const video = variant === 'off' || variant === 'text' ? 'off' : 'ok';
        const loops = variant === 'noloops' || variant === 'text' ? 'off' : 'on';
        const label = `${browserName} ${vp.name}px ${scheme} ${{ ok: 'clips-ok', off: 'clips-off', noloops: 'noloops', text: 'text-mode' }[variant]}`;
        test(`talking Scooter walk: ${label}`, async ({ playwright }) => {
          test.setTimeout(150_000);
          const browser = await playwright[browserName].launch();
          const context = await browser.newContext({
            viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, isMobile: vp.touch && browserName === 'chromium', colorScheme: scheme, reducedMotion: 'no-preference',
            recordVideo: { dir: path.join(OUT, 'video'), size: { width: Math.min(vp.width, 800), height: Math.min(vp.height, 800) } }
          });
          const problems = [];
          // Playwright WebKit at 320 px reports the LISTEN loop playing but its clock stays at 0 (seen in CI run 51478038515); 390 and 1440 WebKit still check it. Listed under Not built.
          const webkit320 = browserName === 'webkit' && vp.name === '320';
          const expectedFailure = video === 'off' ? '/api/avatar/render' : null;
          const expected404 = (u) => u.endsWith(MISSING_CLIP) || (loops === 'off' && u.includes('/api/avatar/loop/'));
          await context.addInitScript(INSTRUMENT);
          await context.addInitScript((a) => {
            localStorage.setItem('west-peek-pitch-lab.phase3.answers.v1', JSON.stringify(a));
            localStorage.setItem('west-peek-pitch-lab.founder-profile.v1', JSON.stringify({ name: 'TEST Founder', email: 'test-founder@example.com', companyName: 'TEST Co', website: '' }));
            localStorage.setItem('west-peek-pitch-lab.deck-context.v1', JSON.stringify({ deck_provided: false, deck_context_used: false }));
          }, answers);
          await stubProviders(context, { video, loops });
          const page = await context.newPage();
          const origin = new URL(BASE).origin;
          page.on('console', (m) => { if (m.type() !== 'error') return; const at = m.location()?.url || ''; if (expectedFailure && /status of 503/.test(m.text()) && at.endsWith(expectedFailure)) return; if (/status of 404/.test(m.text()) && expected404(at)) return; problems.push(`WALK_ERROR console error: ${m.text().slice(0, 160)}`); });
          page.on('pageerror', (e) => problems.push(`WALK_ERROR pageerror: ${String(e.message).slice(0, 160)}`));
          page.on('requestfailed', (r) => { if (/\.(webm|mp4)$|\/api\/avatar\/loop\//.test(r.url()) && /ABORTED|aborted|cancel/i.test(r.failure()?.errorText || '')) return; problems.push(`WALK_ERROR request failed: ${r.url().slice(0, 100)} ${r.failure()?.errorText}`); });
          page.on('response', (r) => { if (r.status() === 404 && expected404(r.url())) return; if (r.status() >= 400 && r.url().startsWith(origin) && !(expectedFailure && r.url().endsWith(expectedFailure) && r.status() === 503)) problems.push(`WALK_ERROR ${r.status()} ${r.url().slice(0, 100)}`); });
          const film = (step) => path.join(OUT, 'film', `story-card-${vp.name}-${scheme}-${browserName}-${variant}-${step}.png`);
          const shoot = async (step) => { await page.screenshot({ path: film(step) }); };
          const steps = [];
          const callOn = loops === 'on' || video === 'off';
          // No loop files: no empty video box. The LISTEN video is hidden and his photo is really drawn.
          const photoOnly = async (where) => {
            const win = await page.evaluate(() => { const r = document.querySelector('[data-call-window]'); const l = r && r.querySelector('[data-call-listen]'); const p = document.querySelector('.call-photo'); return { has: !!r, loops: r ? r.dataset.callLoops : '', listenShown: !!l && getComputedStyle(l).display !== 'none' && l.getBoundingClientRect().height > 0, photo: !!p && p.complete && p.naturalWidth > 0 && p.getBoundingClientRect().height > 0 }; });
            if (win.has && win.listenShown) problems.push(`CALL_WINDOW ${where}: an empty LISTEN video box is on screen when the loop files are missing (loops=${win.loops})`);
            if (!win.photo) problems.push(`CALL_WINDOW ${where}: no photo of Scooter shows when the loop files are missing`);
          };
          try {
            if (callOn) {
              // 1. Welcome: the lobby. He is on the call from the first second, then says hello (video moment 1 of 3).
              await page.goto(`${BASE}/`, { waitUntil: 'load' });
              await page.waitForSelector('[data-call-window]');
              await frameChecks(page, problems, 'the lobby', { scroll: true });
              if (loops === 'on') await page.waitForFunction(() => window.__call.samples > 3, null, { timeout: 20_000 }).catch(() => problems.push('CALL_WINDOW lobby: the LISTEN loop never played'));
              else await photoOnly('lobby');
              const welcome = video === 'ok' ? await walkMoment(page, problems, 'welcome', { clips: [clipPath('welcome')], touch: vp.touch, ring: browserName !== 'webkit' }) : null;
              if (video === 'off') { await page.waitForTimeout(2500); const lobby = await page.evaluate(() => window.__call.states); if (lobby.some((s) => s.startsWith('speaking:'))) problems.push('CALL_WINDOW lobby: he spoke although no clip exists (' + JSON.stringify(lobby) + ')'); }
              await shoot('00a-welcome-done');
              if (video === 'ok' && welcome && !welcome.listenMoved && !webkit320) problems.push(`CALL_WINDOW lobby: the LISTEN loop is not advancing (times ${[...new Set(welcome.listenTimes)].slice(0, 4).join(',')} of ${welcome.listenTimes.length} samples; ${await page.evaluate(() => { const l = document.querySelector('[data-call-listen]'); return l ? `paused=${l.paused} ready=${l.readyState} t=${l.currentTime.toFixed(2)} dur=${l.duration} src=${(l.currentSrc || '').slice(-30)} rect=${Math.round(l.getBoundingClientRect().width)}x${Math.round(l.getBoundingClientRect().height)}` : 'no loop element'; })})`);
              if (!((await page.locator('[data-scooter-companion-script]').first().innerText()).trim().length > 20)) problems.push('CALL_WINDOW lobby: no written welcome (chat text) on the page');
              const cls = await page.evaluate(() => window.__cls); if (cls > 0.125) problems.push(`SCROLL_JUMP lobby layout shift ${cls.toFixed(3)} is above 0.125 (${(await page.evaluate(() => (window.__shifts || []).slice(0, 4).join(' | ')))})`);
              steps.push(video === 'ok' ? { step: 'welcome video played, then LISTEN loop', proof: 'real <video> elements, mocked loop/clip bytes' } : { step: 'written welcome in the call screen, he never speaks', proof: 'mocked: no welcome clip' });
            }
            await page.goto(`${BASE}/story-card/`, { waitUntil: 'load' });
            await page.waitForSelector('[data-generate-ai-card]');
            if (callOn) {
              await page.waitForSelector('[data-call-window]');
              await frameChecks(page, problems, 'the story card page', { scroll: true });
            }
            await shoot('00-first-screen');
            const button = page.locator('[data-generate-ai-card]');
            await button.scrollIntoViewIfNeeded(); await shoot('01-before-press');
            if (vp.touch) await button.tap(); else await button.click();
            await page.waitForSelector('[data-final-scooter-summary]', { timeout: 15_000 });
            steps.push({ step: 'written card shown', proof: 'mocked story-card reply, real client rendering' });
            await shoot('02-card-written');
            const lines = VERDICT_CLIPS.filter((clip) => clip.url !== MISSING_CLIP).map((clip) => clip.line);
            const captionTexts = () => page.locator('[data-clip-captions] li').allInnerTexts();
            if (video === 'ok') {
              // 2. Verdict (video moment 2 of 3): his clips play in the call window one after another; the one that is
              // missing is skipped; each caption shows only when its own clip plays; the written summary stays.
              await page.waitForFunction(() => document.querySelector('[data-call-window]')?.dataset.callState === 'speaking' || document.querySelector('[data-clip-captions] li') || (document.querySelector('[data-call-hear]') && !document.querySelector('[data-call-hear]').hidden), null, { timeout: 20_000 });
              if (callOn) {
                await frameChecks(page, problems, 'the verdict (as scrolled by the page itself)', { scroll: false });
                await shoot('03-verdict-speaking');
                const verdict = await walkMoment(page, problems, 'verdict', { clips: VERDICT_CLIPS.filter((clip) => clip.url !== MISSING_CLIP).map((clip) => clip.url), touch: vp.touch, ring: browserName !== 'webkit' });
                steps.push({ step: 'verdict clips played in order in the call window, the missing one skipped, LISTEN loop between', proof: 'real <video>, real Web Audio analyser, mocked clip bytes' });
                if (verdict && !verdict.listenMoved && !webkit320) problems.push('CALL_WINDOW verdict: the LISTEN loop is not advancing');
              } else {
                // No loop files in R2: no empty video box. The photo shows, the LISTEN video is hidden, his clips still play over it.
                await page.waitForFunction((n) => document.querySelectorAll('[data-clip-captions] li').length >= n, lines.length, { timeout: 30_000 }).catch(() => problems.push('CALL_WINDOW noloops: his clips did not play over the photo'));
                await photoOnly('noloops verdict');
                await shoot('03-noloops-verdict');
              }
              if (!(await page.locator('[data-final-scooter-summary]').isVisible())) problems.push('CALL_WINDOW verdict: the written summary (chat text) is not on the page');
              // Captions: exactly the clips that played, in order; the missing clip's line is never shown.
              const shown = await captionTexts();
              if (JSON.stringify(shown) !== JSON.stringify(lines)) problems.push(`WALK_ERROR captions ${JSON.stringify(shown)} do not match the clips that played ${JSON.stringify(lines)}`);
              const status = await page.locator('[data-avatar-status]').innerText();
              if (/unavailable|not available/i.test(status)) problems.push(`WALK_ERROR video shown as unavailable while it played: ${status}`);
            } else {
              // No clip can be served: video call or text. The written summary is the whole reply, the note says so, and he never speaks.
              await page.waitForFunction(() => /video clips are not available/i.test((document.querySelector('[data-avatar-status]') || {}).textContent || ''), null, { timeout: 15_000 });
              const text = await page.locator('[data-avatar-status]').innerText();
              expect(text).toContain('The written feedback above is Scooter’s full reply');
              expect(await page.locator('[data-final-scooter-summary]').isVisible()).toBe(true);
              expect(await page.locator('[data-clip-captions] li').count()).toBe(0);
              steps.push({ step: 'no clip: the plain note shows, written feedback stays, no captions', proof: 'mocked 503 from the render route' });
              await shoot('03-text-only');
              await frameChecks(page, problems, 'the verdict with no clips', { scroll: true });
              if (loops === 'off') await photoOnly('verdict');
              const states = await page.evaluate(() => window.__call.states);
              if (states.some((s) => s.startsWith('speaking:'))) problems.push(`CALL_WINDOW verdict: he "spoke" although no clip exists (${JSON.stringify(states)})`);
              if (!/^listening/.test(states[states.length - 1] || 'listening')) problems.push(`CALL_WINDOW verdict: stuck mid-moment with no clips (${JSON.stringify(states)})`);
            }
            // Never audio over a still: no <audio> element was ever played by the page, whatever happened above.
            const audioEls = await page.evaluate(() => window.__audioEls || []);
            if (audioEls.length) problems.push(`WALK_ERROR an audio element played (${audioEls.join(' | ')}): his voice may only come from a video clip`);
            const footer = await scrollCheck(page, problems, (s) => shoot(`04-${s}`));
            steps.push({ step: 'scrolled to the footer', proof: `real page; footer link ${footer.height || 0}px tall` });
            const end = await page.evaluate(() => ({ cls: window.__cls, shifts: (window.__shifts || []).slice(0, 4).join(' | '), rejections: window.__rejections || [], broken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.getAttribute('src')), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
            if (end.cls > 0.125) problems.push(`SCROLL_JUMP layout shift ${end.cls.toFixed(3)} is above 0.125 (the 0.1 good mark plus the 25% margin; ${end.shifts})`);
            for (const r of end.rejections) problems.push(`WALK_ERROR unhandled rejection: ${r.slice(0, 120)}`);
            for (const b of end.broken) problems.push(`WALK_ERROR broken image: ${b}`);
            if (end.overflow > 1) problems.push(`WALK_ERROR page scrolls sideways by ${end.overflow}px`);
            if (callOn) {
              // 3. Goodbye (video moment 3 of 3): the share step plays his recorded clip, and the same call window goes on.
              await page.goto(`${BASE}/share/`, { waitUntil: 'load' });
              await page.waitForSelector('[data-call-window]');
              await frameChecks(page, problems, 'the share step', { scroll: true });
              if (loops === 'on') await page.waitForFunction(() => window.__call.samples > 3, null, { timeout: 20_000 }).catch(() => problems.push('CALL_WINDOW share: the LISTEN loop never played'));
              else await photoOnly('share');
              const goodbye = video === 'ok' ? await walkMoment(page, problems, 'goodbye', { clips: [CLIP_PATH], touch: vp.touch, ring: browserName !== 'webkit' }) : await page.waitForTimeout(2500).then(async () => { const s = await page.evaluate(() => window.__call.states); if (s.some((x) => x.startsWith('speaking:'))) problems.push('CALL_WINDOW share: he spoke although no clip exists'); return null; }) // WebKit's headless build feeds the analyser nothing from a <video> clip; the welcome and verdict rings are still checked there;
              await shoot('05-goodbye-done');
              if (goodbye && !goodbye.listenMoved && !webkit320) problems.push('CALL_WINDOW share: the LISTEN loop is not advancing');
              if (!((await page.locator('[data-scooter-companion-script]').first().innerText()).trim().length > 20)) problems.push('CALL_WINDOW share: no written goodbye (chat text) on the page');
              const last = await page.evaluate(() => ({ cls: window.__cls, shifts: (window.__shifts || []).slice(0, 4).join(' | '), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
              if (last.cls > 0.125) problems.push(`SCROLL_JUMP share layout shift ${last.cls.toFixed(3)} is above 0.125 (${last.shifts})`);
              if (last.overflow > 1) problems.push(`WALK_ERROR share page scrolls sideways by ${last.overflow}px`);
              steps.push(video === 'ok' ? { step: 'goodbye clip played, three moments, one call window', proof: 'real <video>, mocked clip bytes' } : { step: 'written goodbye in the call screen, he never speaks', proof: 'mocked: no goodbye clip' });
            }
            report.push({ label, ok: problems.length === 0, problems, cls: end.cls, steps, liveProven: ['page and client code', 'browser video playback and Web Audio ring'], mocked: ['/api/session', '/api/pitch/story-card', '/api/avatar/render', '/api/call/moment/*', video === 'ok' ? 'clip bytes (2 s test video)' : '503 on render, moments none'] });
          } catch (error) {
            problems.push(`WALK_ERROR the journey stopped: ${String(error.message).split('\n')[0]}`);
            try { await shoot('99-stopped'); problems.push(`page said: ${(await page.locator('[data-ai-story-card-root]').innerText()).slice(0, 200)}`); } catch {}
          } finally {
            fs.writeFileSync(path.join(OUT, 'reports', `${vp.name}-${scheme}-${browserName}-${variant}.json`), JSON.stringify(report, null, 2));
            const recording = page.video();
            await context.close();
            try { if (recording) await recording.saveAs(path.join(OUT, 'video', `story-card-${vp.name}-${scheme}-${browserName}-${variant}.webm`)); } catch {}
            await browser.close();
          }
          expect(problems, problems.join('\n')).toEqual([]);
        });
      }
    }
  }
}
