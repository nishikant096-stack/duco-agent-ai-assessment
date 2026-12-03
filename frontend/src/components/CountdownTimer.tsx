import Link from 'next/link';
import { formatCountdown } from '@/lib/format';

interface Props {
  remainingMs: number;
  expired: boolean;
}

/**
 * Presentational timer (state lives in `useCountdown`).
 * Accessibility: the visual clock is `aria-live="off"` because announcing every second would be unusable
 * with a screen reader; a separate polite region only changes once per minute and on expiry.
 */
export function CountdownTimer({ remainingMs, expired }: Props) {
  const minutesLeft = Math.ceil(remainingMs / 60_000);
  const urgent = !expired && remainingMs < 2 * 60_000;

  if (expired) {
    return (
      <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-900">
        <p className="font-medium">Your quote has expired.</p>
        <p className="mt-1 text-sm">
          Premiums are only locked for 15 minutes. Please recalculate to get a fresh price.
        </p>
        <Link
          href="/"
          className="mt-3 inline-block rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
        >
          Recalculate premium
        </Link>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-between rounded-lg border px-4 py-3 ${
        urgent ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-indigo-200 bg-indigo-50 text-indigo-900'
      }`}
    >
      <span className="text-sm font-medium">Price locked for</span>
      <span role="timer" aria-live="off" className="font-mono text-xl font-semibold tabular-nums">
        {formatCountdown(remainingMs)}
      </span>
      <span className="sr-only" aria-live="polite">
        Your quote is locked for about {minutesLeft} more {minutesLeft === 1 ? 'minute' : 'minutes'}.
      </span>
    </div>
  );
}
