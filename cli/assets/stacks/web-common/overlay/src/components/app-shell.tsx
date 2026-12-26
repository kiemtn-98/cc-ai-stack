import type { ReactNode } from 'react';
import { Toaster } from '@/components/ui/sonner';

/** The frame of every screen: add navigation to the header when the app has more than one. */
export function AppShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto max-w-3xl px-4 py-3">
          <h1 className="wrap-anywhere text-lg font-semibold">{title}</h1>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
      <Toaster />
    </>
  );
}
