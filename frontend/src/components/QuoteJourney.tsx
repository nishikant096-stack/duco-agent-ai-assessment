'use client';

import { useCountdown } from '@/hooks/useCountdown';
import type { QuoteView } from '@/lib/types';
import { CountdownTimer } from './CountdownTimer';
import { MedicalDeclarationForm } from './MedicalDeclarationForm';
import { PaymentForm } from './PaymentForm';
import { PremiumBreakdown } from './PremiumBreakdown';

const STEPS = ['Quote', 'Medical declaration', 'Payment'] as const;

/** Client boundary that owns the countdown and gates the interactive steps on it (Task 3.2). */
export function QuoteJourney({ quote }: { quote: QuoteView }) {
  const { remainingMs, expired } = useCountdown(quote.remainingMs);
  const currentStep = quote.status === 'QUOTE_GENERATED' ? 1 : 2;

  return (
    <div className="space-y-6">
      <ol aria-label="Progress" className="flex gap-2 text-xs font-medium">
        {STEPS.map((label, index) => {
          const state = index < currentStep ? 'done' : index === currentStep ? 'current' : 'todo';
          return (
            <li
              key={label}
              aria-current={state === 'current' ? 'step' : undefined}
              className={`flex-1 rounded-full px-3 py-1 text-center ${
                state === 'todo' ? 'bg-slate-100 text-slate-500' : 'bg-indigo-100 text-indigo-800'
              }`}
            >
              {index + 1}. {label}
            </li>
          );
        })}
      </ol>

      <CountdownTimer remainingMs={remainingMs} expired={expired} />
      <PremiumBreakdown quote={quote} />

      <section aria-labelledby="step-heading" className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h2 id="step-heading" className="mb-4 text-lg font-semibold">
          {quote.status === 'QUOTE_GENERATED' ? 'Medical declaration' : 'Pay and get your policy'}
        </h2>

        {quote.status === 'QUOTE_GENERATED' ? (
          <MedicalDeclarationForm quoteId={quote.id} disabled={expired} />
        ) : (
          <PaymentForm quoteId={quote.id} totalPremium={quote.premium.total} disabled={expired} />
        )}
      </section>
    </div>
  );
}
