// A short metronome tick, scheduled on the audio clock. The context is only created from a tap.
let ctx: AudioContext | null = null;

/** Call from a tap or click handler: browsers only allow audio after a gesture. */
export function unlockTick(): void {
  try {
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      ctx = new Ctor();
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch { /* no audio available: the strip still works silently */ }
}

/** Audio-clock seconds that line up with a performance.now() value (in ms), or null before unlock. */
export function audioTimeFor(perfMs: number): number | null {
  if (!ctx) return null;
  return ctx.currentTime + (perfMs - performance.now()) / 1000;
}

/** Play a tick at an audio-clock time. Beat one is higher and louder. */
export function tickAt(time: number, accent: boolean): void {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t = Math.max(time, ctx.currentTime);
  osc.frequency.value = accent ? 1500 : 1000;
  gain.gain.setValueAtTime(accent ? 0.5 : 0.25, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.06);
}
