// Browser side of the silent demo: picks the phone or tablet cut once, plays only while on screen,
// never autoplays under reduced motion or Save-Data, and always offers a Pause/Play button
// (WCAG 2.2.2). Without this script the native controls (rendered in the HTML) stay on.
export function shouldAutoplay(win = window) {
  const reduced = typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = Boolean(win.navigator && win.navigator.connection && win.navigator.connection.saveData);
  return !reduced && !saveData;
}

export function chooseCut(win = window) {
  return typeof win.matchMedia === 'function' && win.matchMedia('(min-width: 768px)').matches ? 'tablet' : 'phone';
}

export function setupDemoPlayers(doc = document, win = window) {
  for (const video of doc.querySelectorAll('[data-demo-video]')) {
    const frame = video.closest('.demo-frame');
    const button = frame && frame.querySelector('[data-demo-toggle]');
    if (!button) continue;
    const cut = chooseCut(win);
    const src = video.dataset[`${cut}Src`];
    const poster = video.dataset[`${cut}Poster`];
    if (src && video.getAttribute('src') !== src) video.setAttribute('src', src);
    if (poster) video.setAttribute('poster', poster);
    video.removeAttribute('controls');
    video.muted = true;
    button.hidden = false;
    let wantsPlay = shouldAutoplay(win);
    const label = () => { button.textContent = video.paused ? 'Play demo' : 'Pause demo'; };
    const play = () => { video.preload = 'auto'; const p = video.play(); if (p && p.catch) p.catch(label); };
    video.addEventListener('play', label);
    video.addEventListener('pause', label);
    button.addEventListener('click', () => { wantsPlay = video.paused; if (wantsPlay) play(); else video.pause(); label(); });
    video.addEventListener('click', () => button.click());
    label();
    if ('IntersectionObserver' in win) {
      new win.IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && wantsPlay) play();
          else if (!entry.isIntersecting && !video.paused) video.pause();
        }
      }, { threshold: 0.35 }).observe(video);
    }
  }
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') setupDemoPlayers();
