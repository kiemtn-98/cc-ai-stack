'use client';

import { useEffect } from 'react';
import { ErrorFallback } from '@/components/error-fallback';
import { reportRenderError } from '@/report-error';

// "retry" also fetches the data of the server again.
export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    // A digest marks an error of the server, which reports it itself.
    if (!error.digest) reportRenderError(error);
  }, [error]);
  return <ErrorFallback onRetry={retry} />;
}
