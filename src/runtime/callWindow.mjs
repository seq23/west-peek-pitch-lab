// The call window: a video-call frame that is on screen for the whole session.
//
// Between video moments Scooter sits on a LISTEN loop (nodding, blinking). Video plays at only three
// moments (welcome, verdict, goodbye): his own recorded clip when there is one, else the TALK loop with
// his cloned voice. Everything else is chat and text. The still photo is the bottom layer, so there is
// never a black frame, and the frame's 16:9 box is reserved in CSS, so nothing shifts.
// If the loops cannot load at all, the photo stays and the verdict falls back to the canvas jaw warp.
import { rmsFromTimeDomain, nextMouthOpening } from './talkingScooter.mjs';

export const LOOP_BASE = '/api/avatar/loop';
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
  // Mute silences the voice and the clip's sound; the picture keeps playing.
  const setMuted = (value) => { muted = Boolean(value); if (playing) playing.muted = muted; if (gain) gain.gain.value = muted ? 0 : 1; };

  const setState = (state, name = '') => { root.dataset.callState = state; root.dataset.callMoment = name; };
  setState('listening');

  // A loop that cannot load leaves the photo showing; the verdict then uses the canvas fallback.
  const lastSource = listen?.querySelector('source:last-of-type');
  const loopFailed = () => { loopsOk = false; root.dataset.callLoops = 'none'; };
  lastSource?.addEventListener('error', loopFailed, { once: true });
  listen?.addEventListener('error', loopFailed, { once: true });
  listen?.addEventListener('playing', () => { root.dataset.callLoops = 'ready'; root.dataset.callListen = 'playing'; });
  listen?.play?.().catch(() => {});

  function meter(media) {
    // Speaking ring: how loud the audio is right now (Web Audio AnalyserNode). No Web Audio: a steady glow.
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
    const frame = () => { analyser.getByteTimeDomainData(data); level = nextMouthOpening(rmsFromTimeDomain(data), level); root.style.setProperty('--call-ring', level.toFixed(2)); raf = requestAnimationFrame(frame); };
    raf = requestAnimationFrame(frame);
    return () => { try { analyser.disconnect(); } catch {} done(); };
  }

  function setLoop(video, name) {
    video.replaceChildren();
    for (const [ext, type] of [['mp4', 'video/mp4'], ['webm', 'video/webm']]) {
      const s = document.createElement('source'); s.src = `${LOOP_BASE}/${name}.${ext}`; s.type = type; video.append(s);
    }
    video.load();
  }

  const fadeIn = () => root.classList.add('is-on-air');
  const fadeOut = () => root.classList.remove('is-on-air');

  // kind: welcome | verdict | goodbye. Give clipUrl (his recorded clip) or audio (an <audio> element or URL).
  // Returns 'playing' | 'needs_press' | 'failed'. The caller keeps its written text whatever this returns.
  async function play({ kind, clipUrl, audio, ctx: given }) {
    if (given) ctx = given;
    const mine = ++session; let stopMeter = () => {};
    const finish = () => { if (mine !== session) return; stopMeter(); fadeOut(); setState('listening'); moment.pause(); if (hello) hello.hidden = true; };
    const start = async () => {
      try {
        let media; let videoOk = true;
        if (clipUrl) {
          moment.loop = false; moment.muted = muted; moment.removeAttribute('src'); moment.replaceChildren(); moment.src = clipUrl; media = moment;
        } else {
          moment.loop = true; moment.muted = true; moment.removeAttribute('src'); setLoop(moment, 'talk');
          media = audio && typeof audio === 'object' ? audio : Object.assign(new Audio(), { src: audio });
        }
        media.muted = muted; playing = media;
        if (clipUrl) moment.onended = finish; else media.onended = finish;
        media.onerror = finish; if (clipUrl) moment.onerror = finish;
        stopMeter = meter(media);
        if (clipUrl) await moment.play();
        else {
          // Generated moment: the voice is what matters. A missing TALK loop (or none at all) must never
          // silence it: the audio plays on its own over the photo and the written text stays.
          const loopLive = loopsOk && !moment.error;
          const [video, sound] = await Promise.allSettled([loopLive ? moment.play() : Promise.reject(new Error('no_loop')), media.play()]);
          if (sound.status === 'rejected') throw sound.reason;
          videoOk = video.status === 'fulfilled';
          if (!videoOk) moment.pause?.();
        }
        if (mine !== session) return 'failed';
        setState('speaking', kind); root.dataset.callSource = clipUrl ? 'recorded' : (videoOk ? 'generated' : 'audio');
        if (videoOk) { root.dispatchEvent(new CustomEvent('call-moment', { bubbles: true, detail: { kind } })); fadeIn(); }
        if (hello) hello.hidden = true;
        return 'playing';
      } catch (error) {
        stopMeter(); fadeOut(); moment.pause?.();
        if (error && error.name === 'NotAllowedError') {
          if (hello) { hello.hidden = false; hello.onclick = () => { hello.hidden = true; start(); }; }
          return 'needs_press';
        }
        finish(); return 'failed';
      }
    };
    return start();
  }

  // Close: stop whatever is playing and go back to the quiet LISTEN loop.
  const stop = () => { session += 1; cancelAnimationFrame(raf); raf = 0; level = 0; root.style.setProperty('--call-ring', '0'); try { playing?.pause?.(); moment.pause(); } catch { /* nothing playing */ } fadeOut(); setState('listening'); if (hello) hello.hidden = true; };

  current = { root, play, stop, setMuted, hasLoops: () => loopsOk, hear: hello };
  return current;
}
