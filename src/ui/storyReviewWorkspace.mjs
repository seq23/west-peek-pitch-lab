import { DISCLOSURES } from '../runtime/disclosures.mjs';

export function renderStoryReviewWorkspace() {
  return `
    <div class="story-review-layout">
      <section class="ai-review-panel" aria-labelledby="ai-card-title">
        <div class="workspace-heading"><p class="eyebrow">Scooter review</p><h2 id="ai-card-title" data-scooter-step="Next: sharpen the finished story when you want a second read.">Sharpen the finished story.</h2><p>${DISCLOSURES.storyCard}</p><p class="media-order-note">Text appears first. Scooter’s talking summary follows when available, without blocking the written card.</p></div>
        <div class="next-action-card"><strong>Next step</strong><span>Generate the AI-enhanced Founder Story Card after all required practice answers are complete.</span></div>
        <div class="ai-provider-notice" role="note" id="ai-provider-notice" data-ai-provider-notice><strong>${DISCLOSURES.aiProviderNoticeTitle}</strong><p>${DISCLOSURES.aiProviderNotice}</p><a href="/privacy">Which services, and their terms</a></div>
        <div class="actions"><button type="button" class="button primary" aria-describedby="ai-provider-notice" data-generate-ai-card>Generate my Founder Story Card</button></div>
        <div data-turnstile-slot></div>
        <div data-ai-story-card-root></div>
        <div class="actions story-continue" data-continue-to-sharing hidden><a class="button primary" href="/share">Continue to sharing</a></div>
      </section>
      <details class="story-review-main story-card-stage" data-local-card-details>
        <summary class="local-card-summary"><span>Your working story</span><small>The version built from your answers. Tap to read or copy it.</small></summary>
        <div class="workspace-heading"><h2 id="local-card-title" tabindex="-1">Founder Story Card</h2><p>This is the story you built with Scooter. The AI-enhanced version above sharpens it.</p></div>
        <div data-story-card-root><p class="phase-note">Answer the practice questions to create your Founder Story Card.</p></div>
      </details>
      <section class="practice-out-loud-panel" aria-labelledby="practice-out-loud-title">
        <div class="workspace-heading"><p class="eyebrow">Optional rehearsal</p><h2 id="practice-out-loud-title" data-scooter-step="Optional: practice saying it out loud.">Practice Out Loud</h2><p>${DISCLOSURES.cameraPractice}</p></div>
        <div data-practice-out-loud-root></div>
      </section>
    </div>`;
}
