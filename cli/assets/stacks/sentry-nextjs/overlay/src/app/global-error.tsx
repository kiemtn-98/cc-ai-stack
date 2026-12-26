'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

// Errors thrown while rendering are caught by React, so they have to be reported from here.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    // A digest marks an error of the server, which reports it itself.
    if (!error.digest) Sentry.captureException(error);
  }, [error]);
  return (
    <html lang="en">
      <body>
        <h1>Something went wrong</h1>
        <button type="button" onClick={retry}>
          Try again
        </button>
      </body>
    </html>
  );
}
