'use client';

// Replaces the root layout when the layout itself fails.
import { ErrorFallback } from '@/components/error-fallback';
import './globals.css';

export default function GlobalError({ retry }: { error: Error; retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <ErrorFallback onRetry={retry} />
      </body>
    </html>
  );
}
