// How loud Scooter's recorded clip is right now, for the speaking ring around the call window.
// Never moves a mouth: the mouth in a clip is the real video.

// RMS of an AnalyserNode time-domain frame (bytes centred on 128), 0..1.
export function rmsFromTimeDomain(bytes) {
  if (!bytes || !bytes.length) return 0;
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 1) { const v = (bytes[i] - 128) / 128; sum += v * v; }
  return Math.sqrt(sum / bytes.length);
}

// Loudness to ring level: quiet room noise stays at 0, speech lights it; fast attack, slow release.
export function nextRingLevel(rms, previous = 0) {
  const raw = Math.min(1, Math.max(0, (rms - 0.02) / 0.22));
  return Math.max(raw, previous * 0.78);
}
