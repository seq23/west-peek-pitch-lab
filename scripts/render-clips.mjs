// One-time batch: render Scooter's recorded clips (docs/SCOOTER_CLIP_LIBRARY.md) and put them in R2.
//
//   node scripts/render-clips.mjs --batch 1            DRY RUN: lists clips x seconds x price, spends nothing
//   node scripts/render-clips.mjs --batch 1 --run      renders (needs the wallet funded by her)
//   flags: --batch 1|all  --ids a,b,c  --turbo  --run
//
// Per clip: Fish audio (his existing voice clone) -> HeyGen Avatar 6 over his approved still
// (POST /v3/models/avatars, audio and photo sent inline) -> poll GET /v3/models/videos/{id} -> R2 clips/<id>.mp4.
// A clip already in R2 is skipped, so a second run never pays twice. Every price is HeyGen's own
// POST /v3/pricing/estimate (read only) BEFORE anything is rendered, and the whole batch is refused if it
// would pass the $25 cap or the wallet balance cannot be read or does not cover it.
// Keys come from the vault (cd ~/GitHub/boss-os && npm run -s vault:run -- node <path>/render-clips.mjs ...).
// Never prints a key or the voice id. Never enters a card: a $0 wallet stops the run.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CLIPS, clipKey } from '../src/server/avatar/clipLibrary.mjs';

export const CAP_DOLLARS = 25;
const HEYGEN = 'https://api.heygen.com';
const MODELS = { quality: 'heygen-avatar-6', turbo: 'heygen-avatar-6-turbo' };

export function selectClips({ batch = '1', ids = null } = {}) {
  if (ids) {
    const wanted = new Set(ids);
    const picked = CLIPS.filter((clip) => wanted.has(clip.id));
    if (picked.length !== wanted.size) throw new Error(`unknown clip id in --ids: ${[...wanted].filter((id) => !picked.some((clip) => clip.id === id)).join(', ')}`);
    return picked;
  }
  if (batch === 'all') return [...CLIPS];
  return CLIPS.filter((clip) => clip.batch === Number(batch));
}

// Decide before any render. quotes: [{ id, seconds, dollars }]; balance: wallet dollars or null (unknown).
// Unknown balance, a missing quote or a total over the cap is a refusal, never a go.
export function checkBatch({ quotes, balance, cap = CAP_DOLLARS }) {
  if (!quotes.length) return { ok: true, total: 0, reason: 'nothing to render' };
  if (quotes.some((q) => !Number.isFinite(q.dollars) || q.dollars < 0)) return { ok: false, reason: 'a clip has no usable price quote' };
  const total = Math.round(quotes.reduce((sum, q) => sum + q.dollars, 0) * 100) / 100;
  if (total > cap) return { ok: false, total, reason: `batch costs $${total.toFixed(2)}, over the $${cap} cap` };
  if (!Number.isFinite(balance)) return { ok: false, total, reason: 'wallet balance could not be read' };
  if (balance < total) return { ok: false, total, reason: `wallet has $${balance.toFixed(2)}, the batch needs $${total.toFixed(2)}` };
  return { ok: true, total };
}

const need = (name) => { const v = process.env[name]; if (!v) throw new Error(`${name} is not set (run through the vault)`); return v; };
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });

