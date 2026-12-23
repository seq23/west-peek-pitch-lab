import { CARD_PROCESSOR_NAMES, VOICE_PROCESSOR_NAMES, VIDEO_PROCESSOR_NAMES, PROCESSOR_SENTENCE } from './aiProcessors.mjs';

export const DISCLOSURE_COPY = {
  footerShort: 'AI Scooter is an AI pitch-practice coach for founder story clarity. West Peek Pitch Lab does not provide investment, legal, tax, securities, or financial advice. Sharing a Founder Story Card with West Peek is optional and does not guarantee funding, investment review, meetings, introductions, acceptance, or follow-up. West Peek receives your name, email and company only if you tick the founder-network box, and your Founder Story Card only if you choose to share it. ' + PROCESSOR_SENTENCE + ' Leave out anything confidential.',
  firstAiScooterMessage: 'I’m AI Scooter, your pitch-practice coach. I can help sharpen your story and create a Founder Story Card. I’m not a live human reviewer, and sharing your Founder Story Card does not guarantee funding, meetings, intros, investment review, or follow-up.',
  profileGate: 'Enter your email to begin your Pitch Lab session. Your profile stays in this browser: West Peek receives your name, email and company only if you tick the founder-network box, and your pitch answers and Founder Story Card only if you choose to share them. To write the card, your answers are sent to outside AI services (see Privacy).',
  deckUpload: 'Uploading a deck is optional. AI Scooter may use it as background context, but this is not a deck review, deck rewrite, or investor-readiness assessment. Do not upload confidential material you are not comfortable sharing under our terms.',
  cameraPractice: 'Camera practice is optional and stays on your device. Your recording stays in your browser and is not shared with West Peek unless a separate video-sharing consent path is provided and you choose to use it.',
  aiProviderNoticeTitle: 'Before you generate',
  aiProviderNotice: `To write your Story Card, your answers are sent to an outside AI service (${CARD_PROCESSOR_NAMES}). A short summary of the card then goes to ${VOICE_PROCESSOR_NAMES} (voice) and ${VIDEO_PROCESSOR_NAMES} (video) for Scooter\u2019s spoken recap. Some of these companies may keep what you send and use it to train or improve their models under their own terms, so don\u2019t include anything confidential, like cap table details or unannounced deal terms.`,
  storyCard: 'This is AI-generated pitch coaching based on the information you provided. Review it carefully before using or sharing it.',
  shareConsent: 'I consent to share my Founder Story Card, together with my name, email and company, with West Peek for network review and relationship routing. I understand this does not guarantee funding, investment review, meetings, introductions, acceptance, or follow-up.',
  thankYou: 'Your Founder Story Card was shared with West Peek for network review. There is no guaranteed follow-up. You can update your story and come back anytime.'
};

export const DISCLAIMER_ACKNOWLEDGEMENTS = {
  ai_disclosure: true,
  no_investment_advice: true,
  no_guaranteed_follow_up: true,
  network_review_only: true
};
