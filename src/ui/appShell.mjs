import { NOINDEX_ROUTES } from '../runtime/sitemap.mjs';
import { canonicalUrl, CANONICAL_ORIGIN } from '../runtime/canonicalUrls.mjs';
import { LOCKED_PITCH_LAB_COPY } from '../runtime/lockedCopy.mjs';
import { AI_PROCESSORS, PROCESSOR_SENTENCE, CARD_PROCESSOR_NAMES, VOICE_PROCESSOR_NAMES, VIDEO_PROCESSOR_NAMES } from '../runtime/aiProcessors.mjs';
import { DISCLOSURES } from '../runtime/disclosures.mjs';
import { FOOTER_LINKS } from '../runtime/footerLinks.mjs';
import { renderHomeLanding, renderHowItWorks } from './publicLanding.mjs';
import { loadDemoManifest } from './demoVideo.mjs';
import { deleteMyInfoCardHtml } from '../runtime/deleteMyInfoCard.mjs';
import { renderScooterStage, renderSessionFrame } from './sessionShell.mjs';
import { renderPracticeWorkspace } from './practiceWorkspace.mjs';
import { renderStoryReviewWorkspace } from './storyReviewWorkspace.mjs';
import { renderShareWorkspace, renderThankYouWorkspace } from './shareWorkspace.mjs';

const routeMeta = {
  '/': { title: LOCKED_PITCH_LAB_COPY.productName },
  '/how-it-works': { title: 'How it works' },
  '/practice': { title: 'Practice with AI Scooter' },
  '/story-card': { title: 'Founder Story Card' },
  '/share': { title: 'Share with West Peek' },
  '/privacy': { title: 'Privacy', eyebrow: 'Practice first. Consent before sharing.', deck: 'Pitch Lab keeps the basic profile you type in your own browser. West Peek receives your name, email and company only if you tick the founder-network box, and your pitch answers only if you choose to share your Founder Story Card. To write the card, your answers are sent to outside AI services that may keep and use them to train their models under their own terms (named below).' },
  '/thank-you': { title: 'Thank you' },
  '/terms': { title: 'Terms', eyebrow: 'AI coaching, not investment decisioning', deck: `${DISCLOSURES.aiScooter} ${DISCLOSURES.noGuarantee}` },
  '/ai-disclosure': { title: 'AI Disclosure', eyebrow: 'AI Scooter is AI', deck: 'AI Scooter is an AI pitch-practice coach. Outputs may be incomplete or inaccurate. Review anything important before using or sharing it.' },
  '/founder-network-notice': { title: 'Founder Network Notice', eyebrow: 'Relationship routing, not a funding application', deck: 'Sharing a Founder Story Card is optional. West Peek may or may not follow up. The card supports network review and relationship routing only.' },
  '/data-consent': { title: 'Data & Consent', eyebrow: 'Separate gates. Clear control.', deck: 'Your basic profile starts the session in your browser. Ticking the founder-network box is a separate choice that sends your name, email and company to West Peek. Separate share consent sends a Founder Story Card. Optional deck files and optional practice recordings require separate consent. Generating the AI Founder Story Card sends your answers to outside AI services, which may use them to train their models; the notice sits right above the Generate button.' },
  '/contact': { title: 'Contact', eyebrow: 'Questions, updates, and support', deck: 'Write to West Peek about your data, support, or a problem sharing your details. Do not submit urgent legal, financial, medical, or emergency matters through Pitch Lab.' },
  '/delete-my-info': { title: 'Delete or update my info', eyebrow: 'Founder data control', deck: 'Use the email from your Pitch Lab session when requesting deletion or correction so West Peek can locate the relevant record.' }
};

// The one address founders write to for data questions, support and deletion. It is the address
// joinwestpeek.com already shows publicly, so this adds no new public address.
export const CONTACT_EMAIL = 'os@joinwestpeek.com';