async function heygen(pathname, { method = 'GET', body } = {}) {
  const res = await fetch(`${HEYGEN}${pathname}`, { method, headers: { 'x-api-key': need('HEYGEN_API_KEY'), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`HeyGen ${method} ${pathname} -> ${res.status} ${json?.error?.code || json?.error?.message || ''}`.trim());
  return json.data ?? json;
}

async function fishAudio(text) {
  const res = await fetch('https://api.fish.audio/v1/tts', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${need('FISH_API_KEY')}`, model: process.env.FISH_TTS_MODEL || 's2-pro', accept: 'audio/mpeg' },
    body: JSON.stringify({ text, reference_id: need('FISH_VOICE_REFERENCE_ID'), format: 'mp3', mp3_bitrate: 128, normalize: true, latency: 'normal' })
  });
  if (!res.ok) throw new Error(`Fish TTS -> ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

function audioSeconds(buf, dir) {
  const file = path.join(dir, 'probe.mp3'); writeFileSync(file, buf);
  return Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file]).trim());
}

function inR2(id, dir) {
  try { run('npx', ['wrangler', 'r2', 'object', 'get', `pitch-lab-clips/${clipKey(id)}`, '--file', path.join(dir, 'exists.tmp'), '--remote']); return true; } catch { return false; }
}

function body(model, photoB64, audioBuf) {
  return {
    model,
    reference_images: [{ type: 'base64', media_type: 'image/png', data: photoB64 }],
    audio: { type: 'base64', media_type: 'audio/mpeg', data: audioBuf.toString('base64') },
    resolution: '1080p',
    motion_expressiveness: 'less'
  };
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const go = args.includes('--run');
  const model = MODELS[args.includes('--turbo') ? 'turbo' : 'quality'];
  const clips = selectClips({ batch: flag('--batch') || '1', ids: flag('--ids') ? flag('--ids').split(',') : null });
  const dir = mkdtempSync(path.join(tmpdir(), 'render-clips-'));
  const photo = readFileSync(new URL('../public/assets/avatar/scooter-avatar-source.png', import.meta.url)).toString('base64');

  const todo = clips.filter((clip) => !inR2(clip.id, dir));
  console.log(`${clips.length} clips selected, ${clips.length - todo.length} already in R2, ${todo.length} to render (${model}).`);
  const jobs = [];
  for (const clip of todo) {
    const audio = await fishAudio(clip.line);
    const seconds = audioSeconds(audio, dir);
    const payload = body(model, photo, audio);
    const est = await heygen('/v3/pricing/estimate', { method: 'POST', body: { type: 'POST /v3/models/avatars', body: payload, duration_seconds: seconds } });
    const dollars = est.cost_unit === 'api_credit' ? Number(est.estimated_cost) : NaN;
    jobs.push({ clip, payload, seconds, dollars });
    console.log(`  ${clip.id.padEnd(24)} ${seconds.toFixed(1).padStart(5)} s  $${Number.isFinite(dollars) ? dollars.toFixed(2) : '?'}`);
  }
  let balance = null;
  try { balance = Number((await heygen('/v3/users/me'))?.wallet?.remaining_balance); } catch { balance = null; }
  const verdict = checkBatch({ quotes: jobs.map((j) => ({ id: j.clip.id, seconds: j.seconds, dollars: j.dollars })), balance });
  console.log(`Total $${(verdict.total ?? 0).toFixed(2)} of the $${CAP_DOLLARS} cap; wallet ${Number.isFinite(balance) ? `$${balance.toFixed(2)}` : 'unknown'}.`);
  if (!verdict.ok) { console.error(`REFUSED: ${verdict.reason}`); process.exit(2); }
  if (!go) { console.log('Dry run: nothing rendered. Add --run once the wallet is funded.'); return; }

  for (const job of jobs) {
    const { video_id: id } = await heygen('/v3/models/avatars', { method: 'POST', body: job.payload });
    let info = null;
    for (let i = 0; i < 90; i += 1) {
      await new Promise((r) => setTimeout(r, 10_000));
      info = await heygen(`/v3/models/videos/${id}`);
      if (['completed', 'failed', 'cancelled'].includes(info.status)) break;
    }
    if (info?.status !== 'completed') { console.error(`FAILED ${job.clip.id}: ${info?.status} ${info?.failure_code || ''}`); process.exit(3); }
    const file = path.join(dir, `${job.clip.id}.mp4`);
    writeFileSync(file, Buffer.from(await (await fetch(info.video_url)).arrayBuffer()));
    run('npx', ['wrangler', 'r2', 'object', 'put', `pitch-lab-clips/${clipKey(job.clip.id)}`, '--file', file, '--content-type', 'video/mp4', '--remote']);
    console.log(`  rendered and stored ${job.clip.id}`);
  }
}

if (process.argv[1] && process.argv[1].endsWith('render-clips.mjs')) main().catch((e) => { console.error(`STOPPED: ${e.message}`); process.exit(1); });
