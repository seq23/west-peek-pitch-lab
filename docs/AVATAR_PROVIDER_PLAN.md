> **Current source-of-truth note:** For MVP v1 founder experience, `docs/MVP_V1_AI_SCOOTER_EXPERIENCE_CONTRACT.md` and `docs/MVP_V1_SCOOTER_SPEAKING_AND_COST_DISCIPLINE.md` control. Older language about optional media means degraded fallback only; it does not make talking Scooter optional at the required MVP moments.

# Avatar + Voice Provider Plan — AI Scooter

**Status:** Phase 1 contract — updated after provider decision  
**Locked direction:** Managed provider path. No open-source avatar rendering in the app path.

## 1. Purpose

AI Scooter is the warm visual and emotional interface for West Peek Pitch Lab. The avatar supports trust, warmth, and brand feel, but the product outcome remains the Pitch Story Card.

The app must never become “generic AI with Scooter's face.” It must combine:

1. Scooter's approved likeness/photo;
2. Scooter's approved voice via ElevenLabs;
3. Scooter Wisdom Layer content;
4. broader LLM founder/VC storytelling intelligence;
5. clear AI disclosure and consent boundaries.

## 2. Provider Decision

The open-source avatar-rendering path is rejected for the product implementation path because the operational burden is too high and output quality/reliability is not consistent enough for this brand surface.

Approved provider posture:

- **Avatar video provider:** ElevenLabs first.
- **Fallback managed provider:** MakeUGC if it proves cheaper/better for the exact workflow.
- **Voice provider:** ElevenLabs for Scooter's approved/authorized voice.
- **LLM provider for V1 cost path:** Gemini first.
- **Main coaching surface:** talking-Scooter-at-key-moments, with text carrying detailed coaching.

## 3. V1 Experience Model

V1 should not generate a new avatar video for every AI response.

Recommended V1 experience:

1. Founder sees AI Scooter visually throughout the flow.
2. A reusable Scooter welcome clip plays at the beginning.
3. Main coaching happens through text responses.
4. Selected key moments may use Scooter voice audio.
5. Avatar video generation is reserved for high-value moments only, such as:
   - welcome intro;
   - transition into Pitch Story Card;
   - final summary;
   - share-with-West-Peek CTA.

This keeps the product premium while controlling cost, latency, and implementation complexity.

## 4. Voice Architecture

ElevenLabs is the voice authority.

Preferred flow for generated video moments:

1. LLM creates short approved script.
2. ElevenLabs generates Scooter voice audio.
3. HeyGen uses the uploaded/attached audio to render the avatar video.
4. The app displays the video only if render succeeds.
5. If video render fails, the app falls back to text/audio/static avatar.

Voice/audio may be used more frequently than video because audio is cheaper and faster than avatar video.

## 5. Video Architecture

HeyGen is the default managed avatar provider.

MakeUGC remains a fallback only if it provides a better price/API/quality path for:

- Scooter photo avatar;
- script or uploaded audio input;
- manageable render time;
- pay-as-you-go or low-commitment pricing;
- acceptable API behavior.

## 6. Cost Guardrails

The app must include cost controls before dynamic provider usage is enabled.

Required env-controlled guardrails:

- `COST_GUARD_ENABLED=true`
- `VOICE_DAILY_MAX_RENDERS=50`
- `AVATAR_DAILY_MAX_RENDERS=3` (paid video only; the free routes below have no ceiling)
- `AVATAR_PAID_VIDEO_ENABLED=false` by default: D-ID and HeyGen are not even listed unless this is `true` AND `AVATAR_DYNAMIC_GENERATION_ENABLED=true`, and they speak only a supplied Scooter-voice `audioUrl`
- `AVATAR_MONTHLY_MAX_RENDERS=50`
- `AVATAR_DYNAMIC_GENERATION_ENABLED=false` by default
- `AVATAR_RENDER_FINAL_SUMMARY_ONLY=true` if dynamic video is enabled
- `AVATAR_MAX_SCRIPT_CHARS=900`
- `AVATAR_MAX_VIDEO_SECONDS=45`

