// The offset that puts a new step's heading below the sticky header and the Scooter dock (src/runtime/stepScroll.mjs).
// Pure arithmetic over what the browser reports at call time: the dock height is never a constant.
import assert from 'node:assert/strict';
import { stepOffset, scrollStepHeadingIntoView } from '../../src/runtime/stepScroll.mjs';

// Phone: compact dock, sticky under a sticky header. Heading must clear the bottom of the stuck dock.
assert.equal(stepOffset({ headerBottom: 64, headerSticky: true, dockSticky: true, dockTop: 76, dockHeight: 102, gap: 16 }), 76 + 102 + 16, 'phone: dock top + dock height + gap');
// The same dock taller (a different viewport, a longer transcript) moves the offset: nothing is a constant.
assert.equal(stepOffset({ headerBottom: 72, headerSticky: true, dockSticky: true, dockTop: 84, dockHeight: 140, gap: 16 }), 84 + 140 + 16, 'a taller dock gives a larger offset');
// Desktop: the open dock scrolls away (not sticky); only the header counts.
assert.equal(stepOffset({ headerBottom: 72, headerSticky: true, dockSticky: false, dockTop: 84, dockHeight: 245, gap: 16 }), 72 + 16, 'desktop: the unstuck dock adds nothing');
// No script, no dock, no sticky header: just the gap, never NaN or negative.
assert.equal(stepOffset({}), 16, 'nothing measured gives the gap only');
assert.equal(stepOffset({ headerBottom: Number.NaN, headerSticky: true, dockSticky: true, dockTop: -5, dockHeight: Number.NaN }), 16, 'garbage measurements never produce NaN or a negative offset');

// The jump: while scrollIntoView runs the page must not animate (smooth scroll stalled in WebKit when the page changed height),
// the root padding is zero, and both are put back after.
{
  const seen = [];
  const root = { style: { scrollPaddingTop: '8rem', scrollBehavior: 'smooth' } };
  const doc = { defaultView: { getComputedStyle: () => ({ position: 'static', top: '0px' }) }, querySelector: () => null, documentElement: root };
  const heading = { style: {}, scrollIntoView(arg) { seen.push({ arg, behavior: root.style.scrollBehavior, padding: root.style.scrollPaddingTop, margin: this.style.scrollMarginTop }); } };
  assert.equal(scrollStepHeadingIntoView(heading, doc), true);
  assert.deepEqual(seen, [{ arg: { block: 'start', behavior: 'auto' }, behavior: 'auto', padding: '0px', margin: '16px' }], 'the call jumps with zero root padding and a 16px margin when nothing sticks');
  assert.equal(root.style.scrollBehavior, 'smooth', 'the page smooth-scroll setting is restored');
  assert.equal(root.style.scrollPaddingTop, '8rem', 'the page scroll padding is restored');
}
console.log('step-scroll contracts OK');
