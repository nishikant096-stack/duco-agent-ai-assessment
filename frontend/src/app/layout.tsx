import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'CareShield Max - Buy health insurance online',
  description: 'Get an instant quote, declare your health and receive your policy in minutes.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded focus:bg-white focus:px-3 focus:py-2"
        >
          Skip to content
        </a>
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 py-4">
            <span aria-hidden className="inline-block h-6 w-6 rounded-md bg-indigo-600" />
            <span className="text-lg font-semibold">CareShield Max</span>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-2xl px-4 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
