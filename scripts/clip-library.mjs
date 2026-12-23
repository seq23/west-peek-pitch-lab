// The Scooter clip library: every line he can say on camera, rendered once (Fish clone audio, then one
// talking-video render), cached in R2 under clips/<id>.mp4 and reused forever. No clip is ever made per
// visitor. A model reading the founder's pitch only PICKS ids from this list and orders them; the
// founder-specific details are shown as text beside the video.
//
//   node scripts/clip-library.mjs            price table (stdout)
//   node scripts/clip-library.mjs --markdown rewrite docs/SCOOTER_CLIP_LIBRARY.md
//   node scripts/clip-library.mjs --batch    the first batch inside the cap
//
// Prices are HeyGen's own quote from POST /v3/pricing/estimate for POST /v3/models/avatars on 23 Dec 2026
// (read-only, nothing charged): 12.4 s of audio = 1.20 credits (heygen-avatar-6) or 0.60 (turbo); one credit = $1.
import { writeFileSync } from 'node:fs';

export const RATE_PER_SECOND = Object.freeze({ quality: 1.2 / 12.4, turbo: 0.6 / 12.4 });
export const CAP_DOLLARS = 25;
const WORDS_PER_SECOND = 2.6; // a measured pace of the Fish clone line (12.4 s for the 32-word sample)

// group: fixed | reaction | feedback | transition. batch: 1 = first batch, 2 = later. category = Story Strength category.
export const CLIPS = Object.freeze([
  // Fixed moments
  c('welcome', 'fixed', 1, 'Hey, I am Scooter. Give me your pitch the way you would say it to an investor, and I will tell you what lands and what does not.'),
  c('midpoint-checkin', 'fixed', 1, 'Nice, you are halfway. Keep going, the next question is the one most founders trip on.'),
  c('final-summary', 'fixed', 1, 'Okay. I have heard enough to tell you where this stands. Here is what I would keep, and what I would change.'),
  c('share-cta', 'fixed', 1, 'If this helped, share it with one founder who is about to pitch. That is the best thanks I can get.'),
  c('step-intro', 'fixed', 2, 'First question. Take your time, there is no wrong answer here.'),
  c('step-next', 'fixed', 2, 'Good. Next one.'),
  c('step-last', 'fixed', 2, 'Last question, and then I will give you my read.'),
  c('goodbye', 'fixed', 2, 'Good luck out there. Go make them say yes.'),
  c('welcome-back', 'fixed', 2, 'Welcome back. Pick up where you left off, or start fresh, your call.'),
  c('try-again-later', 'fixed', 2, 'Something on my end hiccuped. Read my notes on the side, and we will keep going.'),
  // Reactions
  c('nod', 'reaction', 1, 'Mm-hm.'),
  c('okay-i-like-that', 'reaction', 1, 'Okay, I like that.'),
  c('walk-me-through', 'reaction', 1, 'Hold on, walk me through that.'),
  c('laugh', 'reaction', 1, 'Ha, fair enough.'),
  c('investors-push', 'reaction', 1, 'That is the part investors will push on.'),
  c('say-more', 'reaction', 1, 'Say more about that.'),
  c('thats-clear', 'reaction', 1, 'That is clear. Good.'),
  c('wait-what', 'reaction', 1, 'Wait, back up a second.'),
  c('interesting', 'reaction', 2, 'Interesting. I did not expect that.'),
  c('got-it', 'reaction', 2, 'Got it.'),
  c('honestly', 'reaction', 2, 'Honestly? That is stronger than you think.'),
  c('hmm', 'reaction', 2, 'Hmm. Let me think about that.'),
  // Feedback keyed to the six Story Strength categories (src/server/avatar/recordedClips.mjs)
  c('theme_clarity-strong', 'feedback', 2, 'Your story is clear. I understood it the first time, and that is rare.', 'Clarity'),
  c('theme_clarity-weak', 'feedback', 2, 'I had to work to follow that. Say what you do in one sentence first.', 'Clarity'),
  c('story-buried', 'feedback', 2, 'The good part of your story is buried. Lead with it.', 'Clarity'),
  c('story-lands', 'feedback', 2, 'That story lands. I could repeat it to someone else.', 'Memorability'),
  c('theme_urgency-strong', 'feedback', 2, 'I believe the problem is real, and I believe it hurts now.', 'Problem Urgency'),
  c('theme_urgency-weak', 'feedback', 2, 'Why now? Right now I do not feel the urgency.', 'Problem Urgency'),
  c('theme_proof-strong', 'feedback', 2, 'Strong traction. That is the line that gets a second meeting.', 'Proof / Traction'),
  c('theme_proof-weak', 'feedback', 2, 'I need one real proof point. Early is fine, but show me something.', 'Proof / Traction'),
  c('numbers-missing', 'feedback', 2, 'Where are the numbers? Even one number beats five adjectives.', 'Proof / Traction'),
  c('unclear-market', 'feedback', 2, 'Who exactly is the customer? The market is still fuzzy to me.', 'Clarity'),
  c('theme_edge-strong', 'feedback', 2, 'Why you is obvious. That founder edge is real.', 'Founder Edge'),
  c('theme_edge-weak', 'feedback', 2, 'Tell me why you are the one to build this.', 'Founder Edge'),
  c('team-question', 'feedback', 2, 'Investors will ask about the team. Have that answer ready.', 'Founder Edge'),
  c('theme_ask-strong', 'feedback', 2, 'Your ask is specific. Specific asks get answers.', 'Ask / Next Relationship'),
  c('theme_ask-weak', 'feedback', 2, 'What do you want from them? Make the ask one clear sentence.', 'Ask / Next Relationship'),
  c('ask-too-big', 'feedback', 2, 'That ask is too big for a first conversation. Shrink it.', 'Ask / Next Relationship'),
  c('ask-too-small', 'feedback', 2, 'That ask is too small. Think bigger about what they can do for you.', 'Ask / Next Relationship'),
  c('theme_memorable-strong', 'feedback', 2, 'People will remember that. Keep that line exactly as it is.', 'Memorability'),
  c('theme_memorable-weak', 'feedback', 2, 'Right now it is forgettable. Give me one line I can repeat.', 'Memorability'),
  c('band_high', 'feedback', 2, 'This is in good shape. A few edits and you are ready.', 'Overall'),
  c('band_mid', 'feedback', 2, 'You have the bones. It needs sharpening in a couple of places.', 'Overall'),
  c('band_low', 'feedback', 2, 'Not there yet, and that is okay. Here is where I would start.', 'Overall'),
  // Transitions
  c('run-it-again', 'transition', 2, 'Let us run it again.'),
  c('go-ahead', 'transition', 2, 'Go ahead, I am listening.'),
  c('what-id-change', 'transition', 2, 'Okay, here is what I would change.'),
  c('one-more-thing', 'transition', 2, 'One more thing before you go.'),
  c('lets-tighten', 'transition', 2, 'Let us tighten it up.'),
  c('your-turn', 'transition', 2, 'Okay, your turn.')
]);

