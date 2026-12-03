import { formatINR } from '@/lib/format';
import type { QuoteView } from '@/lib/types';

export function PremiumBreakdown({ quote }: { quote: QuoteView }) {
  const rows: Array<[string, string]> = [['Base premium', quote.premium.base]];
  if (quote.premium.ageLoading !== '0.00') rows.push(['Age loading (over 45, +50%)', quote.premium.ageLoading]);
  if (quote.premium.conditionLoading !== '0.00') {
    rows.push(['Pre-existing condition loading', quote.premium.conditionLoading]);
  }

  return (
    <section aria-labelledby="premium-heading" className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <h2 id="premium-heading" className="text-sm font-medium uppercase tracking-wide text-slate-500">
        Your locked premium
      </h2>
      <dl className="mt-4 space-y-2 text-sm">
        {rows.map(([label, amount]) => (
          <div key={label} className="flex justify-between">
            <dt className="text-slate-600">{label}</dt>
            <dd>{formatINR(amount)}</dd>
          </div>
        ))}
        <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-semibold">
          <dt>Total premium</dt>
          <dd>{formatINR(quote.premium.total)}</dd>
        </div>
      </dl>
    </section>
  );
}
