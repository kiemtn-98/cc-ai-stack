// First, so errors raised while the rest loads are reported.
import '../observability';
import { Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthGate } from '../auth/gate';
import { LanguageGate, languageOptions } from '../i18n/switcher';
import { useNavigationTheme } from '../navigation-theme';

// What Expo Router shows when a screen throws while it renders.
export { ErrorScreen as ErrorBoundary } from '../components/error-screen';

export default function Layout() {
  return (
    <ThemeProvider value={useNavigationTheme()}>
      <StatusBar style="auto" />
      <LanguageGate>
        <AuthGate>
          {/* iOS 26 draws the header over the screen unless it is told not to. */}
          <Stack screenOptions={{ title: '__PROJECT_NAME__', headerTransparent: false, ...languageOptions }} />
        </AuthGate>
      </LanguageGate>
    </ThemeProvider>
  );
}
