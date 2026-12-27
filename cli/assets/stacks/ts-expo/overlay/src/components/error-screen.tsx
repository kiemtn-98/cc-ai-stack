import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { useT } from '../i18n';
import { reportRenderError } from '../report-error';
import { Alert } from './ui/alert';
import { Button } from './ui/button';
import { ALL_EDGES, Screen } from './ui/screen';

/** Never shows the error itself: its message may hold internals. */
export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const t = useT();

  useEffect(() => reportRenderError(error), [error]);

  return (
    <Screen center edges={ALL_EDGES}>
      <Alert title message={t('error.title')} />
      <Button title={t('error.retry')} onPress={() => void retry()} />
    </Screen>
  );
}
