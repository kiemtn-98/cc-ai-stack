'use client';

// Replaces the root layout when the layout itself fails.
import { ErrorFallback } from '@/components/error-fallback';
import { Standalone } from '@/i18n/standalone';
import './globals.css';

export default function GlobalError({ retry }: { error: Error; retry: () => void }) {
  return (
    <Standalone>
      {(locale) => (
        <html lang={locale}>
          <body>
            <ErrorFallback onRetry={retry} />
          </body>
        </html>
      )}
    </Standalone>
  );
}