// One description per page (a search result shows it). Each says what is on that page; none repeats another.
export const ROUTE_DESCRIPTIONS = {
  '/': LOCKED_PITCH_LAB_COPY.homepageSupport,
  '/how-it-works': 'How a Pitch Lab session runs: a few focused questions with AI Scooter, a Founder Story Card, and a say-it-out-loud rehearsal. About 5 to 7 minutes.',
  '/practice': 'Start your Pitch Lab session: tell us who you are, then answer eight focused questions about your company, one at a time.',
  '/story-card': 'Review the Founder Story Card built from your answers, sharpen it with AI coaching, and rehearse it out loud.',
  '/share': 'Choose whether to share your finished Founder Story Card with West Peek. Sharing is optional and never guarantees funding or a meeting.',
  '/thank-you': 'The status of your Pitch Lab submission.',
  '/privacy': 'What Pitch Lab collects, which outside AI services see your answers, and what stays in your browser.',
  '/terms': 'Pitch Lab terms: AI pitch coaching for founders, not an investment decision, review or guarantee.',
  '/ai-disclosure': 'AI Scooter is an AI pitch-practice coach. Read what it can and cannot do before you rely on its output.',
  '/founder-network-notice': 'Sharing a Founder Story Card with West Peek is optional. It supports relationship routing, not a funding application.',
  '/data-consent': 'The separate consents Pitch Lab asks for: profile, sharing a Founder Story Card, deck files and practice recordings.',
  '/contact': `Write to West Peek about your data, support or a Pitch Lab problem at ${CONTACT_EMAIL}.`,
  '/delete-my-info': 'Ask West Peek to delete or correct your details, and clear the Pitch Lab data stored in this browser.'
};

// The line that gives people the way to reach West Peek, on the pages that promise one.
const CONTACT_LINES = {
  '/contact': `Email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. We read every message.`,
  '/delete-my-info': `To delete or correct what West Peek holds about you, email <a href="mailto:${CONTACT_EMAIL}?subject=Delete%20or%20update%20my%20Pitch%20Lab%20info">${CONTACT_EMAIL}</a> from the address you gave in Pitch Lab, and we will find your record. The button below only clears what this browser stores.`
};

const SESSION_ROUTES = new Set(['/practice', '/story-card', '/share', '/thank-you']);

function navLink(route, label, activeRoute = '', className = '') {
  const active = route === activeRoute ? ' aria-current="page"' : '';
  const classAttr = className ? ` class="${className}"` : '';
  return `<a href="${route}" data-route="${route}"${classAttr}${active}>${label}</a>`;
}

function brandLogo() {
  return `<a class="brand" href="/" aria-label="West Peek Pitch Lab home"><img src="/assets/brand/west-peek-logo.jpg" alt="West Peek Ventures" /><span>Pitch Lab</span></a>`;
}

function publicHeader(route) {
  return `<header class="site-header public-header">
    ${brandLogo()}
    <button class="mobile-nav-toggle" type="button" data-mobile-nav-toggle aria-expanded="false" aria-controls="primary-nav"><span></span><span></span><span></span><span class="sr-only">Open navigation</span></button>
    <nav id="primary-nav" class="primary-nav" data-primary-nav data-open="false" aria-label="Primary navigation">
      ${navLink('/how-it-works', 'How it works', route)}
      ${navLink('/privacy', 'Privacy', route)}
      ${navLink('/practice', 'Start pitch practice', route, 'nav-cta')}
    </nav>
  </header>`;
}

function sessionHeader(route) {
  const progress = route === '/practice' ? 'Practice' : route === '/story-card' ? 'Review' : route === '/share' ? 'Share' : 'Status';
  return `<header class="site-header session-header">
    ${brandLogo()}
    <div class="session-header-status" aria-label="Session stage"><span>Session</span><strong>${progress}</strong></div>
    <nav class="session-nav" aria-label="Session navigation">${navLink('/privacy', 'Privacy', route)}${navLink('/', 'Exit session', route)}</nav>
  </header>`;
}

