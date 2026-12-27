import * as Sentry from '@sentry/react-native';
import { reportRenderError } from './report-error';

afterAll(async () => {
  await Sentry.close();
});

// The error screen calls this once for an error ("routes.test.tsx"), and nothing else reports what it catches.
it('[MUI-09] sends an error of the error screen once', async () => {
  const sent: string[] = [];
  Sentry.init({
    dsn: 'https://publickey@sentry.invalid/1',
    // Jest has no native module.
    enableNative: false,
    enableAutoSessionTracking: false,
    transport: () => ({
      send: async (envelope) => {
        sent.push(JSON.stringify(envelope[1]));
        return {};
      },
      flush: async () => true,
    }),
  });

  reportRenderError(new Error('broken screen'));
  await Sentry.flush();

  expect(sent.filter((item) => item.includes('broken screen'))).toHaveLength(1);
});
