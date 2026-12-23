# Privacy and Consent Model — West Peek Pitch Lab

**Status:** Phase 1 contract

## 1. Principle

West Peek Pitch Lab must give value before asking for relationship or data sharing.

Founder practice may be anonymous. Sharing with West Peek is optional and must be explicit.

**AI providers (2026-12-09, owner ruling: training is acceptable once founders are told; named from the code 23 Dec 2026):** the one list is `src/runtime/aiProcessors.mjs`, rendered on /privacy, the footer, the notice above Generate, /practice, /story-card and /how-it-works. Today: Google Gemini and OpenAI write the card; a short summary goes to Fish Audio and ElevenLabs (voice) and D-ID, HeyGen and MakeUGC (video) for the spoken recap. Some may keep it and train on it under their own terms. `tests/domain/ai-processors-contracts.mjs` fails when a provider host or key used in `functions/` or `src/server` is not named, or the copy names one the code never calls. Revisit the list when PR #32 (talking-cheap) merges. Pitch Lab never calls answers "private": it says West Peek receives them only on share, shows the provider notice above the Generate button, and names the providers with their terms on /privacy. Guard: `tests/domain/ai-provider-notice-contracts.mjs`.

## 2. Consent States

| State | Meaning | Network OS handoff allowed? |
|---|---|---:|
| Anonymous practice | Founder uses tool without sharing identity | No |
| Email card only | Founder provides email to receive card | No, unless separately consented |
| Join the founder network (unticked box on /practice, 23 Dec 2026) | Founder ticks "Add me to the West Peek founder network"; the server stores the yes, a timestamp and the wording version | Name, email and company only; nothing is sent at all while the box is unticked, or if the consent record cannot be stored |
| Share with West Peek | Founder explicitly consents to share Pitch Story Card (with their name, email and company) | Yes; the founder is added to the network sheet only if the box above was also ticked |
| Follow-up consent | Founder agrees West Peek may contact them | Yes, with contact flag |

## 3. Required Copy

Before sharing with West Peek, show plain-language consent:

> By sharing this Pitch Story Card with West Peek, you agree that West Peek may review the information you provided for future relationship, founder support, or deal-flow purposes. Sharing does not guarantee review, funding, a meeting, or follow-up.

## 4. AI Disclosure

Show near the avatar and before the pitch flow:

> AI Scooter is an AI storytelling coach inspired by Scooter Taylor. This is not the real-time human Scooter and does not represent an investment decision or guarantee of review, funding, or a meeting.

## 5. Sensitive Data Guidance

Show before free-form pitch entry:

> Share only what you are comfortable sharing. You do not need to include confidential technical details, trade secrets, customer lists, or private financial information to practice your pitch.

## 6. Data Minimization

V1 should collect only:

- pitch answers;
- founder name only if sharing/emailing;
- email only if sharing/emailing;
- company/stage/sector only if helpful to Pitch Story Card or Network OS review.

Do not collect:

- passwords;
- payment info;
- government IDs;
- bank info;
- cap tables;
- confidential customer lists;
- uploaded decks in V1.

## 7. Runtime Rules

- No Network OS payload without explicit share consent.
- No automatic contact creation.
- No hidden marketing opt-in.
- Email card consent is separate from West Peek review consent.
- Follow-up consent is separate from share consent.
- Failure to submit must not show fake success.

## 8. Internal Review Boundary

Pitch Lab submissions enter Network OS as pending human review. A human reviewer decides whether to convert, attach, dismiss, or request more info.

## 9. Audit Fields

Every shared record should preserve:

- submitted timestamp;
- consent flags;
- source = pitch_lab;
- capture_type = pitch_practice;
- review_status = pending_human_review;
- human_review_required = true;
- execution_allowed = false.
