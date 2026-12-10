import { useCallback, useEffect, useRef, useState } from 'react';
import { detectPitch } from '../lib/tuner/pitch';
import { VOICE_MAX_HZ, VOICE_MIN_HZ } from '../lib/voice';
import { useWakeLock } from './useWakeLock';

export interface MicFrame {
  /** performance.now() in ms. */
  t: number;
  /** Pitch heard, or null when nothing clear. */
  freq: number | null;
  /** Loudness, 0 to 1 (rms). */
  level: number;
}

const FRAME_MS = 33;

/**
 * Microphone pitch frames tuned for singing (80-1100 Hz). The microphone only opens when `start` is
 * called from a tap, keeps the screen awake while it listens, and closes when the screen is left or hidden.
 * `minLevel` drops frames quieter than that (for example to ignore a chord playing from the phone).
 */
export function useMic(onFrame: (f: MicFrame) => void, minLevel = 0) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const frameRef = useRef(onFrame);
  frameRef.current = onFrame;
  const levelRef = useRef(minLevel);
  levelRef.current = minLevel;
  const stopRef = useRef<() => void>(() => undefined);
  const startingRef = useRef(false);
  useWakeLock(listening);

  const stop = useCallback(() => stopRef.current(), []);

  const start = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    stopRef.current();
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      let raf = 0;
      let last = 0;
      let alive = true;
      const tick = (now: number) => {
        if (!alive) return;
        if (now - last >= FRAME_MS) {
          last = now;
          analyser.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
          const level = Math.sqrt(sum / buf.length);
          const freq = level >= levelRef.current ? detectPitch(buf, ctx.sampleRate, VOICE_MIN_HZ, VOICE_MAX_HZ) : null;
          frameRef.current({ t: now, freq, level });
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      stopRef.current = () => {
        alive = false;
        cancelAnimationFrame(raf);
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close().catch(() => undefined);
        stopRef.current = () => undefined;
        setListening(false);
      };
      setListening(true);
    } catch {
      setError('Microphone is not available. Allow microphone access for this site and try again.');
    } finally {
      startingRef.current = false;
    }
  }, []);

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') stopRef.current(); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      stopRef.current();
    };
  }, []);

  return { listening, error, start, stop };
}
