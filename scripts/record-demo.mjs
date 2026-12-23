// Records the silent "See it work" demo (phone 390x844, tablet 820x1180) from the BUILT site (dist/).
//   npm run build && node scripts/record-demo.mjs
// Inputs : DEMO_CARD  (default tests/fixtures/demo-story-card.json) a REAL Founder Story Card generated
//                     for the sample founder. The recorder never invents card text.
// Outputs: DEMO_OUT   (default public/assets/demo) demo-phone.mp4, demo-tablet.mp4, two WebP posters,
//          demo-contact-sheet.png and demo-manifest.json (the site shows the demo only when this exists).
// Named stops: DEMO_CARD_MISSING, DEMO_EXTERNAL_REQUEST, DEMO_TOO_BIG, DEMO_NO_FFMPEG.
// Safety: every /api/** call is stubbed (share is never called) and any request off localhost aborts the run.
import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cardPath = path.resolve(root, process.env.DEMO_CARD || 'tests/fixtures/demo-story-card.json');
const outDir = path.resolve(root, process.env.DEMO_OUT || 'public/assets/demo');
const port = Number(process.env.PORT || 4181);
const base = `http://127.0.0.1:${port}`;
const LIMITS = { phoneBytes: 3 * 1024 * 1024, tabletBytes: 4 * 1024 * 1024, posterBytes: 90 * 1024 };

const stop = (name, detail) => { console.error(`NAMED STOP [${name}] ${detail}`); process.exit(2); };
if (!fs.existsSync(cardPath)) stop('DEMO_CARD_MISSING', `no Story Card at ${cardPath}; generate a real one for the sample founder and commit it`);
const card = JSON.parse(fs.readFileSync(cardPath, 'utf8'));
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { stop('DEMO_NO_FFMPEG', 'ffmpeg is not installed'); }

const KEYS = {
  answers: 'west-peek-pitch-lab.phase3.answers.v1',
  ai: 'west-peek-pitch-lab.phase4.ai-story-card.v1',
  profile: 'west-peek-pitch-lab.founder-profile.v1',
  deck: 'west-peek-pitch-lab.deck-context.v1'
};
const FOUNDER = { name: 'Keisha', email: 'keisha@example.com', company: 'ShiftLift (sample)' };
const ANSWERS = {
  what_building: 'ShiftLift is a sample app that helps nurses swap shifts without a group chat.',
  who_for: 'It is for hospital nurse managers who fill open shifts by text every week.',
  painful_problem: 'Open shifts are filled late, by phone, and the same few people say yes every time.',
  why_now: 'Staffing gaps are growing and managers still run schedules on spreadsheets.',
  founder_edge: 'Keisha worked eight years as a charge nurse and built the schedule herself.',
  proof_traction: 'This is a sample: three units piloted it and cut fill time from two days to four hours.',
  help_needed: 'Introductions to hospital operations leaders who own staffing budgets.',
  anything_else: 'This is a sample founder created for the Pitch Lab demo.'
};

const server = spawn('node', ['scripts/preview-static.mjs'], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
const cleanup = () => { try { server.kill(); } catch { /* already gone */ } };
process.on('exit', cleanup);
for (let i = 0; i < 50; i += 1) {
  try { if ((await fetch(`${base}/`)).ok) break; } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 200));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const injectOverlay = () => {
  const el = document.createElement('div');
  el.id = '__demo_caption';
  el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:14px;z-index:99999;padding:10px 14px;border-radius:12px;background:rgba(5,5,5,.88);color:#fff;font:600 17px/1.25 system-ui;text-align:center;pointer-events:none;transition:opacity .2s';
  const dot = document.createElement('div');
  dot.id = '__demo_tap';
  dot.style.cssText = 'position:fixed;width:34px;height:34px;margin:-17px;border-radius:50%;background:rgba(255,106,0,.55);border:2px solid #fff;z-index:99999;pointer-events:none;opacity:0;transition:opacity .15s';
  document.addEventListener('DOMContentLoaded', () => document.body.append(el, dot));
  if (document.body) document.body.append(el, dot);
};

