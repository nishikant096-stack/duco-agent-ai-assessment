import { QuoteForm } from '@/components/QuoteForm';

export default function HomePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Get your CareShield Max quote</h1>
        <p className="mt-2 text-slate-600">
          Tell us two things and we will lock your premium for 15 minutes while you complete the purchase.
        </p>
      </div>
      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <QuoteForm />
      </div>
    </div>
  );
}
