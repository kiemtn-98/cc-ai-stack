import { renderHook } from '@testing-library/react-native';
import { useNavigationTheme } from './navigation-theme';
import { colors, useTheme } from './theme';

const mockScheme = jest.fn<'light' | 'dark' | null, []>(() => 'light');
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: () => mockScheme() }));

// WCAG 2: the relative luminance of "#rrggbb" and the contrast of two colors.
const luminance = (color: string) => {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = parseInt(color.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (first: string, second: string) => {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
};

describe.each(['light', 'dark'] as const)('[MUI-03] the %s colors', (name) => {
  const theme = colors[name];

  it.each([
    ['text', theme.foreground, theme.background],
    ['muted text', theme.muted, theme.background],
    ['text on a button', theme.onPrimary, theme.primary],
    ['error text', theme.destructive, theme.background],
  ])('keep %s readable (4.5:1)', (_, color, background) => expect(contrast(color, background)).toBeGreaterThanOrEqual(4.5));

  it.each([
    ['the border of an input', theme.input],
    ['the border of a wrong input', theme.destructive],
    ['a button', theme.primary],
  ])('keep %s visible (3:1)', (_, color) => expect(contrast(color, theme.background)).toBeGreaterThanOrEqual(3));
});

describe('[MUI-04] the colors follow the device', () => {
  it('also when it changes while the app is open', async () => {
    mockScheme.mockReturnValue('light');
    const hook = await renderHook(() => ({ theme: useTheme(), navigation: useNavigationTheme() }));
    expect(hook.result.current.theme).toBe(colors.light);
    expect(hook.result.current.navigation.dark).toBe(false);

    mockScheme.mockReturnValue('dark');
    await hook.rerender(undefined);
    expect(hook.result.current.theme).toBe(colors.dark);
    // The header of the screens takes the same colors.
    expect(hook.result.current.navigation.dark).toBe(true);
    expect(hook.result.current.navigation.colors).toMatchObject({ card: colors.dark.background, text: colors.dark.foreground });
  });

  it('are light when the device does not say', async () => {
    mockScheme.mockReturnValue(null);
    expect((await renderHook(() => useTheme())).result.current).toBe(colors.light);
  });
});
