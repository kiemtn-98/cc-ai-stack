import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useLocales } from 'expo-localization';
import { Text } from 'react-native';
import { all, useT } from '.';
import { setChoice } from './choice';
import { defaultLocale, locales, type Locale } from './config';
import { LanguageGate, LanguageSwitcher, languageOptions } from './switcher';

const other: Locale = locales.find((code) => code !== defaultLocale)!;
const names: Record<Locale, string> = { en: 'English', vi: 'Tiếng Việt' };
const device = (code: string) =>
  jest.mocked(useLocales).mockReturnValue([{ languageCode: code }] as unknown as ReturnType<typeof useLocales>);

function App() {
  const t = useT();
  return (
    <LanguageGate>
      <LanguageSwitcher />
      <Text>{t('items.add')}</Text>
    </LanguageGate>
  );
}

const open = (current: Locale) => fireEvent.press(screen.getByRole('button', { name: `${all[current].language.label}: ${names[current]}` }));
const pick = (name: string) => fireEvent.press(screen.getByRole('radio', { name: new RegExp(name) }));

beforeEach(async () => {
  await AsyncStorage.clear();
  await act(async () => setChoice(null));
  device(defaultLocale);
});

it('[MS-01] changes the texts at once and keeps the choice for the next start', async () => {
  const first = await render(<App />);
  expect(await screen.findByText(all[defaultLocale].items.add)).toBeTruthy();
  await open(defaultLocale);
  await pick(names[other]);
  expect(screen.getByText(all[other].items.add)).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();
  expect(await AsyncStorage.getItem('language')).toBe(other);

  await first.unmount();
  await act(async () => setChoice(null));
  await render(<App />);
  expect(await screen.findByText(all[other].items.add)).toBeTruthy();
});

it('[MS-02] follows the device again when asked to', async () => {
  await AsyncStorage.setItem('language', other);
  await render(<App />);
  await screen.findByText(all[other].items.add);
  await open(other);
  await pick(all[other].language.device);
  expect(screen.getByText(all[defaultLocale].items.add)).toBeTruthy();
  expect(await AsyncStorage.getItem('language')).toBeNull();
  device(other);
  await screen.rerender(<App />);
  expect(screen.getByText(all[other].items.add)).toBeTruthy();
});

it('[MS-03] follows the device when the saved value is not a language of the app', async () => {
  await AsyncStorage.setItem('language', 'xx');
  await render(<App />);
  expect(await screen.findByText(all[defaultLocale].items.add)).toBeTruthy();
});

it('[MS-03] works without the storage', async () => {
  const broken = () => Promise.reject(new Error('no storage'));
  jest.spyOn(AsyncStorage, 'getItem').mockImplementationOnce(broken);
  jest.spyOn(AsyncStorage, 'setItem').mockImplementationOnce(broken);
  await render(<App />);
  expect(await screen.findByText(all[defaultLocale].items.add)).toBeTruthy();
  await open(defaultLocale);
  await pick(names[other]);
  expect(screen.getByText(all[other].items.add)).toBeTruthy();
});

it('says which language is chosen, and closes on a press outside', async () => {
  await render(<App />);
  await screen.findByText(all[defaultLocale].items.add);
  await open(defaultLocale);
  expect(screen.getByRole('radio', { checked: true })).toHaveTextContent(new RegExp(all[defaultLocale].language.device));
  await fireEvent.press(screen.getByTestId('language-backdrop', { includeHiddenElements: true }));
  expect(screen.queryByRole('radio')).toBeNull();
});

it('puts the button in the header', () => {
  expect(languageOptions.headerRight().type).toBe(LanguageSwitcher);
});