No implementation should silently render unlimited paid video.

## 7. Required Disclosures

Near avatar:

> AI Scooter is an AI storytelling coach inspired by Scooter Taylor. This is not the real-time human Scooter and does not represent an investment decision or guarantee of review, funding, or a meeting.

## 8. Provider Contract

Future provider abstractions should support:

- provider name;
- provider configured/missing status;
- static image URL;
- reusable intro video URL;
- approved clip manifest;
- required MVP speaking moments: cached welcome, dynamic final summary, cached/light share close;
- optional expansion moments such as midpoint check-in or section encouragement;
- render cost guard checks;
- safe failure response;
- no secret exposure to client.

## 9. Failure Behavior

If ElevenLabs fails:

- app must still show text response;
- app must not fake audio success;
- user should still complete pitch practice.

If HeyGen/avatar provider fails:

- app must still load;
- static Scooter image/fallback remains;
- founder can still complete pitch practice;
- no fake provider success;
- health route reports configured/missing without printing secrets.

## 10. Approval Requirements

Before public deployment:

- Scooter approves main image use;
- Scooter approves voice clone/use;
- Scooter approves AI-avatar positioning;
- Scooter approves initial intro script;
- West Peek approves disclosure language;
- no generated clip implies live human Scooter participation;
- no generated clip implies real Scooter personally reviewed a pitch.

## 11. V1 Non-Goals

V1 must not require:

- real-time avatar response for every AI message;
- open-source Colab/notebook rendering;
- founder auth;
- vector database;
- deck upload;
- paid email provider;
- unlimited paid video generation.

## Cheap talking route (23 Dec 2026)

Order of the reply a founder sees: (1) a clip Scooter recorded, from the `PL_CLIPS` R2 bucket by tag (`/api/avatar/clip/<tag>`); (2) his cloned Fish voice, cached in R2 by sha256(voiceId|text) so a repeat costs nothing, with ElevenLabs only if Fish fails, played over his still photo with a canvas jaw driven by the live audio amplitude (`src/runtime/talkingScooter.mjs`); (3) the written feedback plus one plain line that his voice is unavailable. Never a stock or default voice. Cost as built: Fish about $0.0045 a reply, ElevenLabs fallback about $0.012, R2 hit or recorded clip $0, paid video off.

### The call window: video only at three moments (her ruling, 23 Dec 2026)

"Realistic video that plays at certain intervals in the journey ... the rest is chatting and delivery via text ... it needs to feel like a real video call even if it's only video for certain parts."

- **Frame on all session**: a rounded 16:9 call window (name, live dot, timer, speaking ring) is on every page that has the stage. Between moments he sits on a silent LISTEN loop.
- **Video plays at three moments only**: welcome (the lobby), verdict (after the story card is written), goodbye (the share step). Each moment resolves, in order, to his own recorded clip for that slot (`/api/call/moment/<welcome|goodbye>`, from the 12 slots asked of Scooter), else the generated TALK loop with the cached Fish line, else he keeps listening. Everything else is chat text. There is no per-reply video.
- **The loops** (`/api/avatar/loop/listen.{mp4,webm}`, `talk.{mp4,webm}`, `poster.jpg`, R2 `pitch-lab-clips/loops/`) are made once, free, from his approved still by `.github/workflows/avatar-loops.yml` (LivePortrait on GitHub Actions CPU, pinned commit `9b294b3d0536135442ea73cb01e6cb3ca7029dd3`). Each file is kept under 1,500,000 bytes. The TALK loop is a generic head-and-face loop, not lip-synced to the Fish audio; the speaking ring, not the mouth, shows that he is talking. The old canvas jaw warp stays only as the fallback when no loop loaded.
- **Costs**: loops $0 (CI minutes on a public repo); moments resolve to R2 hits or recorded clips ($0); a new verdict line is one Fish render.

#### Licence notes (internal use; written down on purpose)