function c(id, group, batch, line, category = '') {
  const words = line.trim().split(/\s+/).length;
  const seconds = Math.max(1.5, Math.ceil((words / WORDS_PER_SECOND) * 2 + 0.6) / 2); // half-second steps, plus a breath
  return { id, group, batch, line, seconds, category, key: `clips/${id}.mp4` };
}

export function price(clips, mode = 'quality') {
  const seconds = clips.reduce((sum, clip) => sum + clip.seconds, 0);
  return { clips: clips.length, seconds, dollars: Math.round(seconds * RATE_PER_SECOND[mode] * 100) / 100 };
}

// The listening loop is a separate asset (loops/listen.mp4, already made, $0) and is not priced here.
export function summary() {
  const batch1 = CLIPS.filter((clip) => clip.batch === 1);
  return {
    all: { quality: price(CLIPS, 'quality'), turbo: price(CLIPS, 'turbo') },
    batch1: { quality: price(batch1, 'quality'), turbo: price(batch1, 'turbo') }
  };
}

function table() {
  const rows = ['| id | group | line | seconds | batch |', '| - | - | - | - | - |'];
  for (const clip of CLIPS) rows.push(`| \`${clip.id}\` | ${clip.group} | ${clip.line} | ${clip.seconds} | ${clip.batch} |`);
  return rows.join('\n');
}

export function markdown() {
  const s = summary();
  const money = (p) => `${p.clips} clips, ${p.seconds} s, $${p.dollars.toFixed(2)}`;
  return `# Scooter clip library

Generated by \`node scripts/clip-library.mjs --markdown\`. Each clip is rendered once with Scooter's existing Fish clone audio and a
one-time talking-video render, cached in R2 at \`clips/<id>.mp4\` and reused forever. No clip is made per visitor. A model reading the
founder's pitch only picks ids from this list; founder-specific details are text beside the video.

| Scope | Heygen Avatar 6 (quality) | Heygen Avatar 6 turbo |
| - | - | - |
| Batch 1 (fixed moments and the most-used reactions) | ${money(s.batch1.quality)} | ${money(s.batch1.turbo)} |
| Whole library | ${money(s.all.quality)} | ${money(s.all.turbo)} |

Cap for a one-time batch is $${CAP_DOLLARS}. Rates: HeyGen's own quote, 12.4 s = 1.20 credits (quality) or 0.60 (turbo), 1 credit = $1,
read from POST /v3/pricing/estimate on 23 Dec 2026. Seconds are estimated from the line (about ${WORDS_PER_SECOND} words a second plus a breath) and the bill follows the real audio length.
The Fish audio is $0 on \`s3-pro-free\`. The listening loop (\`loops/listen.mp4\`) already exists and costs $0.

${table()}
`;
}

if (process.argv[1] && process.argv[1].endsWith('clip-library.mjs')) {
  if (process.argv.includes('--markdown')) {
    writeFileSync(new URL('../docs/SCOOTER_CLIP_LIBRARY.md', import.meta.url), markdown());
    console.log('wrote docs/SCOOTER_CLIP_LIBRARY.md');
  } else if (process.argv.includes('--batch')) {
    console.log(JSON.stringify(CLIPS.filter((clip) => clip.batch === 1).map(({ id, line, seconds }) => ({ id, line, seconds })), null, 1));
  } else {
    console.log(JSON.stringify(summary(), null, 1));
  }
}
