import type { Policy, Quote } from '@prisma/client';

/** A quote's premium is locked for exactly 15 minutes from creation. */
export const QUOTE_VALIDITY_MS = 15 * 60 * 1000;

export type QuoteWithPolicy = Quote & { policy: Policy | null };

/**
 * Public API representation of a quote.
 *
 * `serverTime` and `remainingMs` are included so the browser can run its countdown from the *server's*
 * notion of time instead of trusting the user's (possibly wrong) clock.
 */
export function toQuoteView(quote: QuoteWithPolicy, now: Date) {
  const remainingMs = Math.max(0, quote.expiresAt.getTime() - now.getTime());

  return {
    id: quote.id,
    age: quote.age,
    hasPreExistingConditions: quote.hasPreExistingConditions,
    currency: 'INR' as const,
    premium: {
      base: quote.basePremium.toFixed(2),
      ageLoading: quote.ageLoading.toFixed(2),
      conditionLoading: quote.conditionLoading.toFixed(2),
      total: quote.totalPremium.toFixed(2),
    },
    status: quote.status,
    createdAt: quote.createdAt.toISOString(),
    expiresAt: quote.expiresAt.toISOString(),
    serverTime: now.toISOString(),
    remainingMs,
    isExpired: remainingMs === 0,
    policy: quote.policy
      ? {
          id: quote.policy.id,
          policyNumber: quote.policy.policyNumber,
          premiumPaid: quote.policy.premiumPaid.toFixed(2),
          paymentReference: quote.policy.paymentReference,
          issuedAt: quote.policy.issuedAt.toISOString(),
        }
      : null,
  };
}

export type QuoteView = ReturnType<typeof toQuoteView>;