| Part | Licence | What it means here |
|---|---|---|
| LivePortrait code (KwaiVGI) | MIT | Fine for any use. |
| LivePortrait weights (`KlingTeam/LivePortrait` on Hugging Face) | card says `license: mit` and states no other terms | Fine; the card is silent on the face-detector files below. |
| InsightFace face-detection models (`buffalo_l`, used by LivePortrait to find the face) | Non-commercial research use only, per the InsightFace project | Pitch Lab is West Peek's own, free, internal practice tool. Her ruling: internal use, so a non-commercial licence is acceptable. **If Pitch Lab is ever sold or put behind a paid plan, remake the loops with a commercial-clean detector (or drop the generated loops and use only his recorded clips) first.** The loops are made once and the models are never shipped to visitors. |
| Fish Audio `s3-pro-free` (free model) | Free tier with fair-use / prototyping terms; commercial rights not confirmed | Used only for the one proof render on preview. The live default stays `s2-pro` (paid, needs credit on the Fish account). Her call before switching production to the free model. |
| His voice and still | His own, already consented (her ruling 23 Dec 2026: "he already consented this is for us its internal") | No consent step is built. |

### Talking face: the options compared (23 Dec 2026, her ask: "the most economical way to get a talking avatar of Scooter in his voice ... we already cloned his voice")

Voice is settled: the existing Fish clone of Scooter. No second clone, no other voice engine. Only the face is in question. Sizes and licences below were read from the Hugging Face model cards and GitHub on 23 Dec; nothing was downloaded.

| Option | Lip-synced to his audio? | $ per finished minute | Free to run where | Verdict |
|---|---|---|---|---|
| A. MuseTalk V1.5 (TMElyralab, MIT) over his LISTEN loop, once per fixed line | Yes | $0 after the one render (CI minutes on a public repo) | GitHub Actions CPU, speed not measured; weights `musetalkV15/unet.pth` 3,400,074,924 bytes plus VAE, whisper-tiny, dwpose and face-parse files | Best for the fixed lines. Needs a yes before the first download. |
| B. Fish audio over the generated TALK loop, canvas mouth warp from the live audio level (built, in this PR) | No: the mouth follows loudness, not words | Fish about $0.0045 a reply (`s2-pro`, needs account credit), $0 for a repeat line (R2 cache) | Runs in the visitor's browser | Best for live per-founder replies. |
| C. D-ID or HeyGen | Yes | Not quoted: their pricing pages are script-rendered and were not read this session | Paid | Price benchmark only; stays off (`AVATAR_PAID_VIDEO_ENABLED=false`). |
| LatentSync 1.6 (Apache-2.0 code, OpenRAIL++ weights) | Yes | $0 | Needs a GPU; `latentsync_unet.pt` 5,072,222,488 bytes, repo about 9.6 GB | Out: no free GPU in this stack. |
| SadTalker (weights card says MIT, code licence not stated on GitHub) | Yes, older look | $0 | CPU possible but slow; about 4 GB | Out: older quality, unclear code licence. |
| Wav2Lip | Yes, mouth only | $0 | CPU | Out: GitHub shows no licence on the repo. |
| LivePortrait (in use for the loops) | No: it moves a face from a driving video, not from audio | $0 | GitHub Actions CPU | Already used for the LISTEN and TALK loops. |

**Recommendation (one shape, about $0 a month plus Fish):** render each fixed line once (greeting, goodbye, verdict reaction, step prompts) as Fish audio, lip-sync it with MuseTalk over his LISTEN loop on GitHub Actions, keep the short mp4 in R2 (`$0` to serve from then on). Live per-founder replies stay Fish audio over the TALK loop with the canvas mouth. Monthly Fish cost is replies spoken times $0.0045: 300 replies a month about $1.35, 3,000 about $13.50, minus every cached repeat. The fixed lines are a one-time cost of about $0.07 (15 lines). Not yet true: no MuseTalk clip exists, so today the fixed lines are audio over the generic TALK loop (sample: audio over `talk.mp4`, mouth not synced to words).
