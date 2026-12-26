// The call window: a video-call frame that is on screen for the whole session.
//
// Two modes only: real video of Scooter, or text. Between clips he sits on a LISTEN loop (nodding,
// blinking). A clip is one of his recorded videos (welcome, goodbye, a reaction, a verdict line); a
// sequence plays one clip after the next with the LISTEN loop showing in the gap. A clip that is missing
// or fails is skipped. There is no voice over a still photo anywhere: when nothing plays, the written text
// the page already shows is the whole reply. The still photo is the bottom layer, so there is never a
// black frame, and the frame's 16:9 box is reserved in CSS, so nothing shifts.
import { rmsFromTimeDomain, nextRingLevel } from './audioLevel.mjs';

export const LOOP_BASE = '/api/avatar/loop';
export const CLIP_GAP_MS = 700;
export const MOMENT_FOR_ROUTE = Object.freeze({ '/': 'welcome', '/share': 'goodbye' });

function reducedMotion() {
  try { return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { return false; }
}

let current = null;
export function getCallWindow() { return current; }

export function mountCallWindow(doc = document) {
  const root = doc.querySelector('[data-call-window]');
  if (!root || root.dataset.callMounted) return current;
  root.dataset.callMounted = 'true';
  const listen = root.querySelector('[data-call-listen]');
  const moment = root.querySelector('[data-call-moment-video]');
  const hello = root.querySelector('[data-call-hear]');
  let loopsOk = true; let level = 0; let raf = 0; let session = 0;
  let ctx = null; const sources = new WeakMap();
  let muted = false; let gain = null; let playing = null;
  // Mute silences the clip's sound; the picture keeps playing.
  const setMuted = (value) => { muted = Boolean(value); if (playing) playing.muted = muted; if (gain) gain.gain.value = muted ? 0 : 1; };

  const setState = (state, name = '') => { root.dataset.callState = state; root.dataset.callMoment = name; };
  setState('listening');

  // A loop that cannot load leaves the photo showing; clips still play over it.
  const lastSource = listen?.querySelector('source:last-of-type');
  const loopFailed = () => { loopsOk = false; root.dataset.callLoops = 'none'; };
  lastSource?.addEventListener('error', loopFailed, { once: true });
  listen?.addEventListener('error', loopFailed, { once: true });
  listen?.addEventListener('playing', () => { root.dataset.callLoops = 'ready'; root.dataset.callListen = 'playing'; });
  // The failure may have fired before these listeners were attached (a phone loads the page slower than the video fails): ask the element too.
  const noSource = () => { if (listen && listen.networkState === 3 && root.dataset.callListen !== 'playing') loopFailed(); };
  noSource(); listen?.addEventListener('loadstart', () => setTimeout(noSource, 0)); setTimeout(noSource, 1500); setTimeout(noSource, 4000);
  listen?.play?.().catch(() => {});
  // A browser may pause a loop while its stage is hidden (a phone shows the tile only once the page script has run): start it again when the frame gets a size.
  if (listen && typeof ResizeObserver === 'function') new ResizeObserver(() => { if (listen.paused && !listen.ended && root.dataset.callLoops !== 'none' && root.getBoundingClientRect().width > 0) listen.play?.().catch(() => {}); }).observe(root);

  function meter(media) {
    // Speaking ring: how loud the clip is right now (Web Audio AnalyserNode). No Web Audio: a steady glow.
    cancelAnimationFrame(raf); raf = 0;
    const done = () => { level = 0; root.style.setProperty('--call-ring', '0'); };
    if (reducedMotion()) { root.style.setProperty('--call-ring', '1'); return done; }
    let analyser = null;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      ctx = ctx || (Ctor ? new Ctor() : null);
      if (ctx) {
        ctx.resume?.().catch?.(() => {});
        let node = sources.get(media);
        if (!node) { node = ctx.createMediaElementSource(media); sources.set(media, node); }
        analyser = ctx.createAnalyser(); analyser.fftSize = 1024; node.connect(analyser); gain = ctx.createGain(); gain.gain.value = muted ? 0 : 1; analyser.connect(gain); gain.connect(ctx.destination);
      }
    } catch { analyser = null; }
    if (!analyser) { root.style.setProperty('--call-ring', '1'); return done; }
    const data = new Uint8Array(analyser.fftSize);
    const frame = () => { analyser.getByteTimeDomainData(data); level = nextRingLevel(rmsFromTimeDomain(data), level); root.style.setProperty('--call-ring', level.toFixed(2)); raf = requestAnimationFrame(frame); };
    raf = requestAnimationFrame(frame);
    return () => { try { analyser.disconnect(); } catch {} done(); };
  }

  const fadeIn = () => root.classList.add('is-on-air');
  const fadeOut = () => root.classList.remove('is-on-air');
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // kind: welcome | verdict | goodbye. Give clipUrls (his recorded clips, in order) or one clipUrl.
  // Resolves 'playing' (the first clip that could play started) | 'needs_press' | 'failed' (no clip played).
  // The caller keeps its written text whatever this returns; the rest of the sequence plays on afterwards.
  // onResult hears the same answer, and again after a press on Hear Scooter, so the caller's words stay true.
  function play({ kind, clipUrl, clipUrls, ctx: given, onClip, onResult }) {
    if (given) ctx = given;
    const urls = (Array.isArray(clipUrls) && clipUrls.length ? clipUrls : [clipUrl]).filter((u) => typeof u === 'string' && u);
    const mine = ++session;
    const live = () => mine === session;
    let stopMeter = () => {}; let started = false; let settle = () => {};
    const first = new Promise((resolve) => { settle = resolve; });
    const finish = () => { if (!live()) return; stopMeter(); stopMeter = () => {}; fadeOut(); setState('listening'); moment.pause?.(); if (hello) hello.hidden = true; };

    // One clip: resolves 'ended' or 'skipped'. Rejects only when the browser needs a press to play.
    const playClip = (url) => new Promise((resolve, reject) => {
      let over = false;
      const done = (result) => { if (over) return; over = true; moment.onended = null; moment.onerror = null; resolve(result); };
      moment.loop = false; moment.muted = muted; moment.removeAttribute('src'); moment.replaceChildren(); moment.src = url; playing = moment;
      moment.onended = () => done('ended');
      moment.onerror = () => done('skipped');
      stopMeter(); stopMeter = meter(moment);
      moment.play().then(() => {
        if (!live()) { done('skipped'); return; }
        setState('speaking', kind); root.dataset.callSource = 'recorded';
        try { onClip?.(url); } catch { /* a caption must never stop the clip */ }
        if (!started) { started = true; root.dispatchEvent(new CustomEvent('call-moment', { bubbles: true, detail: { kind } })); settle('playing'); }
        fadeIn(); if (hello) hello.hidden = true;
      }, (error) => {
        if (over) return;
        if (error && error.name === 'NotAllowedError') { over = true; reject(error); } else done('skipped');
      });
    });

    (async () => {
      for (let i = 0; i < urls.length && live(); i += 1) {
        let result;
        try { result = await playClip(urls[i]); } catch {
          stopMeter(); stopMeter = () => {}; fadeOut(); moment.pause?.();
          if (hello && live()) { hello.hidden = false; hello.onclick = () => { hello.hidden = true; play({ kind, clipUrls: urls.slice(i), onClip, onResult }); }; }
          settle('needs_press'); return;
        }
        if (result === 'ended' && i < urls.length - 1 && live()) { fadeOut(); setState('listening'); await wait(CLIP_GAP_MS); }
      }
      if (!started) settle('failed');
      finish();
    })();
    first.then((result) => onResult?.(result)).catch(() => { /* a note must never stop the clip */ });
    return first;
  }

  // Close: stop whatever is playing and go back to the quiet LISTEN loop.
  const stop = () => { session += 1; cancelAnimationFrame(raf); raf = 0; level = 0; root.style.setProperty('--call-ring', '0'); try { playing?.pause?.(); moment.pause(); } catch { /* nothing playing */ } fadeOut(); setState('listening'); if (hello) hello.hidden = true; };

  current = { root, play, stop, setMuted, hasLoops: () => loopsOk, hear: hello };
  return current;
}
