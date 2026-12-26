'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useT } from '@/i18n';
import { ApiError } from '../lib/api';
import { currentUser, signOut, type User } from './api';
import { AuthForm } from './form';
import { onSessionEnd } from './session';

/** "loading" and "unreachable" are not signed out: showing the form then would be wrong. */
type Session = 'loading' | 'unreachable' | 'signed-out' | User;

const readSession = (): Promise<Session> =>
  currentUser().catch((error: unknown) => (error instanceof ApiError && error.status === 401 ? 'signed-out' : 'unreachable'));

/** Shows the page to a signed-in user, and the sign-in form to everyone else. */
export function AuthGate({ children }: { children: ReactNode }) {
  const t = useT();
  const [session, setSession] = useState<Session>('loading');
  const [signOutFailed, setSignOutFailed] = useState(false);

  useEffect(() => {
    void readSession().then(setSession);
    return onSessionEnd(() => {
      setSignOutFailed(false);
      setSession('signed-out');
    });
  }, []);

  const checking = session === 'loading';
  const user = typeof session === 'object' ? session : undefined;

  return (
    <div className="flex flex-col gap-4">
      {checking && (
        <p role="status" className="text-muted-foreground py-6 text-center text-sm">
          {t('common.loading')}
        </p>
      )}
      {session === 'unreachable' && (
        <div className="flex flex-col items-center gap-3">
          <Alert variant="destructive">
            <AlertDescription>{t('items.unreachable')}</AlertDescription>
          </Alert>
          <Button
            onClick={() => {
              setSession('loading');
              void readSession().then(setSession);
            }}
          >
            {t('error.retry')}
          </Button>
        </div>
      )}
      {session === 'signed-out' && <AuthForm onSignedIn={setSession} />}
      {user && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <span className="text-muted-foreground min-w-0 truncate">{user.email}</span>
          <Button
            onClick={async () => {
              setSignOutFailed(false);
              try {
                await signOut();
                setSession('signed-out');
              } catch {
                // The cookies are still there, so the page must not claim otherwise.
                setSignOutFailed(true);
              }
            }}
          >
            {t('auth.signOut')}
          </Button>
        </div>
      )}
      {signOutFailed && user && (
        <Alert variant="destructive">
          <AlertDescription>{t('auth.signOutFailed')}</AlertDescription>
        </Alert>
      )}
      {/*
        Rendered, hidden, while the session is checked: a server only answers 404 for a page it renders. It is removed
        once nobody is signed in, so nothing read for one user stays for the next. What it reads, the API protects.
      */}
      {(checking || user) && <div hidden={checking}>{children}</div>}
    </div>
  );
}
