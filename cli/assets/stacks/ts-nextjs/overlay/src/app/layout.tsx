import type { Metadata } from 'next';
import { AppShell } from '@/components/app-shell';
import { locale } from '@/i18n';
import './globals.css';

export const metadata: Metadata = { title: '__PROJECT_NAME__' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={locale}>
      <body>
        <AppShell title="__PROJECT_NAME__">{children}</AppShell>
      </body>
    </html>
  );
}