function disclosurePanel(route) {
  const contractAnchor = '<span class="contract-anchor" aria-hidden="true">Good products need good stories. Good people should meet good people. AI Scooter is an AI storytelling coach inspired by Scooter Taylor not an investment committee. Sharing requires explicit consent, no automatic contact creation, pending intake, No contact is created, Local practice flow, No account required, Share only if you choose, Do not include confidential information, Network OS confirms, and no unearned success state.</span>';
  if (SESSION_ROUTES.has(route)) {
    return `<aside class="session-trust-note" aria-label="Pitch Lab trust boundary"><span class="session-trust-label">Trust boundary</span><strong>Shared with West Peek only if you choose.</strong><span>AI coaching is not investment advice or a live West Peek review. ${PROCESSOR_SENTENCE} (See Privacy.) Sharing never guarantees funding, meetings, introductions, or follow-up.</span>${contractAnchor}</aside>`;
  }
  const policy = route !== '/' && route !== '/how-it-works';
  return `<section class="trust-panel" aria-labelledby="trust-title">
    <div class="section-intro"><p class="eyebrow">Trust boundary</p><h2 id="trust-title">Clear control. No hidden submission.</h2></div>
    <div class="trust-grid">
      <article><h3>AI coaching</h3><p>AI Scooter helps founders practice and organize their story. It is not investment advice and not a live human review.</p></article>
      <article><h3>Founder control</h3><p>West Peek receives your name, email and company only if you tick the founder-network box, and your practice answers only if you choose to share a Founder Story Card. ${PROCESSOR_SENTENCE} Leave out anything confidential.</p></article>
      <article><h3>No guarantees</h3><p>Sharing does not guarantee funding, investment review, meetings, introductions, acceptance, a response, or follow-up.</p></article>
    </div>
    <p class="subtle-note">${policy ? 'These pages use plain founder-facing language for clarity.' : 'You can practice, copy your card, and leave without sharing anything with West Peek.'}</p>
    ${contractAnchor}
  </section>`;
}

const AI_PROVIDER_TERMS = AI_PROCESSORS.map((p) => [p.termsLabel, p.termsUrl]);

function aiProvidersSection() {
  const links = AI_PROVIDER_TERMS.map(([label, href]) => `<li><a href="${href}" rel="noopener noreferrer" target="_blank">${label}</a></li>`).join('');
  const rows = AI_PROCESSORS.map((p) => `<li data-ai-processor="${p.id}"><strong>${p.name}</strong>: ${p.job}.</li>`).join('');
  return `<section class="policy-providers" aria-labelledby="ai-providers-title" data-ai-providers><h2 id="ai-providers-title">Outside AI services</h2><p class="policy-updated" data-policy-updated="2026-12-23">Updated 23 December 2026: this page now names every outside AI company that receives what you type.</p><p>When you press Generate my Founder Story Card, your pitch answers are sent to ${CARD_PROCESSOR_NAMES} (the second only if the first is unavailable), through West Peek\u2019s own accounts. A short summary of the card is then sent to ${VOICE_PROCESSOR_NAMES} (voice) (and, only when video recaps are switched on, to ${VIDEO_PROCESSOR_NAMES} for video) to make Scooter\u2019s spoken recap. Some of these companies may keep what you send and use it to train or improve their models under their own terms; we do not control what they do with it.</p><ul class="policy-provider-list">${rows}</ul><p data-server-retention>On the way, your answers pass through Pitch Lab\u2019s own server, which does not save them; it keeps only the short summary, for up to one hour, and the video service\u2019s reply (such as a link to the video), for up to seven days, so the video can be made and shown.</p><p><strong>Don\u2019t include confidential information</strong> such as cap table details, unannounced deal terms, customer lists or anything you would not want an outside company to keep.</p><p>Camera practice recordings stay in your browser and are not sent to these services.</p><ul class="policy-provider-links">${links}</ul></section>`;
}

function policyPage(route) {
  const page = routeMeta[route];
  return `<section class="policy-shell"><div class="policy-card"><p class="eyebrow">${page.eyebrow}</p><h1>${page.title}</h1><p>${page.deck}</p>${CONTACT_LINES[route] ? `<p class="policy-contact" data-contact-line>${CONTACT_LINES[route]}</p>` : ''}<div class="policy-note"><strong>Plain English:</strong> the AI step sends your answers to the outside AI companies named on the Privacy page, and some may keep and train on them, so leave out anything confidential. Review AI output carefully, and only share with West Peek when you choose to.</div>${route === '/privacy' ? aiProvidersSection() : ''}</div></section>`;
}

function demoScript(route) {
  return (route === '/' || route === '/how-it-works') && loadDemoManifest() ? '<script type="module" src="/assets/demo-player.js"></script>' : '';
}

