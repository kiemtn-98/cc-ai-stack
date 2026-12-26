import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useT, type MessageKey } from '../i18n';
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

function Button({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, disabled && styles.disabled]}>
      <Text style={styles.buttonText}>{title}</Text>
    </Pressable>
  );
}

function SignInForm({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const t = useT();
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey>();
  // "busy" only updates on the next render, too late for a double tap.
  const sending = useRef(false);
  const title = t(creating ? 'auth.createAccount' : 'auth.signIn');

  const submit = async () => {
    if (sending.current || !email.trim() || !password) return;
    sending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      onSignedIn(await signIn({ email: email.trim(), password }, creating));
    } catch (failure) {
      setError((failure instanceof AuthError && REASONS[failure.status]) || 'auth.failed');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <TextInput
          accessibilityLabel={t('auth.email')}
          placeholder={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          maxLength={254}
          style={styles.input}
        />
        <TextInput
          accessibilityLabel={t('auth.password')}
          placeholder={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submit}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={creating ? 'new-password' : 'current-password'}
          maxLength={128}
          style={styles.input}
        />
        {creating && <Text>{t('auth.passwordHint')}</Text>}
        {error && <Text role="alert">{t(error)}</Text>}
        <Button title={title} disabled={busy} onPress={submit} />
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setCreating(!creating);
            setError(undefined);
          }}
        >
          <Text style={styles.link}>{t(creating ? 'auth.haveAccount' : 'auth.noAccount')}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Shows the app to a signed-in user, and the sign-in form to everyone else. */
export function AuthGate({ children }: { children: ReactNode }) {
  const t = useT();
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
      <View style={styles.center}>
        <Text>{t('common.loading')}</Text>
      </View>
    );
  }
  if (session === 'unreachable') {
    return (
      <View style={styles.center}>
        <Text role="alert">{t('auth.unreachable')}</Text>
        <Button
          title={t('auth.retry')}
          onPress={() => {
            setSession('loading');
            void currentUser().then(setSession);
          }}
        />
      </View>
    );
  }
  // The app is removed with the session, so nothing read for one user stays for the next.
  if (session === 'signed-out') return <SignInForm onSignedIn={setSession} />;
  return (
    <View style={styles.screen}>
      <View style={styles.screen}>{children}</View>
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.footer}>
        {signOutFailed && <Text role="alert">{t('auth.signOutFailed')}</Text>}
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
  screen: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 16, backgroundColor: '#fff' },
  form: { flexGrow: 1, justifyContent: 'center', gap: 12, padding: 24 },
  title: { fontSize: 20, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#999', borderRadius: 6, padding: 10 },
  button: { justifyContent: 'center', alignItems: 'center', minHeight: 40, paddingHorizontal: 16, borderRadius: 6, backgroundColor: '#208AEF' },
  disabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontWeight: '600' },
  link: { textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 8 },
  footer: { gap: 4, paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#999' },
  account: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  email: { flex: 1 },
});
