// Guard: the rendered pages and offer text must match the product facts in config/product-facts.json
// (name, feature name, author, turnaround, workflow cap, no free extra card) and every approved
// feature must still be on its page. A feature may leave only through removedFeatures with an
// owner yes (who + date + words). Renders through the same renderPage() the static build uses.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderPage } from '../../src/ui/appShell.mjs';
import { PHASE_2_ROUTES } from '../../src/runtime/phase2Routes.mjs';
import { PITCH_QUESTIONS } from '../../src/runtime/pitchQuestions.mjs';
import { LOCKED_PITCH_LAB_COPY } from '../../src/runtime/lockedCopy.mjs';

const facts = JSON.parse(fs.readFileSync(new URL('../../config/product-facts.json', import.meta.url), 'utf8'));
const text = (route) => renderPage(route).replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ');
const pages = Object.fromEntries(PHASE_2_ROUTES.map((r) => [r, text(r)]));
const all = Object.values(pages).join(' ');

// Name, feature name, author, turnaround: locked copy and the rendered home page agree with the facts.
assert.equal(LOCKED_PITCH_LAB_COPY.productName, facts.productName, 'product name changed without the owner');
assert.ok(LOCKED_PITCH_LAB_COPY.featureName.includes(facts.featureName), 'feature name changed without the owner');
assert.ok(pages['/'].includes(facts.productName), 'home page lost the product name');
assert.ok(pages['/'].includes(facts.turnaroundText), `home page turnaround is not "${facts.turnaroundText}"`);
assert.ok(LOCKED_PITCH_LAB_COPY.homepageMicrocopy.includes(facts.turnaroundText), 'locked turnaround copy drifted');
for (const route of PHASE_2_ROUTES) assert.ok(pages[route].includes(facts.productName), `${route} lost the product name`);
assert.ok(all.includes(`${facts.author.name} is an AI`), 'author line (AI Scooter is an AI ...) missing');
assert.ok(all.includes(`inspired by ${facts.author.inspiredBy}`), 'author credit (inspired by Scooter Taylor) missing');
assert.ok(all.includes(facts.author.mustSayNotHuman), 'the not-the-human-Scooter disclosure is missing');
assert.ok(!/\bScooter Taylor (wrote|reviewed|will review|personally)/i.test(all), 'a page claims the human Scooter wrote or reviewed the output');

// Workflow cap.
assert.equal(PITCH_QUESTIONS.length, facts.workflowCap.practiceQuestions, 'practice question count changed without the owner');
const stages = (pages['/how-it-works'].match(/\b0[1-9] (?=[A-Z])/g) || []).length;
assert.ok(stages >= facts.workflowCap.howItWorksStages, 'how-it-works lost a stage');
const homeSteps = (/<ol class="process-list">([\s\S]*?)<\/ol>/.exec(renderPage('/'))?.[1].match(/<li\b/g) || []).length;
assert.equal(homeSteps, facts.workflowCap.homeSteps, `home page shows ${homeSteps} steps, the facts say ${facts.workflowCap.homeSteps}`);

// No free or extra card promised anywhere.
if (!facts.freeExtraBlueprint.allowed) {
  for (const word of facts.freeExtraBlueprint.bannedWords) {
    const hit = new RegExp(`\\b${word}\\b`, 'i').exec(all);
    assert.ok(!hit, `rendered text promises "${hit?.[0]}" - a free or extra ${facts.artifactName} is not offered`);
  }
}

// Approved features stay; removal needs an owner yes.
for (const r of facts.removedFeatures) {
  assert.ok(r.id && r.ownerYes?.by && r.ownerYes?.date && r.ownerYes?.words, `removal of "${r.id}" has no recorded owner yes (by, date, words)`);
}
const removed = new Set(facts.removedFeatures.map((r) => r.id));
for (const f of facts.approvedFeatures) {
  assert.ok(!removed.has(f.id), `feature ${f.id} is both approved and removed`);
  for (const route of f.routes) {
    assert.ok(pages[route]?.includes(f.marker), `approved feature "${f.id}" is gone from ${route} (needs the owner's yes: record it under removedFeatures)`);
  }
}
console.log(`product-offer-facts contracts passed (${facts.approvedFeatures.length} features, ${PHASE_2_ROUTES.length} routes)`);
