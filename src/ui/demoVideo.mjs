// The silent "See it work" demo. Node-only (the static build renders pages here).
// The section, the hero's "Watch the demo" link and the how-it-works video exist ONLY when
// public/assets/demo/demo-manifest.json is present and every file it names is on disk, so a page
// never shows a video that would 404. The files are made by scripts/record-demo.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEMO_DIR = fileURLToPath(new URL('../../public/assets/demo/', import.meta.url));

export const DEMO_LABEL = 'Silent demo: a sample founder builds a Founder Story Card in Pitch Lab on a phone';
export const DEMO_STEPS = [
  'Enter a name, email and company. No account.',
  'Answer one question at a time while the Founder Story Card fills in.',
  'Generate the Founder Story Card, then copy it.',
  'Choose whether to share it with West Peek. Nothing is shared until you do.'
];

export function loadDemoManifest(dir = DEMO_DIR) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'demo-manifest.json'), 'utf8'));
    for (const cut of ['phone', 'tablet']) {
      const entry = manifest[cut];
      if (!entry || !entry.file || !entry.poster) return null;
      for (const name of [entry.file, entry.poster]) {
        if (path.basename(name) !== name || !fs.statSync(path.join(dir, name)).isFile()) return null;
      }
    }
    return manifest;
  } catch {
    return null;
  }
}

const esc = (value) => String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function demoHeroLink(manifest, fallbackHtml) {
  if (!manifest) return fallbackHtml;
  return '<a class="text-link" href="#demo">Watch the short demo <span aria-hidden="true">↓</span></a>';
}

function videoBlock(manifest, id) {
  const base = '/assets/demo/';
  return `<div class="demo-frame">
      <video class="demo-video" muted playsinline loop preload="none" disablepictureinpicture controls
        poster="${base}${esc(manifest.phone.poster)}" src="${base}${esc(manifest.phone.file)}"
        data-demo-video data-phone-src="${base}${esc(manifest.phone.file)}" data-phone-poster="${base}${esc(manifest.phone.poster)}"
        data-tablet-src="${base}${esc(manifest.tablet.file)}" data-tablet-poster="${base}${esc(manifest.tablet.poster)}"
        aria-label="${esc(DEMO_LABEL)}" aria-describedby="${id}-steps"></video>
      <button type="button" class="demo-toggle" data-demo-toggle hidden>Pause demo</button>
    </div>`;
}

function stepsBlock(id) {
  return `<ol class="demo-steps" id="${id}-steps">${DEMO_STEPS.map((step) => `<li>${esc(step)}</li>`).join('')}</ol>`;
}

const NOTE = 'Sample founder. Sped up: a real session takes about 5–7 minutes.';

// Home page, directly after the hero.
export function renderDemoSection(manifest) {
  if (!manifest) return '';
  return `<section class="landing-section demo-section" id="demo" aria-labelledby="demo-title">
    <div class="demo-copy">
      <p class="eyebrow">See it work</p>
      <h2 id="demo-title">Watch a founder build her Story Card.</h2>
    </div>
    ${videoBlock(manifest, 'demo')}
    <div class="demo-copy demo-copy-after">
      ${stepsBlock('demo')}
      <p class="demo-note">${NOTE}</p>
      <a class="button primary button-large" href="/practice">Start Step 1</a>
    </div>
  </section>`;
}

// /how-it-works: the same cut replaces the text-only "Inside the room" diagram.
export function renderHowItWorksDemo(manifest, fallbackHtml) {
  if (!manifest) return fallbackHtml;
  return `<section class="landing-section demo-section" id="demo" aria-labelledby="what-you-see-title">
    <div class="demo-copy">
      <p class="eyebrow">Inside the room</p>
      <h2 id="what-you-see-title">Scooter stays present while the work stays simple.</h2>
    </div>
    ${videoBlock(manifest, 'demo')}
    <div class="demo-copy demo-copy-after">
      ${stepsBlock('demo')}
      <p class="demo-note">${NOTE}</p>
      <a class="button primary button-large" href="/practice">Start Step 1</a>
    </div>
  </section>`;
}