async function recordCut(browser, { name, width, height }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-rec-'));
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'no-preference', recordVideo: { dir: tmp, size: { width, height } } });
  let external = null;
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') { external = url.href; return route.abort(); }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    // The real Scooter photo is a person's likeness: show the West Peek mark in the recorded cut instead.
    if (url.pathname === '/assets/avatar/scooter-avatar-source.png') return route.fulfill({ path: path.join(root, 'public/assets/brand/west-peek-mark.png') });
    return route.continue();
  });
  const page = await context.newPage();
  await page.addInitScript(injectOverlay);
  const caption = async (text) => {
    if (text.split(/\s+/).length > 7) throw new Error(`caption over 7 words: ${text}`);
    await page.evaluate((t) => { const el = document.getElementById('__demo_caption'); if (el) { el.textContent = t; el.style.opacity = t ? '1' : '0'; } }, text);
  };
  const tap = async (locator) => {
    const box = await locator.boundingBox();
    if (box) await page.evaluate(({ x, y }) => { const d = document.getElementById('__demo_tap'); if (d) { d.style.left = `${x}px`; d.style.top = `${y}px`; d.style.opacity = '1'; setTimeout(() => { d.style.opacity = '0'; }, 450); } }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
    await sleep(250);
    await locator.click();
  };
  const type = async (locator, text) => { await locator.click(); await locator.pressSequentially(text, { delay: 35 }); };
  const shots = [];
  const shot = async (label) => { const file = path.join(tmp, `${name}-${shots.length}.png`); await page.screenshot({ path: file }); shots.push(file); void label; };

  await page.goto(`${base}/practice`);
  await sleep(600);
  await caption('Start with your name and company');
  await type(page.getByRole('textbox', { name: /^Name\b/i }), FOUNDER.name);
  await type(page.getByRole('textbox', { name: /^Work email\b/i }), FOUNDER.email);
  await type(page.getByLabel('Company or project'), FOUNDER.company);
  await shot('profile');
  await tap(page.getByRole('button', { name: /Continue to your first question/i }));
  await sleep(500);
  await tap(page.getByRole('button', { name: /Continue without a deck/i }));
  await caption('One question at a time');
  let i = 0;
  for (const answer of Object.values(ANSWERS).slice(0, 3)) {
    await page.locator('textarea').first().fill('');
    await page.locator('textarea').first().pressSequentially(answer, { delay: 12 });
    if (i === 0) await shot('question');
    await sleep(500);
    await tap(page.locator('[data-next-question]'));
    await sleep(700);
    i += 1;
  }
  await caption('Your card fills in as you answer');
  await sleep(1200);
  // The remaining answers are stored the same way the form stores them, then the real card page opens.
  await page.evaluate(({ keys, answers, aiCard, profile }) => {
    localStorage.setItem(keys.answers, JSON.stringify(answers));
    localStorage.setItem(keys.ai, JSON.stringify(aiCard));
    localStorage.setItem(keys.profile, JSON.stringify(profile));
    localStorage.setItem(keys.deck, JSON.stringify({ deck_provided: false, deck_context_used: false }));
  }, { keys: KEYS, answers: ANSWERS, aiCard: card, profile: { name: FOUNDER.name, email: FOUNDER.email, companyName: FOUNDER.company } });
  await page.goto(`${base}/story-card`);
  await sleep(900);
  await caption('Your Founder Story Card');
  await shot('card');
  await sleep(2200);
  await page.mouse.wheel(0, height * 0.6);
  await sleep(1500);
  const copy = page.getByRole('button', { name: /Copy Founder Story Card/i }).first();
  if (await copy.count()) { await caption('Copy it in one tap'); await tap(copy); await sleep(1500); }
  await caption('Sharing is your choice');
  const consent = page.getByLabel(/I consent to share/i);
  if (await consent.count()) { await consent.scrollIntoViewIfNeeded(); await shot('share'); }
  await sleep(3000);
  await caption('');
  if (external) { await context.close(); fs.rmSync(tmp, { recursive: true, force: true }); stop('DEMO_EXTERNAL_REQUEST', external); }
  const video = page.video();
  await context.close();
  const webm = await video.path();
  const mp4 = path.join(outDir, `demo-${name}.mp4`);
  execFileSync('ffmpeg', ['-y', '-i', webm, '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '30', '-crf', '28', '-preset', 'slow', '-movflags', '+faststart', mp4], { stdio: 'ignore' });
  const poster = path.join(outDir, `demo-${name}-poster.jpg`);
  execFileSync('ffmpeg', ['-y', '-i', shots[0], '-vf', `scale=${width}:-1`, '-q:v', '10', poster], { stdio: 'ignore' });
  const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4]).toString());
  const sizes = { bytes: fs.statSync(mp4).size, posterBytes: fs.statSync(poster).size };
  const maxBytes = name === 'phone' ? LIMITS.phoneBytes : LIMITS.tabletBytes;
  if (sizes.bytes > maxBytes || sizes.posterBytes > LIMITS.posterBytes) stop('DEMO_TOO_BIG', `${name}: ${JSON.stringify(sizes)}`);
  const sheet = path.join(outDir, `demo-${name}-contact-sheet.png`);
  const frames = shots.slice(0, 6);
  if (frames.length) execFileSync('ffmpeg', ['-y', ...frames.flatMap((f) => ['-i', f]), '-filter_complex', `${frames.map((_, n) => `[${n}:v]scale=260:-1[s${n}]`).join(';')};${frames.map((_, n) => `[s${n}]`).join('')}hstack=inputs=${frames.length}`, '-frames:v', '1', sheet], { stdio: 'ignore' });
  fs.rmSync(tmp, { recursive: true, force: true });
  return { file: path.basename(mp4), poster: path.basename(poster), viewport: `${width}x${height}`, seconds: Math.round(seconds * 10) / 10, ...sizes };
}

fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch(process.env.DEMO_CHROMIUM ? { executablePath: process.env.DEMO_CHROMIUM } : {});
try {
  const phone = await recordCut(browser, { name: 'phone', width: 390, height: 844 });
  const tablet = await recordCut(browser, { name: 'tablet', width: 820, height: 1180 });
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root }).toString().trim();
  fs.writeFileSync(path.join(outDir, 'demo-manifest.json'), `${JSON.stringify({ phone, tablet, sourceCommit: commit, sample: 'Sample founder; every API call stubbed; share never called' }, null, 2)}\n`);
  console.log(`demo recorded: phone ${phone.seconds}s ${phone.bytes}B, tablet ${tablet.seconds}s ${tablet.bytes}B`);
} finally {
  await browser.close();
  cleanup();
}
