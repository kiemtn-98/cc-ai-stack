import { useT } from '@/i18n';
import Link from '@/i18n/link';

export default function NotFound() {
  const t = useT();
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <p className="text-lg font-semibold">{t('notFound.title')}</p>
      <Link href="/" className="underline underline-offset-4">
        {t('notFound.home')}
      </Link>
    </div>
  );
}
