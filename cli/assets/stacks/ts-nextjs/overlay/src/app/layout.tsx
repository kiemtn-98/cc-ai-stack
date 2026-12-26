import type { Metadata } from 'next';
import { AppShell } from '@/components/app-shell';
import './globals.css';

export const metadata: Metadata = { title: '__PROJECT_NAME__' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppShell title="__PROJECT_NAME__">{children}</AppShell>
      </body>
    </html>
  );
}
