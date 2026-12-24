// The Scooter clip library: every line he can say on camera. Each is rendered ONCE (his existing Fish
// clone audio, then one talking-video render by scripts/render-clips.mjs), cached in R2 at clips/<id>.mp4
// and reused forever. No clip is ever made per visitor. A model reading the founder's pitch only PICKS ids
// from this list and puts them in order; the founder's own specifics are text beside the video.
// Her rulings 23 Dec 2026: "voice over the photo is out a real video call experience or text thats it" and
// "we can prerecord a lot of stuff so it feels likel more video call than chat".

export const WORDS_PER_SECOND = 2.6; // a measured pace of the Fish clone line (12.4 s for the 32-word sample)
export const CLIP_KEY_PREFIX = 'clips/';
export const CLIP_EXTENSION = 'mp4';
export const MAX_PLAN = 4; // one reply never plays more than four clips

function c(id, group, batch, line, category = '') {
  const words = line.trim().split(/\s+/).length;
  const seconds = Math.max(1.5, Math.ceil((words / WORDS_PER_SECOND) * 2 + 0.6) / 2); // half-second steps, plus a breath
  return { id, group, batch, line, seconds, category, key: `${CLIP_KEY_PREFIX}${id}.${CLIP_EXTENSION}` };
}

// group: fixed | reaction | feedback | transition. batch: 1 = first batch, 2 = later. category = Story Strength category.
export const CLIPS = Object.freeze([
  // Fixed moments
  c('welcome', 'fixed', 1, 'Hey, what\'s up? I\'m Scooter. Give me your pitch like you would to an investor, and I\'ll tell you what lands and what doesn\'t.'),
  c('midpoint-checkin', 'fixed', 1, 'Okay, okay, look, we\'re halfway there. This next question, a lot of founders trip up on, so give it your best shot.'),
  c('final-summary', 'fixed', 1, 'All right, listen, I don\'t want to cut you short, but I\'ve heard a lot so far and I want to go ahead and give you feedback. Here\'s what I would keep, and here\'s what I would actually change.'),
  c('share-cta', 'fixed', 1, 'All right, look, if this helped you, please share this with a founder that\'s about to pitch.'),
  c('step-intro', 'fixed', 2, 'First question. Take your time, there is no wrong answer here.'),
  c('step-next', 'fixed', 2, 'Good. Next one.'),
  c('step-last', 'fixed', 2, 'Last question, and then I will give you my read.'),
  c('goodbye', 'fixed', 2, 'Good luck out there. Go make them say yes.'),
  c('welcome-back', 'fixed', 2, 'Welcome back. Pick up where you left off, or start fresh, your call.'),
  c('try-again-later', 'fixed', 2, 'Something on my end hiccuped. Read my notes on the side, and we will keep going.'),
  // Reactions
  c('nod', 'reaction', 1, 'Mm-hm. Okay, okay.'),
  c('okay-i-like-that', 'reaction', 1, 'All right, I do like that. Nice job.'),
  c('walk-me-through', 'reaction', 1, 'Okay, let\'s pause right here. I want you to walk me through that.'),
  c('laugh', 'reaction', 1, 'Fair enough. At the end of the day, you do have to be comfortable with this.'),
  c('investors-push', 'reaction', 1, 'This is the part that a really good investor will push on.'),
  c('say-more', 'reaction', 1, 'Okay, say more about that.'),
  c('thats-clear', 'reaction', 1, 'Okay, that\'s clear. That\'s good, that\'s good.'),
  c('wait-what', 'reaction', 1, 'Hold on just a quick second, let\'s go back a couple seconds. Wait, back up a second.'),
  c('interesting', 'reaction', 2, 'Interesting. I did not expect that.'),
  c('got-it', 'reaction', 2, 'Got it.'),
  c('honestly', 'reaction', 2, 'Honestly? That is stronger than you think.'),
  c('hmm', 'reaction', 2, 'Hmm. Let me think about that.'),
  // Feedback keyed to the six Story Strength categories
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

export const CLIP_IDS = Object.freeze(CLIPS.map((clip) => clip.id));
export function isClipId(id) { return CLIP_IDS.includes(String(id)); }
export function clipKey(id) { return `${CLIP_KEY_PREFIX}${id}.${CLIP_EXTENSION}`; }

// What the model is shown when it picks: every id with the line he says and when it fits.
export function pickerCatalog() {
  return CLIPS.filter((clip) => clip.group !== 'fixed').map((clip) => `${clip.id} (${clip.group}${clip.category ? `, ${clip.category}` : ''}): "${clip.line}"`).join('\n');
}

// Whatever the model sent becomes at most MAX_PLAN real library ids, in its order, no repeats. Anything
// else (a made-up id, a non-string, a fixed-moment id) is dropped, never played and never an error.
export function sanitizeClipPlan(plan) {
  const out = [];
  for (const raw of Array.isArray(plan) ? plan : []) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    const clip = CLIPS.find((item) => item.id === id);
    if (clip && clip.group !== 'fixed' && !out.includes(id)) out.push(id);
    if (out.length >= MAX_PLAN) break;
  }
  return out;
}
