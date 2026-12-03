'use client';

import { useEffect, useState } from 'react';

/**
 * Countdown driven by the SERVER's remaining time, not by the user's clock.
 *
 * The server sends `remainingMs` (= expires_at - server_now). We then measure elapsed time locally with
 * `performance.now()` (monotonic, unaffected by the user changing their system clock or timezone), so a
 * wrong device clock can neither extend nor shorten the quote lock. The only error left is network latency.
 * The API enforces expiry independently, so this timer is UX - never the security boundary.
 */
export function useCountdown(initialRemainingMs: number) {
  const [remainingMs, setRemainingMs] = useState(initialRemainingMs);

  useEffect(() => {
    const startedAt = performance.now();
    let intervalId: number | undefined;

    const tick = () => {
      const next = Math.max(0, initialRemainingMs - (performance.now() - startedAt));
      setRemainingMs(next);
      if (next === 0 && intervalId !== undefined) window.clearInterval(intervalId);
    };

    tick();
    intervalId = window.setInterval(tick, 250);
    return () => window.clearInterval(intervalId);
  }, [initialRemainingMs]);

  return { remainingMs, expired: remainingMs <= 0 };
}
