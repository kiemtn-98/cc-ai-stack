import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n';

/** Never shows the error itself: its message may hold internals. */
export function ErrorFallback({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center">
      <TriangleAlert aria-hidden="true" className="text-destructive size-8" />
      <p className="text-lg font-semibold">{t('error.title')}</p>
      <Button onClick={onRetry}>{t('error.retry')}</Button>
    </div>
  );
}
