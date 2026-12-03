import { notFound } from 'next/navigation';
import { PolicyConfirmation } from '@/components/PolicyConfirmation';
import { QuoteJourney } from '@/components/QuoteJourney';
import { api, ApiError } from '@/lib/api';
import type { QuoteView } from '@/lib/types';

// Always render on request: the remaining lock time must be fresh.
export const dynamic = 'force-dynamic';

export default async function QuotePage({ params }: { params: Promise<{ quoteId: string }> }) {
  const { quoteId } = await params;

  let quote: QuoteView;
  try {
    quote = await api.getQuote(quoteId);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) notFound();
    throw error;
  }

  if (quote.status === 'POLICY_ISSUED' && quote.policy) {
    return <PolicyConfirmation policy={quote.policy} />;
  }

  return <QuoteJourney quote={quote} />;
}
