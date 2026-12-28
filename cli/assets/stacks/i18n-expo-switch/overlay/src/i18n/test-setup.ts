// The tests run on a device set to the default language of the app, whatever the computer is set to.
jest.mock('expo-localization', () => {
  const { defaultLocale } = jest.requireActual<typeof import('./config')>('./config');
  const device = [{ languageCode: defaultLocale }];
  return { getLocales: jest.fn(() => device), useLocales: jest.fn(() => device) };
});
// The storage is native code, which the tests do not have.
jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
