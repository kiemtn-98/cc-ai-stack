// The header and the background behind the screens, in the colors of "theme.ts".
import { DarkTheme, DefaultTheme } from 'expo-router';
import { colors, useTheme } from './theme';

export function useNavigationTheme() {
  const theme = useTheme();
  const base = theme === colors.dark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      background: theme.background,
      card: theme.background,
      text: theme.foreground,
      primary: theme.foreground,
      border: theme.border,
    },
  };
}
