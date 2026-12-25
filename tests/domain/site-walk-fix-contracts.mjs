#!/usr/bin/env node
// Findings of the 23 Dec 2026 walk of pitchlab.joinwestpeek.com as a first-time founder. Each block names the
// thing a person (or a search engine) hit, and fails if it comes back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderPage, renderNotFoundPage, pageTitle, CONTACT_EMAIL } from '../../src/ui/appShell.mjs';
import { PHASE_2_ROUTES } from '../../src/runtime/phase2Routes.mjs';
import { sitemapXml, sitemapRoutes, NOINDEX_ROUTES } from '../../src/runtime/sitemap.mjs';
import { createLocalDraftStoryCard } from '../../src/runtime/storyCard.mjs';
import { describeCaptureStatus } from '../../src/runtime/profileLeadSync.mjs';
import { PITCH_QUESTIONS } from '../../src/runtime/pitchQuestions.mjs';

const pages = Object.fromEntries(PHASE_2_ROUTES.map((r) => [r, renderPage(r)]));
const meta = (html, name) => (html.match(new RegExp(`<meta name="${name}" content="([^"]*)"`)) || [])[1];
const visible = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<span class="contract-anchor"[\s\S]*?<\/span>/g, '').replace(/<[^>]+>/g, ' ');

// 1. Every page has its own title and its own description (the walk found one description on all 13).
const titles = PHASE_2_ROUTES.map((r) => pageTitle(r));
assert.equal(new Set(titles).size, titles.length, 'every page has a different title');
const descriptions = PHASE_2_ROUTES.map((r) => meta(pages[r], 'description'));
assert.equal(new Set(descriptions).size, descriptions.length, 'every page has a different description');
for (const d of descriptions) assert.ok(d && d.length >= 40 && d.length <= 200, `a description of a sensible length: ${d}`);
for (const r of PHASE_2_ROUTES) assert.ok(pages[r].includes(`<title>${pageTitle(r)}</title>`), `${r}: the <title> is pageTitle()`);

// 2. The home title no longer says the product name twice ("West Peek Pitch Lab — West Peek Pitch Lab").
const homeTitle = pageTitle('/');
assert.ok(homeTitle.startsWith('West Peek Pitch Lab'), 'home title starts with the product name');
assert.equal(homeTitle.split('West Peek Pitch Lab').length - 1, 1, 'home title says the product name once');

// 3. Share previews: Open Graph and a Twitter card on every indexable page; structured data on the home page only.
for (const r of sitemapRoutes()) {
  for (const p of ['og:title', 'og:description', 'og:url', 'og:image', 'og:type']) assert.match(pages[r], new RegExp(`property="${p}"`), `${r}: ${p}`);
  assert.match(pages[r], /name="twitter:card"/, `${r}: twitter card`);
}
const ld = pages['/'].match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
assert.ok(ld, 'home has JSON-LD');
assert.equal(JSON.parse(ld[1]).url, 'https://pitchlab.joinwestpeek.com/', 'JSON-LD names the canonical home');
assert.ok(!pages['/privacy'].includes('application/ld+json'), 'only the home page carries JSON-LD');

