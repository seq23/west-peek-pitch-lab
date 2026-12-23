// One template for the "clear this browser" card. appShell renders it at its final size on first paint
// (no items known yet); deleteMyInfo.mjs re-renders it with the real count. Same shape, so nothing moves.
export function deleteMyInfoCardHtml(count = 0) {
  const summary = count
    ? `${count} Pitch Lab data item${count === 1 ? '' : 's'} stored in this browser.`
    : 'No Pitch Lab data is stored in this browser.';
  return `<section class="session-card" aria-labelledby="delete-local-title">
    <h2 id="delete-local-title">Clear this browser’s Pitch Lab data</h2>
    <p data-delete-local-summary>${summary}</p>
    <p>This removes founder profile, pitch answers, optional context, rehearsal metadata, Story Card, consent state, and confirmed receipt state stored locally. It does not silently claim to delete a remote West Peek record.</p>
    <div class="actions"><button type="button" class="button primary" data-clear-pitch-lab-data ${count ? '' : 'disabled'}>Clear local Pitch Lab data</button></div>
    <div data-delete-local-result aria-live="polite"></div>
  </section>`;
}
