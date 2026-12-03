import Link from 'next/link';
import { formatDateTime, formatINR } from '@/lib/format';
import type { PolicyView } from '@/lib/types';

export function PolicyConfirmation({ policy }: { policy: PolicyView }) {
  return (
    <section
      aria-labelledby="policy-heading"
      className="space-y-4 rounded-lg border border-emerald-200 bg-white p-6 shadow-sm"
    >
      <div role="status">
        <h1 id="policy-heading" className="text-2xl font-semibold text-emerald-800">
          You are covered 🎉
        </h1>
        <p className="mt-1 text-slate-600">Your CareShield Max policy has been issued.</p>
      </div>

      <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-slate-500">Policy number</dt>
          <dd className="font-mono text-base font-semibold">{policy.policyNumber}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Premium paid</dt>
          <dd className="text-base font-semibold">{formatINR(policy.premiumPaid)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Issued on</dt>
          <dd>{formatDateTime(policy.issuedAt)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Payment reference</dt>
          <dd className="font-mono">{policy.paymentReference}</dd>
        </div>
      </dl>

      <Link href="/" className="inline-block text-sm font-medium text-indigo-700 underline">
        Start a new quote
      </Link>
    </section>
  );
}