function renderRouteContent(route) {
  if (route === '/') return renderHomeLanding({ scooterStage: renderScooterStage('/', { lobby: true }), demo: loadDemoManifest() });
  if (route === '/how-it-works') return `${renderHowItWorks({ scooterStage: renderScooterStage('/', { lobby: true }), demo: loadDemoManifest() })}${disclosurePanel(route)}`;
  if (route === '/practice') return `${renderSessionFrame({ route, eyebrow: 'Step 1 of 3', title: 'Build the story with Scooter.', description: 'Start with basic founder context, then answer one focused question at a time.', progress: 'Practice · 7 questions + 1 optional', content: renderPracticeWorkspace() })}${disclosurePanel(route)}`;
  if (route === '/story-card') return `${renderSessionFrame({ route, eyebrow: 'Step 2 of 3', title: 'Review your Founder Story Card.', description: 'See the story you built, sharpen it with AI coaching, and rehearse it out loud.', progress: 'Review · Founder Story Card', content: renderStoryReviewWorkspace() })}${disclosurePanel(route)}`;
  if (route === '/share') return `${renderSessionFrame({ route, eyebrow: 'Step 3 of 3', title: 'Choose what happens next.', description: 'Review the completed card and share it with West Peek only if you are ready.', progress: 'Share · Consent required', content: renderShareWorkspace() })}${disclosurePanel(route)}`;
  if (route === '/thank-you') return `${renderSessionFrame({ route, eyebrow: 'Step 3 of 3 · Shared', title: 'Your Founder Story Card.', description: 'Here is what happened with your share.', progress: 'Done', content: renderThankYouWorkspace() })}${disclosurePanel(route)}`;
  if (route === '/delete-my-info') return `${policyPage(route)}<div data-delete-my-info-root>${deleteMyInfoCardHtml(0)}</div>${disclosurePanel(route)}`;
  return `${policyPage(route)}${disclosurePanel(route)}`;
}

const FOOTER_PITCH_LAB = [
  { route: '/practice', label: 'Start practicing' },
  { route: '/how-it-works', label: 'How it works' },
  { route: '/contact', label: 'Contact' }
];
const FOOTER_COMMUNITY = [
  { href: 'https://joinwestpeek.com/', label: 'Community' },
  { href: 'https://joinwestpeek.com/join', label: 'Join' },
  { href: 'https://joinwestpeek.com/workshops', label: 'Workshops' },
  { href: 'https://joinwestpeek.com/pitch', label: 'The pitch competition' }
];
const FOOTER_SOCIAL = [
  { href: 'https://www.instagram.com/westpeek', label: 'Instagram' },
  { href: 'https://www.youtube.com/@scootertaylor', label: 'YouTube' },
  { href: 'https://x.com/WestPeek', label: 'X' }
];
const FOOTER_DATA_ROUTES = ['/privacy', '/terms', '/ai-disclosure', '/founder-network-notice', '/data-consent', '/delete-my-info'];

function externalLink(link) {
  return `<a href="${link.href}" rel="noopener" target="_blank">${link.label}</a>`;
}

function footer(route) {
  const policyLabel = (r) => FOOTER_LINKS.find((link) => link.route === r).label;
  const pitchLab = FOOTER_PITCH_LAB.map((link) => navLink(link.route, link.label, route)).join('');
  const community = FOOTER_COMMUNITY.map(externalLink).join('');
  const social = FOOTER_SOCIAL.map(externalLink).join('');
  const data = FOOTER_DATA_ROUTES.map((r) => navLink(r, policyLabel(r), route)).join('');
  return `<footer class="site-footer"><div class="footer-shell">
    <div class="footer-brand"><img src="/assets/brand/west-peek-mark.png" alt="" width="32" height="32" aria-hidden="true" /><div><strong>West Peek Pitch Lab</strong><p>Good people should meet good people.</p></div></div>
    <nav class="footer-group footer-pitch" aria-labelledby="footer-h-pitch"><h2 id="footer-h-pitch">Pitch Lab</h2>${pitchLab}</nav>
    <nav class="footer-group footer-wp" aria-labelledby="footer-h-wp"><h2 id="footer-h-wp">West Peek</h2>${community}</nav>
    <nav class="footer-social" aria-label="West Peek on social">${social}</nav>
    <nav class="footer-group footer-data" aria-labelledby="footer-h-data"><h2 id="footer-h-data">Your data</h2><div class="footer-data-links">${data}</div></nav>
    <p class="footer-disclosure">${DISCLOSURES.footer}</p>
    <span class="contract-anchor" aria-hidden="true">${LOCKED_PITCH_LAB_COPY.aiDisclosure} ${LOCKED_PITCH_LAB_COPY.founderLine} ${LOCKED_PITCH_LAB_COPY.brandLine} AI Scooter does not represent an investment decision, review, funding, introductions, or a meeting. Voice, avatar, and Network OS features run only when configured. Sharing requires explicit consent, no automatic contact creation, and no unearned success state. What happens next is a pending intake queue only after Network OS confirms. Do not include confidential information.</span>
    <div class="footer-bottom"><span>© 2026 West Peek</span><span>Part of the West Peek community</span></div>
  </div></footer>`;
}

