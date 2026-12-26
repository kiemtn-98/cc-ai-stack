// First, so errors raised while the rest loads are reported.
import '../observability';
import { Stack } from 'expo-router';
import { AuthGate } from '../auth/gate';

export default function Layout() {
  return (
    <AuthGate>
      <Stack screenOptions={{ title: '__PROJECT_NAME__' }} />
    </AuthGate>
  );
}
