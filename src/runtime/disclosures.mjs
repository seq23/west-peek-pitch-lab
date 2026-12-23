import { LOCKED_PITCH_LAB_COPY } from './lockedCopy.mjs';
import { DISCLOSURE_COPY } from './disclaimerModel.mjs';

export const DISCLOSURES = {
  aiScooter: LOCKED_PITCH_LAB_COPY.aiDisclosure,
  privacy: 'Pitch Lab is designed to let founders practice before sharing. The founder\u2019s profile stays in the browser unless the founder ticks the founder-network box, and West Peek receives founder answers only through a Founder Story Card the founder chooses to share. To write the card, answers are sent to outside AI services (named on the Privacy page) that may keep and use them to train their models under their own terms. Local camera practice stays in the browser by default.',
  noGuarantee: 'Sharing a Founder Story Card with West Peek will not guarantee investment, investment review, review, funding, introductions, acceptance, meetings, a response, or follow-up.',
  consent: 'Joining the founder network and sharing a Founder Story Card are separate choices, each with its own explicit consent. Neither happens unless the founder ticks or confirms it, and sharing only creates a pending network review state after confirmation.',
  footer: DISCLOSURE_COPY.footerShort,
  profileGate: DISCLOSURE_COPY.profileGate,
  deckUpload: DISCLOSURE_COPY.deckUpload,
  cameraPractice: DISCLOSURE_COPY.cameraPractice,
  storyCard: DISCLOSURE_COPY.storyCard,
  aiProviderNoticeTitle: DISCLOSURE_COPY.aiProviderNoticeTitle,
  aiProviderNotice: DISCLOSURE_COPY.aiProviderNotice,
  shareConsent: DISCLOSURE_COPY.shareConsent,
  firstAiScooterMessage: DISCLOSURE_COPY.firstAiScooterMessage,
  thankYou: DISCLOSURE_COPY.thankYou
};