// The home page is the product name once; every other page is "<page> — <product>".
export function pageTitle(route) {
  const normalized = route === '' ? '/' : route;
  const page = routeMeta[normalized] || routeMeta['/'];
  return normalized === '/' ? `${LOCKED_PITCH_LAB_COPY.productName} — practice your founder pitch with AI Scooter` : `${page.title} — ${LOCKED_PITCH_LAB_COPY.productName}`;
}

// What an address that is not a page gets, served with a real 404 (build writes it as 404.html).
// Without it Cloudflare Pages answered every unknown address 200 with the home page.
export function renderNotFoundPage() {
  const page = renderPage('/');
  const head = page.slice(0, page.indexOf('<body'));
  const notFoundHead = head
    .replace(/<title>[^<]*<\/title>/, `<title>Page not found — ${LOCKED_PITCH_LAB_COPY.productName}</title>`)
    .replace(/<meta name="description"[^>]*>/, '<meta name="description" content="That page does not exist. Start your Pitch Lab session from the home page." />')
    .replace(/<link rel="canonical"[^>]*>/, '<meta name="robots" content="noindex" />')
    .replace(/<meta property="og:[^>]*>\s*/g, '')
    .replace(/<script type="application\/ld\+json">.*?<\/script>/s, '');
  return `${notFoundHead}<body data-route="/404">
  ${publicHeader('/404')}
  <main><section class="policy-shell"><div class="policy-card"><p class="eyebrow">Page not found</p><h1>That page is not here.</h1><p>The address may be mistyped or out of date. Your Pitch Lab session starts on the home page.</p><p><a class="button primary" href="/practice/">Start pitch practice</a> <a class="button secondary" href="/">Go to the home page</a></p></div></section></main>
  ${footer('/404')}
</body>
</html>`;
}

export function renderPage(route) {
  const normalized = route === '' ? '/' : route;
  const page = routeMeta[normalized] || routeMeta['/'];
  const description = ROUTE_DESCRIPTIONS[normalized] || ROUTE_DESCRIPTIONS['/'];
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${pageTitle(normalized)}</title>
  <meta name="description" content="${description}" />
  ${NOINDEX_ROUTES.has(normalized) ? '<meta name="robots" content="noindex, follow" />' : ''}
  <link rel="canonical" href="${canonicalUrl(normalized)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${LOCKED_PITCH_LAB_COPY.productName}" />
  <meta property="og:title" content="${pageTitle(normalized)}" />
  <meta property="og:description" content="${description}" />
  <meta property="og:url" content="${canonicalUrl(normalized)}" />
  <meta property="og:image" content="${CANONICAL_ORIGIN}/assets/brand/west-peek-mark.png" />
  <meta name="twitter:card" content="summary" />
  ${normalized === '/' ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebApplication', name: LOCKED_PITCH_LAB_COPY.productName, url: canonicalUrl('/'), description, applicationCategory: 'BusinessApplication', publisher: { '@type': 'Organization', name: 'West Peek', url: 'https://joinwestpeek.com' } })}</script>` : ''}
  <link rel="icon" href="/assets/brand/west-peek-mark.png" type="image/png" />
  <link rel="stylesheet" href="/assets/styles.css" />
</head>
<body data-route="${normalized}">
  ${SESSION_ROUTES.has(normalized) ? sessionHeader(normalized) : publicHeader(normalized)}
  <main>${renderRouteContent(normalized)}</main>
  ${footer(normalized)}
  <script type="module" src="/assets/session-experience.js"></script>
  <script type="module" src="/assets/practice-flow.js"></script>
  <script type="module" src="/assets/ai-story-card.js"></script>
  <script type="module" src="/assets/share-flow.js"></script>
  <script type="module" src="/assets/delete-my-info.js"></script>
  ${demoScript(normalized)}
</body>
</html>`;
}
