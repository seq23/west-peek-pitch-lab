// After a deploy, a returning visitor must get the new scripts, not a 4-hour-old copy.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const headers = fs.readFileSync(path.resolve('dist/_headers'), 'utf8');
for (const pattern of ['/assets/*.js', '/assets/*.css']) {
  const at = headers.indexOf(pattern + '\n');
  assert.ok(at !== -1, `dist/_headers has no rule for ${pattern}`);
  const rule = headers.slice(at).split('\n')[1] || '';
  assert.match(rule, /^\s+Cache-Control:.*max-age=0.*must-revalidate/i, `${pattern} must be revalidated on every load`);
}
console.log('asset cache contracts: ok');
