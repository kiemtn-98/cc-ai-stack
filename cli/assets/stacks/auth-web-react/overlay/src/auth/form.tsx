'use client';

import { useRef, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useT, type MessageKey } from '@/i18n';
import { ApiError } from '../lib/api';
import { createAccount, signIn, type User } from './api';

// By status: what the server says is for developers and in one language.
const REASONS: Record<number, MessageKey> = {
  400: 'auth.invalidInput',
  401: 'auth.invalid',
  403: 'auth.closed',
  409: 'auth.taken',
  429: 'auth.tooMany',
};

export function AuthForm({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const t = useT();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey>();
  // "busy" only updates on the next render, too late for a double click.
  const sending = useRef(false);
  const title = t(creating ? 'auth.createAccount' : 'auth.signIn');

  return (
    <form
      className="mx-auto flex max-w-sm flex-col gap-4"
      aria-labelledby="auth-title"
      onSubmit={async (event) => {
        event.preventDefault();
        if (sending.current) return;
        sending.current = true;
        setBusy(true);
        setError(undefined);
        const fields = new FormData(event.currentTarget);
        const credentials = { email: String(fields.get('email')), password: String(fields.get('password')) };
        try {
          onSignedIn(await (creating ? createAccount : signIn)(credentials));
        } catch (failure) {
          setError((failure instanceof ApiError && REASONS[failure.status]) || 'auth.failed');
        } finally {
          sending.current = false;
          setBusy(false);
        }
      }}
    >
      <h2 id="auth-title" className="text-lg font-semibold">
        {title}
      </h2>
      <Field>
        <FieldLabel htmlFor="email">{t('auth.email')}</FieldLabel>
        <Input id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
      </Field>
      <Field>
        <FieldLabel htmlFor="password">{t('auth.password')}</FieldLabel>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={creating ? 'new-password' : 'current-password'}
          required
          minLength={8}
          maxLength={128}
          aria-describedby={creating ? 'password-hint' : undefined}
        />
        {creating && (
          <p id="password-hint" className="text-muted-foreground text-sm">
            {t('auth.passwordHint')}
          </p>
        )}
      </Field>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{t(error)}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={busy}>
        {busy && <Spinner aria-hidden="true" />}
        {title}
      </Button>
      <button
        type="button"
        className="focus-visible:outline-ring text-sm underline underline-offset-4 focus-visible:outline-2"
        onClick={() => {
          setCreating(!creating);
          setError(undefined);
        }}
      >
        {t(creating ? 'auth.haveAccount' : 'auth.noAccount')}
      </button>
    </form>
  );
}
