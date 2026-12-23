export function renderShareWorkspace() {
  return `
    <div class="share-workspace">
      <div class="share-intro"><p class="eyebrow">Final decision</p><h2>Review exactly what West Peek will receive.</h2><p>You can keep practicing without sharing, copy the card, or share only after explicit consent.</p></div>
      <div data-share-boundary><p class="phase-note">A completed Founder Story Card is required before sharing.</p></div>
    </div>`;
}

export function renderThankYouWorkspace() {
  return `<div class="share-workspace"><div data-thank-you-status><p class="phase-note">Checking whether your card reached West Peek…</p></div></div>`;
}
