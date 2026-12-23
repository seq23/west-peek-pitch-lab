// Guard (her legal call, 23 Dec 2026): the trust copy names every outside AI company the server really calls,
// and names none it does not. Hosts and *_API_KEY names are READ FROM THE CODE in functions/ and src/server,
// so a new provider added there without a line in src/runtime/aiProcessors.mjs fails this test.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AI_PROCESSORS, NON_AI_HOSTS, NON_AI_ENV_KEYS } from '../../src/runtime/aiProcessors.mjs';
import { renderPage } from '../../src/ui/appShell.mjs';
import { DISCLOSURES } from '../../src/runtime/disclosures.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const toText = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function walk(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return walk(rel);
    return /\.(mjs|js)$/.test(e.name) ? [rel] : [];
  });
}

export function scanCode(files, readFile = (f) => fs.readFileSync(path.join(root, f), 'utf8')) {
  const hosts = new Set();
  const envKeys = new Set();
  for (const f of files) {
    const text = readFile(f);
    for (const m of text.matchAll(/https?:\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,})/gi)) hosts.add(m[1].toLowerCase());
    for (const m of text.matchAll(/\b([A-Z][A-Z0-9_]*_API_KEY)\b/g)) envKeys.add(m[1]);
  }
  return { hosts, envKeys };
}

// Pure check, so it can be proven red on a made-up provider below.
export function missingFromCopy({ hosts, envKeys }, processors = AI_PROCESSORS) {
  const named = new Set(processors.flatMap((p) => p.hosts));
  const keys = new Set(processors.flatMap((p) => p.envKeys));
  const problems = [];
  for (const h of hosts) if (!NON_AI_HOSTS[h] && !named.has(h)) problems.push(`code calls ${h}, which no processor in aiProcessors.mjs names`);
  for (const k of envKeys) if (!NON_AI_ENV_KEYS.includes(k) && !keys.has(k)) problems.push(`code reads ${k}, which no processor in aiProcessors.mjs names`);
  return problems;
}

const found = scanCode([...walk('functions'), ...walk('src/server')]);
assert.ok(found.hosts.size >= 6, `host scan saw only ${found.hosts.size} hosts: the scan is broken, not the code`);
assert.ok(found.envKeys.size >= 6, `key scan saw only ${found.envKeys.size} keys`);
assert.deepEqual(missingFromCopy(found), [], 'a provider called in code is not named in the trust copy');

// The scan goes red on a provider that is in code but not in the copy.
assert.ok(missingFromCopy({ hosts: new Set(['api.newvendor.ai']), envKeys: new Set(['NEWVENDOR_API_KEY']) }).length === 2, 'scan does not catch an unnamed provider');

// Names none the code does not call: every listed host and key is really in code.
for (const p of AI_PROCESSORS) {
  for (const h of p.hosts) assert.ok(found.hosts.has(h), `${p.name} is named in the copy but ${h} is not called in code`);
  assert.ok(p.envKeys.some((k) => found.envKeys.has(k)), `${p.name} is named in the copy but none of its keys (${p.envKeys}) is read in code`);
  assert.match(p.termsUrl, /^https:\/\//, `${p.name} has no terms link`);
}
for (const [h, why] of Object.entries(NON_AI_HOSTS)) assert.ok(found.hosts.has(h), `NON_AI_HOSTS lists ${h} (${why}) but code never calls it`);

// Rendered everywhere it is promised: /privacy (list + links), the footer, the trust notes, the notice before Generate.
const privacy = renderPage('/privacy');
const section = /<section class="policy-providers"[\s\S]*?<\/section>/.exec(privacy)?.[0] || '';
const listed = [...section.matchAll(/data-ai-processor="([a-z]+)"/g)].map((m) => m[1]);
assert.deepEqual(listed, AI_PROCESSORS.map((p) => p.id), '/privacy does not list exactly the processors in aiProcessors.mjs');
assert.equal((section.match(/<a href="https:\/\/[^"]+"/g) || []).length, AI_PROCESSORS.length, '/privacy does not link every processor\'s terms');
const surfaces = {
  '/privacy section': toText(section),
  footer: DISCLOSURES.footer,
  'Before you generate notice': DISCLOSURES.aiProviderNotice,
  '/practice trust note': toText(/<aside class="session-trust-note"[\s\S]*?<\/aside>/.exec(renderPage('/practice'))?.[0] || ''),
  '/story-card trust note': toText(/<aside class="session-trust-note"[\s\S]*?<\/aside>/.exec(renderPage('/story-card'))?.[0] || ''),
  '/how-it-works trust panel': toText(/<section class="trust-panel"[\s\S]*?<\/section>/.exec(renderPage('/how-it-works'))?.[0] || '')
};
for (const [where, text] of Object.entries(surfaces)) {
  assert.ok(text.length > 100, `${where} came back empty: the surface was not found`);
  for (const p of AI_PROCESSORS) assert.ok(text.includes(p.name), `${where} does not name ${p.name}`);
  assert.match(text, /\bmay keep\b/i, `${where} does not say some of them may keep it`);
  assert.match(text, /\btrain\b/i, `${where} does not say they may train on it`);
}
console.log(`ai-processors contracts passed (${found.hosts.size} hosts, ${found.envKeys.size} keys scanned, ${Object.keys(surfaces).length} surfaces)`);
