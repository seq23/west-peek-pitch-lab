#!/usr/bin/env node
// Findings of the 23 Dec 2026 walk of pitch.joinwestpeek.com as a first-time founder. Each block names the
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
assert.equal(JSON.parse(ld[1]).url, 'https://pitch.joinwestpeek.com/', 'JSON-LD names the canonical home');
assert.ok(!pages['/privacy'].includes('application/ld+json'), 'only the home page carries JSON-LD');

// 4. The submission-status page is noindex and is not in the sitemap; every other page is indexable and listed.
assert.deepEqual([...NOINDEX_ROUTES], ['/thank-you']);
assert.match(pages['/thank-you'], /<meta name="robots" content="noindex/);
const sitemap = sitemapXml();
assert.ok(!sitemap.includes('/thank-you'), 'sitemap leaves out the status page');
for (const r of PHASE_2_ROUTES.filter((x) => x !== '/thank-you')) {
  assert.ok(!/name="robots"/.test(pages[r]), `${r} is indexable`);
  assert.ok(sitemap.includes(`<loc>https://pitch.joinwestpeek.com${r === '/' ? '/' : `${r}/`}</loc>`), `${r} is in the sitemap`);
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

// 7. The one-line pitch never joins two sentences with "..", ". for" or a doubled stop.
const joined = createLocalDraftStoryCard({ ...answers, what_building: 'A guided pitch-practice room for founders.', who_for: 'Pre-seed founders who need a clearer pitch.' });
assert.equal(joined.oneLinePitch, 'A guided pitch-practice room for founders for Pre-seed founders who need a clearer pitch.');
assert.ok(!/\.\./.test(joined.oneLinePitch) && !/\. for /.test(joined.oneLinePitch), 'no doubled stop');
const bare = createLocalDraftStoryCard({ ...answers, what_building: 'A pitch practice room with an AI coach', who_for: 'early stage founders in Memphis' });
assert.equal(bare.oneLinePitch, 'A pitch practice room with an AI coach for early stage founders in Memphis.', 'answers with no final stop still end in one');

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
for (const r of sitemapRoutes()) assert.ok(llms.includes(`https://pitch.joinwestpeek.com${r === '/' ? '/' : `${r}/`}`) || ['/practice', '/story-card', '/share'].includes(r), `llms.txt lists ${r}`);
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

console.log('site walk fix contracts: ok');