// 4. The submission-status page is noindex and is not in the sitemap; every other page is indexable and listed.
assert.deepEqual([...NOINDEX_ROUTES], ['/thank-you']);
assert.match(pages['/thank-you'], /<meta name="robots" content="noindex/);
const sitemap = sitemapXml();
assert.ok(!sitemap.includes('/thank-you'), 'sitemap leaves out the status page');
for (const r of PHASE_2_ROUTES.filter((x) => x !== '/thank-you')) {
  assert.ok(!/name="robots"/.test(pages[r]), `${r} is indexable`);
  assert.ok(sitemap.includes(`<loc>https://pitchlab.joinwestpeek.com${r === '/' ? '/' : `${r}/`}</loc>`), `${r} is in the sitemap`);
}

// 5. The two pages that promise a way to reach West Peek give one, as a real mailto link.
for (const r of ['/contact', '/delete-my-info']) {
  assert.match(pages[r], new RegExp(`href="mailto:${CONTACT_EMAIL.replace('.', '\\.')}[?"]`), `${r}: a mailto link to ${CONTACT_EMAIL}`);
}
assert.match(visible(pages['/delete-my-info']), /only clears what this browser stores/, 'delete page says the button is local only');
assert.equal(CONTACT_EMAIL, 'os@joinwestpeek.com', 'the one address joinwestpeek.com already shows publicly');

// 6. No developer or internal wording in what a founder reads.
const FORBIDDEN = [/Network OS/i, /local draft shell/i, /when (providers are )?configured/i, /Local-first/i];
const answers = Object.fromEntries(PITCH_QUESTIONS.map((q) => [q.id, `${q.label} A specific answer with enough detail to coach on, ending in a full stop.`]));
const card = createLocalDraftStoryCard(answers);
const founderText = [...Object.values(pages).map(visible), JSON.stringify(card), describeCaptureStatus({ ok: true }), describeCaptureStatus({ ok: true, reviewPending: true }), describeCaptureStatus({})].join('\n');
for (const re of FORBIDDEN) assert.ok(!re.test(founderText), `no ${re} in founder-facing text`);
assert.match(describeCaptureStatus({ ok: true }), /You are on the West Peek founder network/); // deliberate update (23 Dec 2026 legal PR): the founder is told they joined only because they ticked the box

// 7. The one-line pitch is the founder's own sentence: no "..", no "for <who>" splice (walk 23 Dec: "pay ahead for TEST answer").
const joined = createLocalDraftStoryCard({ ...answers, what_building: 'A guided pitch-practice room for founders.', who_for: 'Pre-seed founders who need a clearer pitch.' });
assert.equal(joined.oneLinePitch, 'A guided pitch-practice room for founders.', 'the one-liner is the founder\'s own building sentence, never two answers spliced');
assert.ok(!/\.\./.test(joined.oneLinePitch) && !/\. for /.test(joined.oneLinePitch), 'no doubled stop');
const bare = createLocalDraftStoryCard({ ...answers, what_building: 'A pitch practice room with an AI coach', who_for: 'early stage founders in Memphis' });
assert.equal(bare.oneLinePitch, 'A pitch practice room with an AI coach.', 'an answer with no final stop still ends in exactly one');

// 8. A made-up address gets a real 404 page (build writes it as 404.html), never the home page, and it is not indexed.
const nf = renderNotFoundPage();
assert.match(nf, /<title>Page not found/);
assert.match(nf, /name="robots" content="noindex"/);
assert.ok(!/rel="canonical"/.test(nf), 'the 404 page has no canonical');
assert.ok(!/application\/ld\+json/.test(nf) && !/property="og:/.test(nf), 'the 404 page carries no home-page structured data');
assert.match(nf, /href="\/practice\/"/, 'the 404 page leads back to practice');
assert.ok(!nf.includes('Turn your startup story into a pitch'), 'the 404 page is not the home page');

// 9. Static files the build copies or writes.
const llms = fs.readFileSync(new URL('../../public/llms.txt', import.meta.url), 'utf8');
assert.ok(llms.startsWith('# West Peek Pitch Lab'), 'llms.txt starts with the site name');
for (const r of sitemapRoutes()) assert.ok(llms.includes(`https://pitchlab.joinwestpeek.com${r === '/' ? '/' : `${r}/`}`) || ['/practice', '/story-card', '/share'].includes(r), `llms.txt lists ${r}`);
const build = fs.readFileSync(new URL('../../scripts/build-static-app.mjs', import.meta.url), 'utf8');
assert.match(build, /'404\.html'/, 'the build writes 404.html');
assert.match(build, /'llms\.txt'/, 'the build copies llms.txt');

// 10. The rehearsal transcript box has an accessible name; provider policy links are a thumb-sized target.
const practice = fs.readFileSync(new URL('../../src/runtime/practiceFlow.mjs', import.meta.url), 'utf8');
assert.ok(!/storage\/upload path is enabled later/.test(practice) && !/local-first/i.test(practice), 'rehearsal copy has no dev wording');
assert.match(practice, /<textarea data-rehearsal-transcript aria-label="[^"]+"/, 'transcript textarea is labelled');
const css = fs.readFileSync(new URL('../../src/styles.css', import.meta.url), 'utf8');
assert.match(css, /\.policy-provider-links a \{[^}]*min-height: 44px/, 'provider links are at least 44px tall');
assert.match(css, /\.policy-contact a \{[^}]*min-height: 44px/, 'the contact email link is at least 44px tall');

// 11. A primary button inside a black panel is visible: text 4.5:1 and fill/edge 3:1 against the panel (the walk found black
//     "Start Step 1" on the black "Ready when you are" panel). Read from the real CSS cascade and the real markup, so a new dark
//     panel holding a primary button fails here until it is fixed. The CSS has no dark colour scheme, so 320/390 px and light/dark
//     are one palette; a rule inside @media that touches button colours would break that, and is refused below.
const rootVars = Object.fromEntries([...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const toRgb = (v) => {
  v = String(v).trim().replace(/var\((--[\w-]+)\)/g, (_, n) => rootVars[n]);
  let m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) { const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]; return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
  m = v.match(/^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/);
  return m ? [+m[1], +m[2], +m[3]] : null;
};
const lum = (rgb) => { const [r, g, b] = rgb.map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Rules outside @media (with source order) and the @media rules (only to refuse colour overrides).
const parseCss = (text, intoMedia) => { // one level of @media is enough for this stylesheet
  const out = []; let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i); if (open < 0) break;
    const sel = text.slice(i, open).trim(); let depth = 1; let j = open + 1;
    while (j < text.length && depth) { depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0; j++; }
    const body = text.slice(open + 1, j - 1);
    if (/^@media/.test(sel)) out.push(...parseCss(body, true)); else out.push({ sel, body, media: intoMedia });
    i = j; }
  return out; };
const allRules = parseCss(css.replace(/\/\*[\s\S]*?\*\//g, ''), false).filter((r) => !r.sel.startsWith('@'));
const flat = allRules.filter((r) => !r.media); const inMedia = allRules.filter((r) => r.media);
const decl = (body, prop) => { const m = body.match(new RegExp(`(?:^|;|\\s)${prop}:\\s*([^;]+)`)); return m ? m[1].replace(/!important/, '').trim() : null; };
const spec = (sel) => (sel.match(/\.[\w-]+|:[\w-]+/g) || []).length;
const darkPanels = flat.filter((r) => /^\.[\w-]+$/.test(r.sel) && decl(r.body, 'background') && toRgb(decl(r.body, 'background')) && lum(toRgb(decl(r.body, 'background'))) < 0.05).map((r) => r.sel.slice(1));
assert.ok(darkPanels.includes('final-cta') && darkPanels.includes('camera-room-shell'), `the dark panels are found from the CSS (found: ${darkPanels.join(', ')})`);
// Every primary button / link-button with its ancestors' classes, from the rendered pages and the practice template.
const tagScan = (html) => { const found = []; const stack = []; const VOID = /^(br|hr|img|input|meta|link|source)$/;
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*)>/gi)) {
    const [, close, name, attrs] = m; if (close) { stack.pop(); continue; }
    const classes = ((attrs.match(/class="([^"]*)"/) || [])[1] || '').split(/\s+/);
    if (/^(a|button)$/i.test(name) && classes.includes('primary')) found.push({ classes, ancestors: stack.flatMap((t) => t.classes) });
    if (!VOID.test(name) && !/\/\s*$/.test(attrs)) stack.push({ classes }); }
  return found; };
const primaryButtons = [...PHASE_2_ROUTES.flatMap((r) => tagScan(pages[r])), ...tagScan(practice)];
const inDark = primaryButtons.filter((b) => b.ancestors.some((c) => darkPanels.includes(c)));
assert.ok(inDark.some((b) => b.ancestors.includes('final-cta')) && inDark.some((b) => b.ancestors.includes('camera-room-shell')), 'the walk\'s two black panels with a primary button are both found in the markup');
for (const b of inDark) {
  const panelClass = b.ancestors.filter((c) => darkPanels.includes(c)).pop();
  const panelBg = toRgb(decl(flat.find((r) => r.sel === `.${panelClass}`).body, 'background'));
  // The cascade for a button with these classes inside that panel: matching selectors, highest specificity, then latest.
  const matches = flat.map((r, i) => ({ ...r, i })).filter((r) => r.sel.split(',').some((one) => {
    one = one.trim(); const parts = one.split(/\s+/); const own = parts.pop(); if (/:/.test(own)) return false;
    const ownOk = own.split('.').filter(Boolean).every((c) => b.classes.includes(c));
    return ownOk && parts.every((a) => b.ancestors.includes(a.replace(/^\./, ''))); }));
  const win = (prop) => matches.filter((r) => decl(r.body, prop)).sort((x, y) => spec(x.sel) - spec(y.sel) || x.i - y.i).pop();
  const fill = toRgb(decl(win('background').body, 'background')); const text = toRgb(decl(win('color').body, 'color'));
  const edge = win('border-color') ? toRgb(decl(win('border-color').body, 'border-color')) : null;
  assert.ok(ratio(text, fill) >= 4.5, `.${panelClass} primary button: text ${ratio(text, fill).toFixed(1)}:1 on its fill, needs 4.5`);
  const shape = Math.max(ratio(fill, panelBg), edge ? ratio(edge, panelBg) : 0);
  assert.ok(shape >= 3, `.${panelClass} primary button: fill/edge ${shape.toFixed(1)}:1 against the panel, needs 3 (black on black is 1:1)`);
}
for (const r of inMedia) assert.ok(!/(^|;|\s)(background|color|border-color):/.test(r.body) || !/\.(button|final-cta|camera-room-shell|site-footer|diagram-stage|primary)(?![\w-])/.test(r.sel), `no @media rule recolours a button or dark panel: ${r.sel}`);

// The browser walks must be gates: they start on every PR (the scroll walk on main too), the scroll walk takes its
// page list from the site's own route list, and the site walk asserts what it finds.
const repoFile = (name) => fs.readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');
assert.doesNotMatch(repoFile('.github/workflows/site-walk.yml'), /^\s+paths(-ignore)?:/m, 'site walk runs on every PR, not only when its own files change');
assert.match(repoFile('.github/workflows/scroll-walk.yml'), /\n  push:\n    branches:\n      - main\n/, 'scroll walk runs on main');
assert.match(repoFile('tests/e2e/scroll-journey.spec.mjs'), /PHASE_2_ROUTES\.filter/, 'scroll walk covers every route the journey did not reach');
for (const gate of [/expect\(faults, 'page faults'\)\.toEqual\(\[\]\)/, /expect\(dead, 'dead internal links'\)\.toEqual\(\[\]\)/]) assert.match(repoFile('tests/e2e/site-walk.spec.mjs'), gate, 'site walk fails on what it finds');
console.log('site walk fix contracts: ok');
