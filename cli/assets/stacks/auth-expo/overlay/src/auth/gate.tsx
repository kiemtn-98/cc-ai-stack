import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Field } from '../components/ui/field';
import { ALL_EDGES, BarBelow, Screen } from '../components/ui/screen';
import { Spinner } from '../components/ui/spinner';
import { Text } from '../components/ui/text';
import { useT, type MessageKey } from '../i18n';
import { useTheme } from '../theme';
import { AuthError, currentUser, onSessionEnd, signIn, signOut, type User } from './session';

// By status: what the server says is for developers and in one language.
const REASONS: Record<number, MessageKey> = {
  400: 'auth.invalidInput',
  401: 'auth.invalid',
  403: 'auth.closed',
  409: 'auth.taken',
  429: 'auth.tooMany',
};

type Session = 'loading' | 'unreachable' | 'signed-out' | User;

function SignInForm({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const t = useT();
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey>();
  // What is wrong with a field, shown next to it. The API stays the authority.
  const [wrong, setWrong] = useState<{ email?: MessageKey; password?: MessageKey }>({});
  // "busy" only updates on the next render, too late for a double tap.
  const sending = useRef(false);
  const title = t(creating ? 'auth.createAccount' : 'auth.signIn');

  const submit = async () => {
    if (sending.current) return;
    const address = email.trim();
    const found: typeof wrong = {};
    if (!address) found.email = 'auth.emailRequired';
    else if (!/^\S+@\S+$/.test(address)) found.email = 'auth.emailInvalid';
    if (!password) found.password = 'auth.passwordRequired';
    else if (creating && password.length < 8) found.password = 'auth.passwordHint';
    setWrong(found);
    // What the API said belongs to what was sent before.
    setError(undefined);
    if (found.email || found.password) return;
    sending.current = true;
    setBusy(true);
    try {
      onSignedIn(await signIn({ email: address, password }, creating));
    } catch (failure) {
      setError((failure instanceof AuthError && REASONS[failure.status]) || 'auth.failed');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <Screen scroll center edges={ALL_EDGES}>
      <Text variant="title">{title}</Text>
      <Field
        label={t('auth.email')}
        value={email}
        onChangeText={(text) => {
          setEmail(text);
          setWrong((now) => ({ ...now, email: undefined }));
        }}
        error={wrong.email && t(wrong.email)}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        maxLength={254}
      />
      <Field
        label={t('auth.password')}
        hint={creating ? t('auth.passwordHint') : undefined}
        value={password}
        onChangeText={(text) => {
          setPassword(text);
          setWrong((now) => ({ ...now, password: undefined }));
        }}
        error={wrong.password && t(wrong.password)}
        onSubmitEditing={submit}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={creating ? 'new-password' : 'current-password'}
        maxLength={128}
      />
      {error && <Alert message={t(error)} />}
      <Button title={title} busy={busy} onPress={submit} />
      <Button
        title={t(creating ? 'auth.haveAccount' : 'auth.noAccount')}
        variant="link"
        onPress={() => {
          setCreating(!creating);
          setError(undefined);
          setWrong({});
        }}
      />
    </Screen>
  );
}

/** Shows the app to a signed-in user, and the sign-in form to everyone else. */
export function AuthGate({ children }: { children: ReactNode }) {
  const t = useT();
  const theme = useTheme();
  const [session, setSession] = useState<Session>('loading');
  const [signOutFailed, setSignOutFailed] = useState(false);

  useEffect(() => {
    void currentUser().then(setSession);
    return onSessionEnd(() => {
      setSignOutFailed(false);
      setSession('signed-out');
    });
  }, []);

  if (session === 'loading') {
    return (
      <Screen center edges={ALL_EDGES}>
        <Spinner />
      </Screen>
    );
  }
  if (session === 'unreachable') {
    return (
      <Screen center edges={ALL_EDGES}>
        <Alert message={t('auth.unreachable')} />
        <Button
          title={t('auth.retry')}
          onPress={() => {
            setSession('loading');
            void currentUser().then(setSession);
          }}
        />
      </Screen>
    );
  }
  // The app is removed with the session, so nothing read for one user stays for the next.
  if (session === 'signed-out') return <SignInForm onSignedIn={setSession} />;
  return (
    <View style={[styles.app, { backgroundColor: theme.background }]}>
      <View style={styles.app}>
        <BarBelow.Provider value>{children}</BarBelow.Provider>
      </View>
      <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.footer, { borderColor: theme.border }]}>
        {signOutFailed && <Alert message={t('auth.signOutFailed')} />}
        <View style={styles.account}>
          <Text numberOfLines={1} style={styles.email}>
            {session.email}
          </Text>
          <Button
            title={t('auth.signOut')}
            onPress={async () => {
              setSignOutFailed(false);
              try {
                await signOut();
                setSession('signed-out');
              } catch {
                setSignOutFailed(true);
              }
            }}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  footer: { gap: 4, paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  account: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  email: { flex: 1 },
});
