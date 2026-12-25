// Guard for the footer and the silent demo (panel decisions 2026-12-23):
// 1. every page's footer carries the six policy links, the four-part disclosure and the community links,
//    and none of the retired claims (westpeek.ventures, "invest", "5,000+", "West Peek pitch competition");
// 2. the footer keeps the hidden contract-anchor span with the locked AI disclosure;
// 3. the demo (hero link, section, how-it-works video) exists ONLY with a complete manifest on disk,
//    is muted, inline, never preloaded, and has a text alternative (steps list + aria-label);
// 4. a manifest that names a missing file renders nothing (no 404 video).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { renderPage } from '../../src/ui/appShell.mjs';
import { loadDemoManifest } from '../../src/ui/demoVideo.mjs';
import { renderHomeLanding, renderHowItWorks } from '../../src/ui/publicLanding.mjs';
import { shouldAutoplay, chooseCut } from '../../src/runtime/demoPlayer.mjs';

const footerOf = (html) => html.match(/<footer[\s\S]*?<\/footer>/)?.[0] ?? '';

for (const route of ['/', '/how-it-works', '/practice', '/privacy', '/contact']) {
  const footer = footerOf(renderPage(route));
  assert.ok(footer, `${route} has a footer`);
  for (const policy of ['/privacy', '/terms', '/ai-disclosure', '/founder-network-notice', '/data-consent', '/delete-my-info']) {
    assert.ok(footer.includes(`href="${policy}"`), `${route} footer links ${policy}`);
  }
  assert.ok(footer.includes('https://joinwestpeek.com/'), `${route} footer links the community`);
  for (const social of ['instagram.com/westpeek', 'youtube.com/@scootertaylor', 'x.com/WestPeek']) {
    assert.ok(footer.includes(social), `${route} footer links ${social}`);
  }
  assert.match(footer, /not investment, legal, tax, securities or financial advice/, `${route} disclosure: advice`);
  assert.match(footer, /guarantees no funding, review, meetings or introductions/, `${route} disclosure: no guarantee`);
  // Deliberate update (legal PR, 23 Dec 2026): the footer now says "only if you choose to share it" and names the founder-network box; the pin still demands that sharing the card is optional.
  assert.match(footer, /only if you (choose to )?share it/, `${route} disclosure: share is optional`);
  assert.match(footer, /outside AI services/, `${route} disclosure: outside AI`);
  assert.doesNotMatch(footer, /westpeek\.ventures/i, `${route} footer has no fund domain`);
  assert.doesNotMatch(footer, /\binvest(?!ment)/i, `${route} footer does not solicit investment`);
  assert.doesNotMatch(footer, /5,000\+|pitch competition winners|West Peek pitch competition/i, `${route} footer has no unproven claim`);
  assert.match(footer, /contract-anchor[^>]*>[^<]*AI Scooter is an AI storytelling coach inspired by Scooter Taylor/, `${route} footer keeps the locked AI disclosure anchor the old footer carried`);
}

// Demo: absent by default (no manifest on this branch's disk) and on a bad manifest.
const home = renderHomeLanding({ scooterStage: '', demo: null });
assert.doesNotMatch(home, /data-demo-video|id="demo"|Watch the short demo/, 'no demo without a manifest');
assert.match(home, /See how it works/, 'home keeps its See how it works link without a manifest');
assert.match(renderHowItWorks({ scooterStage: '', demo: null }), /experience-diagram/, 'how-it-works keeps its diagram without a manifest');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-'));
const manifest = { phone: { file: 'p.mp4', poster: 'p.webp' }, tablet: { file: 't.mp4', poster: 't.webp' } };
fs.writeFileSync(path.join(dir, 'demo-manifest.json'), JSON.stringify(manifest));
assert.equal(loadDemoManifest(dir), null, 'manifest naming missing files is refused');
assert.equal(loadDemoManifest(path.join(dir, 'nope')), null, 'unreadable directory is refused');
for (const name of ['p.mp4', 'p.webp', 't.mp4']) fs.writeFileSync(path.join(dir, name), 'x');
assert.equal(loadDemoManifest(dir), null, 'one missing file (tablet poster) still refuses');
fs.writeFileSync(path.join(dir, 't.webp'), 'x');
const loaded = loadDemoManifest(dir);
assert.ok(loaded, 'complete manifest loads');
fs.writeFileSync(path.join(dir, 'demo-manifest.json'), JSON.stringify({ ...manifest, phone: { file: '../../etc/passwd', poster: 'p.webp' } }));
assert.equal(loadDemoManifest(dir), null, 'a path-traversing file name is refused');

const withDemo = renderHomeLanding({ scooterStage: '', demo: loaded });
assert.match(withDemo, /id="demo"/);
assert.match(withDemo, /<video[^>]*\bmuted\b[^>]*\bplaysinline\b/, 'demo video is muted and inline');
assert.match(withDemo, /<video[^>]*preload="none"/, 'demo video never preloads');
assert.match(withDemo, /<video[^>]*\bcontrols\b/, 'native controls are on until the script takes over');
assert.match(withDemo, /<video[^>]*aria-label="[^"]+"/, 'demo video has a label');
assert.match(withDemo, /<ol class="demo-steps"/, 'demo has a text alternative');
assert.match(withDemo, /href="#demo"/, 'hero links to the demo');
assert.doesNotMatch(withDemo, /<video[^>]*\bautoplay\b/, 'no bare autoplay attribute');
assert.match(renderHowItWorks({ scooterStage: '', demo: loaded }), /data-demo-video/, 'how-it-works shows the demo with a manifest');
assert.doesNotMatch(renderHowItWorks({ scooterStage: '', demo: loaded }), /experience-diagram/, 'the demo replaces the diagram');

// Player rules: no autoplay under reduced motion or Save-Data; tablet cut at 768 px.
const win = (reduced, saveData, wide) => ({
  matchMedia: (q) => ({ matches: q.includes('reduced-motion') ? reduced : wide }),
  navigator: { connection: { saveData } }
});
assert.equal(shouldAutoplay(win(false, false, false)), true);
assert.equal(shouldAutoplay(win(true, false, false)), false, 'reduced motion never autoplays');
assert.equal(shouldAutoplay(win(false, true, false)), false, 'Save-Data never autoplays');
assert.equal(chooseCut(win(false, false, false)), 'phone');
assert.equal(chooseCut(win(false, false, true)), 'tablet');

console.log('footer-demo-contracts: ok');
