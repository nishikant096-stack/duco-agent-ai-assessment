import type { ReactNode } from 'react';

const STYLES = {
  error: 'border-red-200 bg-red-50 text-red-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  info: 'border-indigo-200 bg-indigo-50 text-indigo-900',
} as const;

export function Alert({
  tone = 'error',
  children,
}: {
  tone?: keyof typeof STYLES;
  children: ReactNode;
}) {
  return (
    <div role="alert" className={`rounded-md border px-4 py-3 text-sm ${STYLES[tone]}`}>
      {children}
    </div>
  );
}
