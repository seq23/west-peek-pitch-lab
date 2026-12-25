// A read-only walk of every public page as a founder, in a real browser, at desktop, phone (390) and
// narrow phone (320), in light and dark. It writes a JSON report of what a person would trip on and
// attaches screenshots; the CI job "site walk" uploads them. It targets whatever PLAYWRIGHT_BASE_URL
// points at (the built preview in CI, or the live site with PLAYWRIGHT_SKIP_WEBSERVER=true).
//
// It never writes anything: every POST/PUT/DELETE is answered by a stub here (nothing reaches a server),
// and the later steps of the flow are reached by seeding localStorage, so no model is called.
// Docs: https://playwright.dev/docs/api/class-page (route, emulateMedia, screenshot), https://playwright.dev/docs/emulation
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const ROUTES = ['/', '/how-it-works/', '/practice/', '/story-card/', '/share/', '/thank-you/', '/privacy/', '/terms/', '/ai-disclosure/', '/founder-network-notice/', '/data-consent/', '/contact/', '/delete-my-info/'];
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone390', width: 390, height: 844 },
  { name: 'phone320', width: 320, height: 640 }
];
const SCHEMES = ['light', 'dark'];
const outDir = process.env.SITE_WALK_OUT || path.join('test-results', 'site-walk');
const report = [];

// Words a founder should never read on a public page. This is a REPORT (a human reads the hits), not a gate.
const INTERNAL_WORDS = /\b(OPENAI_API_KEY|GEMINI_API_KEY|NETWORK_OS_[A-Z_]+|[A-Z]{3,}_[A-Z_]{3,}|undefined|\[object Object\]|NaN|null|TODO|lorem ipsum|contract-anchor|Required talking Scooter moment)\b/;

const seededProfile = { name: 'TEST Founder', email: 'test-founder@example.com', companyName: 'TEST Co', website: '' };
const seededAnswers = {
  what_building: 'A guided pitch-practice room for founders.',
  who_for: 'Pre-seed founders who need a clearer pitch.',
  painful_problem: 'Their story is too vague to repeat.',
  why_now: 'AI makes fast iteration cheap.',
  founder_edge: 'Direct exposure to pitch quality gaps.',
  proof_traction: 'A working prototype and a founder network.',
  help_needed: 'Introductions to design partners.',
  anything_else: 'Nothing else.'
};

async function seed(page) {
  await page.addInitScript(([profile, answers]) => {
    window.localStorage.setItem('west-peek-pitch-lab.phase3.answers.v1', JSON.stringify(answers));
    window.localStorage.setItem('west-peek-pitch-lab.founder-profile.v1', JSON.stringify(profile));
    window.localStorage.setItem('west-peek-pitch-lab.deck-context.v1', JSON.stringify({ deck_provided: false, deck_context_used: false }));
  }, [seededProfile, seededAnswers]);
}

async function stubWrites(page) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    const method = request.method();
    const url = request.url();
    if (/challenges\.cloudflare\.com/.test(url)) return route.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.turnstile={render(h,o){if(o&&o.callback)setTimeout(()=>o.callback("t"),0);return "w"},reset(){},getResponse(){return "t"}};' });
    if (method !== 'GET' && method !== 'HEAD') return route.fulfill({ status: 202, contentType: 'application/json', body: '{"ok":true,"stubbed":true}' });
    // The local preview has no Pages Functions, so its /api/* reads would all answer 503. A walk of a real
    // deploy is never stubbed here: there a failing /api/* read is a finding.
    const { hostname, pathname } = new URL(url);
    if (/^(127\.0\.0\.1|localhost)$/.test(hostname) && pathname.startsWith('/api/')) {
      if (pathname.startsWith('/api/avatar/loop/')) return route.fulfill({ status: 200, contentType: pathname.endsWith('.jpg') ? 'image/jpeg' : pathname.endsWith('.mp4') ? 'video/mp4' : 'video/webm', body: '' });
      if (pathname.startsWith('/api/call/moment/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"route":"none"}' });
      if (pathname === '/api/session') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: 'session_ready', sessionToken: 'test-session-token', turnstileSiteKey: 'test-site-key', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }) });
    }
    return route.continue();
  });
}

async function inspect(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const wide = [...document.querySelectorAll('body *')].filter((el) => visible(el) && el.getBoundingClientRect().right > vw + 1 && !el.closest('[data-scooter-stage] img'))
      .slice(0, 6).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} right=${Math.round(el.getBoundingClientRect().right)}`);
    const small = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary')].filter((el) => {
      if (!visible(el) || el.closest('.sr-only')) return false;
      const r = el.getBoundingClientRect();
      return Math.min(r.width, r.height) < 24;
    }).slice(0, 8).map((el) => `${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || el.name || '').trim().slice(0, 30)}" ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
    const brokenImages = [...document.images].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute('src'));
    const noAlt = [...document.images].filter((img) => !img.hasAttribute('alt')).map((img) => img.getAttribute('src'));
    const unlabelled = [...document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea')].filter((el) => visible(el) && !el.labels?.length && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')).map((el) => el.name || el.id || el.tagName);
    const links = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
    const text = document.body.innerText || '';
    const rootStyle = getComputedStyle(document.body);
    return {
      title: document.title,
      h1: [...document.querySelectorAll('h1')].filter(visible).map((h) => h.textContent.trim().slice(0, 80)),
      description: document.querySelector('meta[name=description]')?.content || '',
      scrollWidth: document.documentElement.scrollWidth, clientWidth: vw,
      wide, small, brokenImages, noAlt, unlabelled, links,
      bodyBg: rootStyle.backgroundColor, bodyColor: rootStyle.color,
      visibleText: text.slice(0, 6000)
    };
  });
}

