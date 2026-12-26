import type { ReactNode } from 'react';
import { AuthGate } from '@/auth/gate';
import { Toaster } from '@/components/ui/sonner';
import { LanguageSwitcher } from '@/i18n/switcher';

/** The frame of every screen: add navigation to the header when the app has more than one. */
export function AppShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <h1 className="wrap-anywhere min-w-0 text-lg font-semibold">{title}</h1>
          <LanguageSwitcher />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">
        <AuthGate>{children}</AuthGate>
      </main>
      <Toaster />
    </>
  );
}
