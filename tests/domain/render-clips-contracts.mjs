// The one-time clip batch (scripts/render-clips.mjs) never starts a render it cannot afford or price.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkBatch, selectClips, CAP_DOLLARS } from '../../scripts/render-clips.mjs';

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
assert.ok(source.indexOf("if (!go) {") < source.indexOf("'/v3/models/avatars', { method: 'POST', body: job.payload }"), 'dry run returns before any paid create call');
console.log('render-clips contracts passed');