test.describe.configure({ mode: 'serial' });
test.afterAll(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 1));
  const lines = [];
  for (const r of report) {
    const bits = [];
    if (r.status >= 400 || !r.status) bits.push(`status ${r.status}`);
    if (r.pageErrors.length) bits.push(`pageerrors ${r.pageErrors.join(' | ').slice(0, 160)}`);
    if (r.consoleErrors.length) bits.push(`console ${r.consoleErrors.join(' | ').slice(0, 160)}`);
    if (r.failedRequests.length) bits.push(`failedreq ${r.failedRequests.join(' | ').slice(0, 200)}`);
    if (r.info.scrollWidth > r.info.clientWidth + 1) bits.push(`H-SCROLL ${r.info.scrollWidth}>${r.info.clientWidth} ${r.info.wide.join('; ')}`);
    if (r.info.brokenImages.length) bits.push(`broken images ${r.info.brokenImages.join(',')}`);
    if (r.info.noAlt.length) bits.push(`img no alt ${r.info.noAlt.join(',')}`);
    if (r.info.unlabelled.length) bits.push(`unlabelled ${r.info.unlabelled.join(',')}`);
    if (r.info.small.length && r.viewport !== 'desktop') bits.push(`tiny targets ${r.info.small.join('; ')}`);
    if (r.internalHits.length) bits.push(`INTERNAL WORDS ${r.internalHits.join(', ')}`);
    if (r.info.h1.length !== 1) bits.push(`h1 count ${r.info.h1.length}`);
    lines.push(`${r.route} ${r.viewport}/${r.scheme}: ${bits.length ? bits.join(' || ') : 'ok'}`);
  }
  fs.writeFileSync(path.join(outDir, 'summary.txt'), lines.join('\n') + '\n');
  console.log('\nSITE WALK SUMMARY\n' + lines.join('\n'));
});

for (const scheme of SCHEMES) {
  for (const viewport of VIEWPORTS) {
    test(`walk ${viewport.name} ${scheme}`, async ({ browser }) => {
      test.setTimeout(240_000);
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, colorScheme: scheme, deviceScaleFactor: 1 });
      const page = await context.newPage();
      await seed(page);
      await stubWrites(page);
      for (const route of ROUTES) {
        const pageErrors = [];
        const consoleErrors = [];
        const failedRequests = [];
        const onPageError = (e) => pageErrors.push(String(e?.message || e));
        const onConsole = (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); };
        const onResponse = (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${new URL(r.url()).pathname}`); };
        page.on('pageerror', onPageError); page.on('console', onConsole); page.on('response', onResponse);
        const response = await page.goto(route, { waitUntil: 'networkidle' }).catch(() => null);
        await page.waitForTimeout(600);
        const info = await inspect(page);
        const internalHits = [...new Set((info.visibleText.match(new RegExp(INTERNAL_WORDS, 'g')) || []))];
        report.push({ route, viewport: viewport.name, scheme, status: response?.status() || 0, pageErrors, consoleErrors, failedRequests, info, internalHits });
        if (viewport.name !== 'phone320' || scheme === 'light') {
          const file = path.join(outDir, 'shots', `${route === '/' ? 'home' : route.replace(/\//g, '')}-${viewport.name}-${scheme}.png`);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          await page.screenshot({ path: file, fullPage: true });
        }
        page.off('pageerror', onPageError); page.off('console', onConsole); page.off('response', onResponse);
      }
      await context.close();
    });
  }
}

// Every internal link found on every page must answer (200 after redirects); a dead link is a dead end.
// Then the walk fails on anything it saw: it is a gate, not only a report.
test('every internal link resolves and no page has a fault', async ({ request, baseURL }) => {
  const hrefs = new Set();
  for (const r of report) for (const h of r.info.links) if (h.startsWith('/') && !h.startsWith('//')) hrefs.add(h.split('#')[0] || '/');
  const dead = [];
  for (const href of hrefs) {
    const response = await request.get(new URL(href, baseURL).toString());
    if (response.status() >= 400) dead.push(`${href} ${response.status()}`);
  }
  report.push({ route: 'LINKS', viewport: 'all', scheme: 'all', status: 200, pageErrors: [], consoleErrors: [], failedRequests: dead, info: { title: '', h1: ['links'], description: '', scrollWidth: 0, clientWidth: 0, wide: [], small: [], brokenImages: [], noAlt: [], unlabelled: [], links: [] }, internalHits: [] });

  const pages = report.filter((r) => r.route !== 'LINKS');
  expect(pages.length, 'every page at every size and colour scheme was walked').toBe(ROUTES.length * VIEWPORTS.length * SCHEMES.length);
  const faults = pages.flatMap((r) => [
    ...(r.status >= 400 || !r.status ? [`status ${r.status}`] : []),
    ...r.pageErrors.map((e) => `page error ${e}`),
    ...r.failedRequests.map((e) => `failed request ${e}`),
    ...r.info.brokenImages.map((e) => `broken image ${e}`),
    ...(r.info.scrollWidth > r.info.clientWidth + 1 ? [`sideways scroll ${r.info.scrollWidth}>${r.info.clientWidth} ${r.info.wide.join('; ')}`] : [])
  ].map((fault) => `${r.route} ${r.viewport}/${r.scheme}: ${fault}`));
  expect(faults, 'page faults').toEqual([]);
  expect(dead, 'dead internal links').toEqual([]);
});
