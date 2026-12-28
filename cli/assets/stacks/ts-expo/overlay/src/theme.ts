// Colors of the app. Light and dark follow the device: change the values here, not in the components.
// They match "src/styles/theme.css" of the web app. "input", the border of a field, needs 3:1 against the background.
import { useColorScheme } from 'react-native';

export const colors = {
  light: {
    background: '#ffffff',
    foreground: '#0a0a0a',
    muted: '#636363',
    primary: '#171717',
    onPrimary: '#fafafa',
    destructive: '#c9000c',
    border: '#e5e5e5',
    input: '#8a8a8a',
  },
  dark: {
    background: '#0a0a0a',
    foreground: '#fafafa',
    muted: '#a4a4a4',
    primary: '#e5e5e5',
    onPrimary: '#171717',
    destructive: '#ff696d',
    border: '#262626',
    input: '#6e6e6e',
  },
};

export type Colors = typeof colors.light;

/** Dims the screen behind a dialog, in both themes. */
export const backdrop = 'rgba(0, 0, 0, 0.5)';

export const useTheme = (): Colors => colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
