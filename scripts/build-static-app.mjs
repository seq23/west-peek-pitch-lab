#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { renderPage, renderNotFoundPage } from '../src/ui/appShell.mjs';
import { PHASE_2_ROUTES } from '../src/runtime/phase2Routes.mjs';
import { sitemapXml, sitemapRoutes } from '../src/runtime/sitemap.mjs';

const root = process.cwd();
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });

const styles = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
fs.writeFileSync(path.join(dist, 'assets/styles.css'), styles);

const DEPLOY_EXCLUDED_PUBLIC_ASSETS = new Set([
  'assets/avatar/scooter-driving-video-source.mp4'
]);

function shouldCopyPublicAsset(relativePath) {
  return !DEPLOY_EXCLUDED_PUBLIC_ASSETS.has(relativePath.split(path.sep).join('/'));
}

function copyPublicAssetDir(relativeDir) {
  const source = path.join(root, 'public', relativeDir);
  if (!fs.existsSync(source)) return;
  const target = path.join(dist, relativeDir);
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    const relativeAssetPath = path.join(relativeDir, entry.name);
    if (!shouldCopyPublicAsset(relativeAssetPath)) continue;
    if (entry.isDirectory()) {
      fs.mkdirSync(to, { recursive: true });
      for (const nested of fs.readdirSync(from, { withFileTypes: true })) {
        const nestedRelativeAssetPath = path.join(relativeDir, entry.name, nested.name);
        if (nested.isFile() && shouldCopyPublicAsset(nestedRelativeAssetPath)) {
          fs.copyFileSync(path.join(from, nested.name), path.join(to, nested.name));
        }
      }
    } else if (entry.isFile()) fs.copyFileSync(from, to);
  }
}

copyPublicAssetDir('assets/avatar');
copyPublicAssetDir('assets/brand');
copyPublicAssetDir('assets/demo');

const runtimeSource = path.join(root, 'src/runtime');
const runtimeTarget = path.join(dist, 'assets');

// Every browser entry point imports sibling runtime modules. Copy the complete
// runtime module set so the deployed ESM graph cannot fail with a hidden 404.
for (const entry of fs.readdirSync(runtimeSource, { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.mjs')) {
    fs.copyFileSync(path.join(runtimeSource, entry.name), path.join(runtimeTarget, entry.name));
  }
}

// Stable browser-facing aliases remain explicit so HTML entry points do not
// depend on source filenames. Imported sibling modules keep their .mjs names.
const clientEntryAliases = {
  'practiceFlow.mjs': 'practice-flow.js',
  'aiStoryCardClient.mjs': 'ai-story-card.js',
  'shareFlow.mjs': 'share-flow.js',
  'deleteMyInfo.mjs': 'delete-my-info.js',
  'sessionExperience.mjs': 'session-experience.js',
  'demoPlayer.mjs': 'demo-player.js'
};
for (const [moduleFile, outputName] of Object.entries(clientEntryAliases)) {
  fs.copyFileSync(path.join(runtimeSource, moduleFile), path.join(runtimeTarget, outputName));
}

for (const route of PHASE_2_ROUTES) {
  const filePath = route === '/' ? path.join(dist, 'index.html') : path.join(dist, route.slice(1), 'index.html');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, renderPage(route));
}

const redirectLines = PHASE_2_ROUTES.filter((route) => route !== '/').map((route) => `${route} ${route}/ 301`);
fs.writeFileSync(path.join(dist, '_redirects'), redirectLines.join('\n') + '\n');

// Scripts and styles keep the same file name across deploys, so a browser that kept them for
// Pages' default 4 hours ran the old code against new pages after a fix shipped (seen 23 Dec 2026:
// a returning visitor's /share still showed the removed intake codes). Make browsers check the
// ETag every time; an unchanged file still comes back as a cheap 304.
fs.writeFileSync(path.join(dist, '_headers'), [
  '/assets/*.js',
  '  Cache-Control: public, max-age=0, must-revalidate',
  '/assets/*.css',
  '  Cache-Control: public, max-age=0, must-revalidate',
  ''
].join('\n'));

// robots.txt and sitemap.xml. Without these two files Pages answered /robots.txt
// and /sitemap.xml with the SPA's index.html as text/html, so a crawler asking
// for the crawl policy got a web page and there was no sitemap at all.
//
// robots.txt is authored at public/robots.txt rather than generated, because it
// is the same portfolio-wide body on every West Peek property and a generator
// here would let this one drift. copyPublicAssetDir only walks asset
// subdirectories, so it is copied explicitly.
const robotsSource = path.join(root, 'public', 'robots.txt');
if (!fs.existsSync(robotsSource)) {
  throw new Error('public/robots.txt is missing; the deployed site would serve the SPA shell at /robots.txt');
}
fs.copyFileSync(robotsSource, path.join(dist, 'robots.txt'));

// The sitemap lists every indexable route (src/runtime/sitemap.mjs leaves out session-status pages).
fs.writeFileSync(path.join(dist, 'sitemap.xml'), sitemapXml());

// 404.html: with it, Cloudflare Pages answers an unknown address with a real 404; without it every
// address (/about, /llms.txt, a typo) got the home page with status 200.
fs.writeFileSync(path.join(dist, '404.html'), renderNotFoundPage());

// llms.txt: authored at public/llms.txt, a plain-text summary for AI answer engines.
const llmsSource = path.join(root, 'public', 'llms.txt');
if (!fs.existsSync(llmsSource)) throw new Error('public/llms.txt is missing; the deployed site would have no llms.txt');
fs.copyFileSync(llmsSource, path.join(dist, 'llms.txt'));

console.log(`Built static app routes: ${PHASE_2_ROUTES.length}; robots.txt + sitemap.xml (${sitemapRoutes().length} URLs) + 404.html + llms.txt`);
