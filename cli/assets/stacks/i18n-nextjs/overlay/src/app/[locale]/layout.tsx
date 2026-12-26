import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { AppShell } from '@/components/app-shell';
import { routing } from '@/i18n/routing';
import '../globals.css';

export const metadata: Metadata = { title: '__PROJECT_NAME__' };

export const generateStaticParams = () => routing.locales.map((locale) => ({ locale }));

export default async function RootLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider>
          <AppShell title="__PROJECT_NAME__">{children}</AppShell>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
