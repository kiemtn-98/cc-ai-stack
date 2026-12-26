'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';
import { useT } from '../i18n';
import { Standalone } from '../i18n/standalone';

function Fallback({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <>
      <h1>{t('error.title')}</h1>
      <button type="button" onClick={onRetry}>
        {t('error.retry')}
      </button>
    </>
  );
}

// Errors thrown while rendering are caught by React, so they have to be reported from here.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    // A digest marks an error of the server, which reports it itself.
    if (!error.digest) Sentry.captureException(error);
  }, [error]);
  return (
    <Standalone>
      {(locale) => (
        <html lang={locale}>
          <body>
            <Fallback onRetry={retry} />
          </body>
        </html>
      )}
    </Standalone>
  );
}
