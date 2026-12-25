// The one-time clip batch (scripts/render-clips.mjs) never starts a render it cannot afford or price.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkBatch, selectClips, inR2, openLedger, renderJobs, CAP_DOLLARS } from '../../scripts/render-clips.mjs';

const q = (dollars) => ({ id: 'x', seconds: 5, dollars });

assert.equal(CAP_DOLLARS, 25);
assert.equal(checkBatch({ quotes: [q(5.18)], balance: 0 }).ok, false, 'a $0 wallet stops the run');
assert.match(checkBatch({ quotes: [q(5.18)], balance: 0 }).reason, /wallet has \$0\.00/);
assert.equal(checkBatch({ quotes: [q(5.18)], balance: null }).ok, false, 'an unreadable balance is refused, never assumed');
assert.equal(checkBatch({ quotes: [q(5.18)], balance: NaN }).ok, false);
assert.equal(checkBatch({ quotes: [q(10), q(10), q(5.01)], balance: 100 }).ok, false, 'over the $25 cap is refused');
assert.equal(checkBatch({ quotes: [q(10), q(10), q(5)], balance: 100 }).ok, true, 'exactly $25 is allowed');
assert.equal(checkBatch({ quotes: [q(NaN)], balance: 100 }).ok, false, 'a missing quote is refused');
assert.equal(checkBatch({ quotes: [q(1)], balance: 1 }).ok, true);
assert.equal(checkBatch({ quotes: [], balance: null }).ok, true, 'nothing to render needs no wallet');

assert.equal(selectClips({ batch: '1' }).length, 12);
assert.ok(selectClips({ batch: 'all' }).length >= 50);
assert.throws(() => selectClips({ ids: ['welcome', 'not-a-clip'] }), /unknown clip id/);

// The script never renders in a dry run: the HeyGen create call sits after the --run gate.
const source = readFileSync(new URL('../../scripts/render-clips.mjs', import.meta.url), 'utf8');
assert.ok(source.indexOf("if (!go) {") < source.indexOf('await renderJobs({\n    jobs'), 'dry run returns before any paid create call');

// Only R2's own "no such key" means a clip is missing; any other failed read stops the run.
const fails = (stderr) => () => { throw Object.assign(new Error('Command failed'), { stderr }); };
assert.equal(inR2('welcome', tmpdir(), () => ''), true);
assert.equal(inR2('welcome', tmpdir(), fails('✘ [ERROR] The specified key does not exist.')), false);
for (const stderr of ['✘ [ERROR] Authentication error [code: 10000]', 'fetch failed', 'The specified bucket does not exist.', '']) {
  assert.throws(() => inR2('welcome', tmpdir(), fails(stderr)), /nothing is rendered/, `an R2 read failing with "${stderr}" must not read as missing`);
}

// A paid render survives a poll timeout or a failed upload: the next run resumes it and never pays again.
const ledgerFile = path.join(mkdtempSync(path.join(tmpdir(), 'ledger-test-')), 'pending.json');
let creates = 0;
const attempt = ({ status = 'completed', upload = async () => {}, download = async () => Buffer.from('mp4') } = {}) => renderJobs({
  jobs: [{ clip: { id: 'welcome' }, payload: {} }],
  ledger: openLedger(ledgerFile),
  api: async (pathname, opts) => {
    if (opts?.method === 'POST') { creates += 1; return { video_id: `vid-${creates}` }; }
    return { status, video_url: 'https://video.test/x.mp4' };
  },
  download, upload, sleep: async () => {}, log: () => {}
});
await assert.rejects(attempt({ status: 'processing' }), /FAILED welcome: processing/);
await assert.rejects(attempt({ download: async () => { throw new Error('video download -> 403'); } }), /403/);
await assert.rejects(attempt({ upload: async () => { throw new Error('R2 put failed'); } }), /R2 put failed/);
assert.equal(openLedger(ledgerFile).get('welcome'), 'vid-1', 'the paid video_id is kept until the clip is stored');
await attempt();
assert.equal(creates, 1, 'one paid render across a timeout, two failures and the resume');
assert.equal(openLedger(ledgerFile).get('welcome'), undefined, 'a stored clip leaves the ledger');
await assert.rejects(attempt({ status: 'failed' }), /FAILED welcome: failed/);
assert.equal(openLedger(ledgerFile).get('welcome'), undefined, 'a render HeyGen says is dead may be started again');
writeFileSync(ledgerFile, 'not json');
assert.throws(() => openLedger(ledgerFile), /cannot be read/, 'a damaged ledger stops the run');
console.log('render-clips contracts passed');
