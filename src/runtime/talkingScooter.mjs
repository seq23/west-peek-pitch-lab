// Scooter talking over his own photo, at no per-view cost.
//
// The voice is audio the server already made in his cloned voice (or a clip he recorded). The face is
// his still photo, drawn on a canvas; the lower jaw drops a few pixels in time with how loud the audio
// is right now (Web Audio AnalyserNode). Nothing here invents speech or mouth shapes: no amplitude, no motion.
//
// iOS Safari only lets audio start from a press. So unlockAudio() runs synchronously inside the press
// (Generate), plays a silent clip on the one <audio> element and wakes the AudioContext; later the
// real voice is just a new src on that same element. If the browser still refuses, a visible
// "Play Scooter's voice" button is shown, and that press plays it.

export const STILL_URL = '/assets/avatar/scooter-avatar-source.png';
// Fractions of the photo's height/width, measured on scooter-avatar-source.png (400x400): lips and teeth
// sit at about y 165-195, the chin at about y 237, the mouth centre at x 200, y 180.
export const FACE = Object.freeze({ jawTop: 0.445, chin: 0.592, mouthX: 0.5, mouthY: 0.45, maxDrop: 0.018, mouthRx: 0.055, mouthRy: 0.012 });
const SILENT_WAV = 'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

// RMS of an AnalyserNode time-domain frame (bytes centred on 128), 0..1.
export function rmsFromTimeDomain(bytes) {
  if (!bytes || !bytes.length) return 0;
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 1) { const v = (bytes[i] - 128) / 128; sum += v * v; }
  return Math.sqrt(sum / bytes.length);
}

// Loudness to mouth opening: quiet room noise stays shut, speech opens it; fast attack, slow release.
export function nextMouthOpening(rms, previous = 0) {
  const raw = Math.min(1, Math.max(0, (rms - 0.02) / 0.22));
  return Math.max(raw, previous * 0.78);
}

// How far the lower jaw drops, in pixels, for a photo `height` tall and an opening 0..1.
export function jawDropPixels(opening, height) {
  return Math.round(Math.min(1, Math.max(0, opening)) * FACE.maxDrop * height * 10) / 10;
}

function reducedMotion() {
  try { return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { return false; }
}

// Draws the photo with the jaw dropped by `drop` px: the top stays, the jaw band stretches down, and
// everything under the chin squeezes up the same amount, so the picture never gets gaps or grows.
export function drawTalkingFrame(ctx, image, drop, opening = 0) {
  const w = image.naturalWidth || image.width; const h = image.naturalHeight || image.height;
  const jaw = Math.round(h * FACE.jawTop); const chin = Math.round(h * FACE.chin);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(image, 0, 0, w, jaw, 0, 0, w, jaw);
  ctx.drawImage(image, 0, jaw, w, chin - jaw, 0, jaw, w, chin - jaw + drop);
  ctx.drawImage(image, 0, chin, w, h - chin, 0, chin + drop, w, h - chin - drop);
  if (opening > 0.05) {
    ctx.save();
    ctx.fillStyle = `rgba(40, 12, 10, ${Math.min(0.4, opening * 0.45)})`;
    ctx.beginPath();
    ctx.ellipse(w * FACE.mouthX, h * FACE.mouthY + drop * 0.35, w * FACE.mouthRx, Math.max(0.5, h * FACE.mouthRy * opening), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function base64ToObjectUrl(base64, type = 'audio/mpeg') {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type }));
}

// Call synchronously inside the press handler. Never throws: a browser without Web Audio still gets sound.
export function unlockAudio() {
  const audio = new Audio();
  audio.preload = 'auto';
  audio.setAttribute('playsinline', '');
  let ctx = null;
  try { const Ctor = window.AudioContext || window.webkitAudioContext; if (Ctor) { ctx = new Ctor(); ctx.resume?.().catch?.(() => {}); } } catch { ctx = null; }
  try { audio.src = SILENT_WAV; const p = audio.play(); if (p && p.catch) p.catch(() => {}); } catch {}
  return { audio, ctx, source: null, analyser: null };
}

export function createTalkingStage(root, unlocked, { stillUrl = STILL_URL } = {}) {
  root.innerHTML = '<canvas class="talking-scooter-canvas" role="img" aria-label="AI Scooter" data-talking-canvas></canvas><button type="button" class="button secondary talking-scooter-play" data-talking-play hidden>Play Scooter’s voice</button>';
  const canvas = root.querySelector('canvas'); const playButton = root.querySelector('[data-talking-play]');
  const c2d = canvas.getContext('2d');
  const image = new Image(); let imageReady = false; let raf = 0; let opening = 0; let analyserOk = false;
  image.onload = () => { canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; imageReady = true; drawTalkingFrame(c2d, image, 0, 0); };
  image.src = stillUrl;

  function connectAnalyser() {
    const { ctx, audio } = unlocked;
    if (analyserOk || !ctx || ctx.state !== 'running' || reducedMotion()) return analyserOk;
    try {
      unlocked.source = unlocked.source || ctx.createMediaElementSource(audio);
      unlocked.analyser = ctx.createAnalyser(); unlocked.analyser.fftSize = 1024;
      unlocked.source.connect(unlocked.analyser); unlocked.analyser.connect(ctx.destination);
      analyserOk = true;
    } catch { analyserOk = false; }
    return analyserOk;
  }
  function loop() {
    if (!imageReady) { raf = requestAnimationFrame(loop); return; }
    if (analyserOk && !unlocked.audio.paused) {
      const data = new Uint8Array(unlocked.analyser.fftSize); unlocked.analyser.getByteTimeDomainData(data);
      opening = nextMouthOpening(rmsFromTimeDomain(data), opening);
      drawTalkingFrame(c2d, image, jawDropPixels(opening, canvas.height), opening);
    } else if (opening > 0.01) {
      opening *= 0.7; drawTalkingFrame(c2d, image, jawDropPixels(opening, canvas.height), opening);
    }
    if (!unlocked.audio.ended) raf = requestAnimationFrame(loop); else { drawTalkingFrame(c2d, image, 0, 0); raf = 0; }
  }

  // Resolves 'playing' or 'needs_press'. Rejects never: the caller shows its plain-line fallback on 'failed'.
  async function speak(src, { onEnded } = {}) {
    const { audio, ctx } = unlocked;
    try { if (ctx && ctx.state === 'suspended') await ctx.resume(); } catch {}
    connectAnalyser();
    audio.onended = () => { playButton.hidden = true; onEnded?.(); };
    audio.onerror = () => { playButton.hidden = true; };
    audio.src = src;
    try { await audio.play(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); return 'playing'; }
    catch (error) {
      if (error && error.name === 'NotAllowedError') {
        playButton.hidden = false;
        playButton.onclick = async () => {
          try { if (ctx && ctx.state === 'suspended') await ctx.resume(); connectAnalyser(); await audio.play(); playButton.hidden = true; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); } catch { /* stays visible */ }
        };
        return 'needs_press';
      }
      return 'failed';
    }
  }
  return { speak, destroy() { cancelAnimationFrame(raf); try { unlocked.audio.pause(); } catch {} } };
}
