#!/usr/bin/env node
// Runs the 20 practice pitches (all made up) through one checkout's REAL pipeline: prompt, provider, schema, voice guard.
//   node evals/scooter-prompt/run.mjs <checkout dir> <out.json> [pitches.json|holdout.json]
// Env: EVAL_KEY_NAMES (comma list of env vars holding free Gemini keys, rotated), GEMINI_MODEL.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [dir, out, set = 'pitches.json'] = process.argv.slice(2);
if (!dir || !out) { console.error('usage: run.mjs <checkout dir> <out.json>'); process.exit(2); }
const { generatePitchStoryCard } = await import(pathToFileURL(resolve(dir, 'src/server/ai/aiService.mjs')));
const pitches = JSON.parse(readFileSync(new URL(set, import.meta.url)));
const keys = (process.env.EVAL_KEY_NAMES || 'GEMINI_API_KEY').split(',').map((name) => process.env[name]).filter(Boolean);
if (!keys.length) { console.error('NAMED STOP [NO_KEYS]'); process.exit(3); }
let turn = 0;
const results = await Promise.all(pitches.map(async (pitch, index) => {
  await new Promise((done) => setTimeout(done, index * 700));
  const failures = [];
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const env = { LLM_PROVIDER: 'gemini', LLM_FALLBACK_ENABLED: 'false', GEMINI_MODEL: process.env.GEMINI_MODEL, GEMINI_API_KEY: keys[turn++ % keys.length] };
    const result = await generatePitchStoryCard({ env, answers: pitch.answers });
    if (result.ok) return { id: pitch.id, failures, body: result.body };
    failures.push(result.body.schemaErrors ? { schema: result.body.schemaErrors } : result.body.providerAttempts?.[0]?.reason || result.body);
    await new Promise((done) => setTimeout(done, 3000));
  }
  return { id: pitch.id, failures, body: null };
}));
writeFileSync(out, JSON.stringify(results, null, 1));
const ok = results.filter((r) => r.body).length;
console.log(`${out}: ${ok}/${pitches.length} answered; guard replaced ${results.filter((r) => r.body?.finalScooterSummary.scriptGuard).length}; failed tries ${results.reduce((n, r) => n + r.failures.length, 0)}`);
process.exit(ok === pitches.length ? 0 : 1);
