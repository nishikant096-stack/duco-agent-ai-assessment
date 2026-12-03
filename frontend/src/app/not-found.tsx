import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold">We could not find that quote</h1>
      <p className="text-slate-600">The link may be wrong. You can start a fresh quote at any time.</p>
      <Link href="/" className="inline-block font-medium text-indigo-700 underline">
        Get a new quote
      </Link>
    </div>
  );
}
