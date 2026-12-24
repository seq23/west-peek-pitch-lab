> **Superseded 23 Dec 2026 by her rulings:** sections 1 to 11 below are the Phase 1 plan. Wherever they describe voice rendered per visitor, voice over a photo or a live avatar provider, the section "Talking Scooter: video call or text" at the end wins: pre-recorded clips rendered once and reused, or text, nothing else.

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

## Talking Scooter: video call or text (her rulings, 23 Dec 2026)

Her words: "voice over the photo is out a real video call experience or text thats it"; "we can prerecord a lot of stuff so it feels likel more video call than chat"; "if its not good we just need to make the clips with heygen or D - ID paid one time and reuse".

**Two modes only.**
1. **Video call**: pre-recorded clips of Scooter (his cloned Fish voice, his face) played in a call window, with a silent listening loop between clips so it feels like a person waiting, not a slideshow.
2. **Text**: the written feedback and the founder-specific lines. Founder-specific replies are never voiced: they are captions or notes beside the video, and they are shown only for a clip that actually played.

There is no voice over a still photo, no canvas mouth, no audio element anywhere in the runtime (`tests/domain/talking-scooter-contracts.mjs` section 11 fails on `new Audio(`, `<audio`, `audioUrl`, `voice-loop`, `voice-still`).

**Render once, reuse.** Clips are rendered one time in a batch (never per visitor, never on a page view), stored in the R2 bucket `pitch-lab-clips` as `clips/<id>.mp4`, and served by `/api/avatar/clip/<id>`. A visitor's `POST /api/voice/render` is refused (403 `visitor_renders_off`); `POST /api/avatar/render` only looks up clips that exist and answers 503 `avatar_unavailable` when there are none, so the page falls back to text.

**How a verdict plays.** The model that reads the pitch returns `clipPlan`: 2 to 4 ids from the library in `src/server/avatar/clipLibrary.mjs`, in the order they should play. `sanitizeClipPlan` drops made-up, fixed-slot and duplicate ids. The server keeps the ids whose clip is in R2 (a missing clip or a failed R2 read is skipped, the text stays). The call window plays `final-summary`, then the picked clips, with the listening loop between them (`CLIP_GAP_MS = 700`). Three fixed moments are unchanged: welcome (lobby), verdict, goodbye (share step).

**The loops** (`/api/avatar/loop/listen.{mp4,webm}`, `poster.jpg`, R2 `loops/`) are made once, free, from his approved still by `.github/workflows/avatar-loops.yml` (LivePortrait on GitHub Actions CPU, pinned commit `9b294b3d0536135442ea73cb01e6cb3ca7029dd3`). If a loop is missing the window shows his photo and the clips still play.

### Where the clips come from (one-time batch, cap $25)

| Route | What it is | Cost | Status |
|---|---|---|---|
| HeyGen v3 `heygen-avatar-6` (photo + Fish audio) | Hosted talking avatar, rendered once per clip | Library of 50 clips, 215.5 s: $20.85 quality, $10.43 turbo. First batch (12 clips, 53.5 s): $5.18 / $2.59 (`POST /v3/pricing/estimate`, 1 credit = $1) | `scripts/render-clips.mjs` written, **not run**: the wallet is $0.00 and no card is entered by an agent. |
| D-ID | Same idea | Not priced | No key in the vault. |
| MuseTalk V1.5 on GitHub Actions CPU (internal sample) | Lip-sync over his driving video, $0 | $0 | Sample only (`.github/workflows/musetalk-sample.yml`); see the licence table and `docs/SCOOTER_CLIP_LIBRARY.md`. Not in the manifest or any page. |
| Option C: live per-founder video (InfiniteTalk on Modal about $0.15 to $0.45 a clip; LatentSync 1.6 about $0.06 a clip with the InsightFace buffalo_l non-commercial trap; Sync lipsync-2 about $0.50 a clip) | Would make a video for each founder | Priced only | **Not built.** Her call. |

#### Licence notes (internal use; written down on purpose)

| Part | Licence | What it means here |
|---|---|---|
| LivePortrait code (KwaiVGI) | MIT | Fine for any use. |
| LivePortrait weights (`KlingTeam/LivePortrait`) | card says `license: mit` | Fine; the card is silent on the face-detector files below. |
| InsightFace `buffalo_l` (used by LivePortrait to find the face) | Non-commercial research use only | Pitch Lab is West Peek's own free internal practice tool (her ruling: internal use). **If it is ever sold or put behind a payment, replace the detector or get a licence first.** |
| MuseTalk V1.5 code and weights (TMElyralab, card revision b32b9e5e) | card says `license: mit`; "no limitation for both academic and commercial usage" | The weights were trained on HDTF and a private set: "communicate with the HDTF owner about commercialization issues". Internal sample only until her legal yes. |
| MuseTalk's other models: sd-vae-ft-mse (mit), whisper-tiny (apache-2.0), DWPose `yzd-v` (apache-2.0) | as listed | Must comply with their own licences; all permit this use. |
| Face-parse `79999_iter.pth` (CelebAMask-HQ) | Non-commercial | **Never fetched.** The sample replaces face-parse with an ellipse mask. |
| S3FD face detector (WIDER FACE) | Research terms | **Never used** (patched out). |
| Fish Audio `s3-pro-free` | Free tier, fair-use terms; commercial rights not confirmed | Used for the one-time clip audio only. His voice is his own and already consented (her ruling: "he already consented this is for us its internal"). No consent step is built. |
| HeyGen / D-ID output | Paid-plan terms | Used once, output reused; no per-visitor use. |
