import { useEffect } from 'react';

/**
 * Keep the screen on while `active`. Phones drop the lock whenever the app is hidden, so it is
 * requested again each time the app comes back into view.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const request = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (stopped) l.release();
        else lock = l;
      } catch {
        /* low battery mode or not allowed: the screen may lock as usual */
      }
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', request);
      lock?.release();
    };
  }, [active]);
}
