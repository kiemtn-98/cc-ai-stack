// The tests run on a device set to the default language of the app, whatever the computer is set to.
jest.mock('expo-localization', () => {
  const { defaultLocale } = jest.requireActual<typeof import('./config')>('./config');
  const device = [{ languageCode: defaultLocale }];
  return { getLocales: jest.fn(() => device), useLocales: jest.fn(() => device) };
});
