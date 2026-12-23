// Guard (owner ruling 2026-12-09: "for pitch lab i dont care if the data trains - just let the users know"):
// 1. the Story Card page shows the outside-AI notice BEFORE the Generate button, tied to it by aria-describedby;
// 2. no founder-facing copy still says answers "stay private" (they reach outside AI providers);
// 3. /privacy names the providers, links their terms and dates the change;
// 4. the still-true local camera claim is kept.
// Renders through the same renderPage() the static build uses, plus the runtime/UI sources that render on the client.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPage } from '../../src/ui/appShell.mjs';
import { PHASE_2_ROUTES } from '../../src/runtime/phase2Routes.mjs';
import { DISCLOSURES } from '../../src/runtime/disclosures.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const toText = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

// 1. Notice on the AI step, before anything is sent.
const storyHtml = renderPage('/story-card');
const noticeMatch = /<div class="ai-provider-notice"[^>]*\bid="([^"]+)"[^>]*\bdata-ai-provider-notice[^>]*>([\s\S]*?)<\/div>/.exec(storyHtml);
assert.ok(noticeMatch, '/story-card has no AI-provider notice element');
const [noticeHtml, noticeId, noticeInner] = noticeMatch;
assert.ok(!/\bhidden\b|display:\s*none/.test(noticeHtml), 'AI-provider notice is hidden');
const buttonMatch = /<button[^>]*data-generate-ai-card[^>]*>/.exec(storyHtml);
assert.ok(buttonMatch, '/story-card lost the Generate button');
assert.ok(noticeMatch.index < buttonMatch.index, 'AI-provider notice must come before the Generate button');
assert.ok(buttonMatch[0].includes(`aria-describedby="${noticeId}"`), 'Generate button is not described by the AI-provider notice');
const notice = toText(noticeInner);
assert.ok(/Gemini/.test(notice) && /OpenAI/.test(notice), 'notice does not name the AI providers');
assert.ok(/outside AI service/i.test(notice), 'notice does not say answers leave for an outside AI service');
assert.ok(/\b(train|improve)\b[^.]*\bmodels?\b/i.test(notice), 'notice does not say providers may use the text for their models');
assert.ok(/confidential/i.test(notice), 'notice does not warn against confidential information');
assert.ok(/href="\/privacy"/.test(noticeInner), 'notice does not link to /privacy');

// 2. No copy still claims the answers stay private.
const PRIVATE_CLAIMS = [
  /\b(stay|stays|remain|remains|kept|keeps?)\s+private\b/i,
  /\bprivate\s+(until|unless|by default)\b/i,
  /\bpractic\w*\s+privately\b/i,
  /\bprivate (AI|pitch-practice|coaching)\b/i
];
const sources = [
  ...fs.readdirSync(path.join(root, 'src/ui')).map((f) => `src/ui/${f}`),
  ...fs.readdirSync(path.join(root, 'src/runtime')).map((f) => `src/runtime/${f}`),
  'src/config/lockedCopy.json'
].filter((f) => /\.(mjs|json)$/.test(f));
const corpora = [
  ...PHASE_2_ROUTES.map((r) => [`rendered ${r}`, toText(renderPage(r))]),
  ...sources.map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8')]),
  ['DISCLOSURES', Object.values(DISCLOSURES).join(' ')]
];
for (const [where, text] of corpora) {
  for (const re of PRIVATE_CLAIMS) {
    const hit = re.exec(text);
    assert.ok(!hit, `${where} still claims privacy: "${hit && text.slice(Math.max(0, hit.index - 40), hit.index + 40)}"`);
  }
}
assert.ok(/outside AI service/i.test(DISCLOSURES.footer) && /\btrain\b/i.test(DISCLOSURES.footer), 'footer no longer tells founders answers reach outside AI services');

// 3. Privacy page: providers, their terms, dated.
const privacyHtml = renderPage('/privacy');
const providers = /<section class="policy-providers"[\s\S]*?<\/section>/.exec(privacyHtml)?.[0] || '';
assert.ok(providers, '/privacy has no outside-AI-services section');
for (const name of ['Gemini', 'OpenAI', 'D-ID', 'HeyGen', 'MakeUGC']) assert.ok(providers.includes(name), `/privacy does not name ${name}`);
assert.ok((providers.match(/<a href="https:\/\/[^"]+"/g) || []).length >= 5, '/privacy does not link each provider\'s terms');
assert.ok(/data-policy-updated="\d{4}-\d{2}-\d{2}"/.test(providers), '/privacy change is not dated');
assert.ok(/\btrain\b/i.test(toText(providers)) && /confidential/i.test(toText(providers)), '/privacy does not explain training or the confidential-information warning');

// The server hop and the one-hour summary cache (SCRIPT_TTL_SECONDS in paidEndpointGuard.mjs) are disclosed.
const ttl = Number(/const SCRIPT_TTL_SECONDS = ([\d* ]+);/.exec(fs.readFileSync(path.join(root, "src/server/security/paidEndpointGuard.mjs"), "utf8"))?.[1].split("*").reduce((a, b) => a * Number(b), 1));
const retention = /<p data-server-retention>([\s\S]*?)<\/p>/.exec(providers)?.[1] || "";
assert.ok(/server/i.test(retention) && /summary/i.test(retention), "/privacy does not disclose the server hop and kept summary");
assert.ok(ttl === 3600 && /one hour/i.test(retention), `/privacy retention wording does not match SCRIPT_TTL_SECONDS (${ttl}s)`);
const cacheTtl = Number(/const CACHE_TTL_SECONDS = ([\d* ]+);/.exec(fs.readFileSync(path.join(root, "src/server/security/paidEndpointGuard.mjs"), "utf8"))?.[1].split("*").reduce((x, y) => x * Number(y), 1));
assert.ok(cacheTtl === 7 * 86400 && /seven days/i.test(retention), `/privacy render-cache wording does not match CACHE_TTL_SECONDS (${cacheTtl}s)`);

// 3b. Her legal call, 23 Dec 2026: the privacy chip says WHO receives what is shared, on every page that carries it. The old
// "Shared only if you choose" is gone (it did not say with whom).
for (const route of ['/', '/practice']) {
  const text = toText(renderPage(route));
  assert.ok(/Shared with West Peek only if you choose/.test(text), `${route} does not say "Shared with West Peek only if you choose"`);
  assert.ok(!/Shared only if you choose/i.test(text), `${route} still says "Shared only if you choose"`);
}

// 4. Still-true local camera claim kept.
assert.ok(/recording stays in your browser/i.test(toText(storyHtml)), 'local camera practice claim disappeared from /story-card');

console.log(`ai-provider-notice contracts passed (${corpora.length} sources scanned)`);
