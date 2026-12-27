// First, so errors raised while the rest loads are reported.
import '../observability';
import { Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthGate } from '../auth/gate';
import { useNavigationTheme } from '../navigation-theme';

// What Expo Router shows when a screen throws while it renders.
export { ErrorScreen as ErrorBoundary } from '../components/error-screen';

export default function Layout() {
  return (
    <ThemeProvider value={useNavigationTheme()}>
      <StatusBar style="auto" />
      <AuthGate>
        <Stack screenOptions={{ title: '__PROJECT_NAME__' }} />
      </AuthGate>
    </ThemeProvider>
  );
}
