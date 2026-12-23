# Site Disclosures and Disclaimers

This document is the disclosure register for West Peek Pitch Lab. The live site should implement these user-facing disclosures, and Playwright tests should prove that the important disclosures are visible.

## Disclosure matrix

| Location | Exact user-facing copy | Purpose | Trigger | Action / acknowledgement |
|---|---|---|---|---|
| Footer | AI Scooter is an AI pitch-practice coach for founder story clarity. West Peek Pitch Lab does not provide investment, legal, tax, securities, or financial advice. Sharing a Founder Story Packet with West Peek is optional and does not guarantee funding, investment review, meetings, introductions, acceptance, or follow-up. Your answers stay private unless you choose to share them with West Peek. | Always-on trust/legal boundary | Every route | Link-level notice |
| First AI Scooter message | I’m AI Scooter, your pitch-practice coach. I can help sharpen your story and create a Founder Story Packet. I’m not a live human reviewer, and sharing your packet does not guarantee funding, meetings, intros, investment review, or follow-up. | Early AI/persona disclosure | First page/session | Visible notice |
| Profile gate | See `DISCLOSURE_COPY.profileGate` in `src/runtime/disclaimerModel.mjs` (the source of truth): West Peek receives name, email and company only if the founder ticks the (unticked-by-default) founder-network box, and answers only if the founder shares; the AI step sends answers to an outside AI service. | Profile and AI-provider boundary | Profile capture | Continue |
| Deck upload | Uploading a deck is optional. AI Scooter may use it as background context, but this is not a deck review, deck rewrite, or investor-readiness assessment. Do not upload confidential material you are not comfortable sharing under our terms. | Deck boundary | Optional deck lane | Optional file selection |
| Practice Out Loud camera | Camera practice is optional and local-first. Your recording stays in your browser and is not shared with West Peek unless a separate video-sharing consent path is provided and you choose to use it. | Camera/privacy boundary | Optional camera lane | Browser permission |
| AI step (above Generate) | See `DISCLOSURE_COPY.aiProviderNotice`: answers go to Google Gemini (OpenAI backup) and a summary to a video service; these may keep and use them to train; do not include anything confidential. Added 2026-12-09 (owner: "for pitch lab i dont care if the data trains - just let the users know"). Guarded by `tests/domain/ai-provider-notice-contracts.mjs`. | Informed use before sending | Story Card page, before pressing Generate | Notice + /privacy link |
| Story Card | This is AI-generated pitch coaching based on the information you provided. Review it carefully before using or sharing it. | AI output boundary | Generated output | Visible notice |
| Share consent | I consent to share my Founder Story Card, together with my name, email and company, with West Peek for network review and relationship routing. I understand this does not guarantee funding, investment review, meetings, introductions, acceptance, or follow-up. | Explicit share consent | Submit packet | Required checkbox |
| Thank-you | Your Founder Story Packet was shared with West Peek for network review. There is no guaranteed follow-up. You can update your story and come back anytime. | Post-submit boundary | Confirmed submission only | Status message |

## Footer links

The footer must include `/terms`, `/privacy`, `/ai-disclosure`, `/founder-network-notice`, `/data-consent`, `/contact`, and `/delete-my-info`.

## Policy page requirements

Terms must explain pitch practice, no professional advice, no guaranteed outcomes, user responsibility, acceptable use, AI limitations, and West Peek rights to decline or ignore submissions.

Privacy must explain profile data, founder answers, optional deck context, consent logs, local-only recording, what may be shared with West Peek, deletion/update path, AI/provider processing, cookies/local storage.

AI Disclosure must state AI Scooter is AI, not real Scooter, not human review, outputs may be incomplete/inaccurate, and no professional advice is provided.

Founder Network Notice must state optional network sharing, relationship-routing framing, no guaranteed follow-up, not an investment application, not an offer to invest, and not solicitation to buy or sell securities.

Data & Consent must separate profile capture from share consent, deck file consent, future video consent, and the update/resubmit process.
