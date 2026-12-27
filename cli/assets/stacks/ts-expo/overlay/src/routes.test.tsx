// The screens around the routes: what a render error and an unknown address show.
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';
import NotFoundRoute from './app/+not-found';
import * as layout from './app/_layout';
import { ErrorScreen } from './components/error-screen';
import { messages } from './i18n';
import * as reporting from './report-error';

describe('[MUI-08] an error while a screen renders', () => {
  it('is caught by the error screen in the whole app', () => {
    expect(layout.ErrorBoundary).toBe(ErrorScreen);
  });

  it('shows the error screen, without the message of the error, and tries again', async () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    const report = jest.spyOn(reporting, 'reportRenderError');
    let broken = true;
    const Screen = () => {
      if (broken) throw new Error('secret internals');
      return <Text>the screen</Text>;
    };
    await renderRouter({ index: { default: Screen, ErrorBoundary: ErrorScreen } });
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.error.title);
    expect(screen.queryByText(/secret internals/)).toBeNull();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ message: 'secret internals' }));

    broken = false;
    await fireEvent.press(screen.getByRole('button', { name: messages.error.retry }));
    expect(await screen.findByText('the screen')).toBeTruthy();
    quiet.mockRestore();
  });
});

describe('[MUI-10] an unknown address', () => {
  it('shows that there is no such page, with a way back', async () => {
    await renderRouter({ index: () => <Text>home screen</Text>, '+not-found': NotFoundRoute }, { initialUrl: '/nothing/here' });
    expect(await screen.findByRole('header', { name: messages.notFound.title })).toBeTruthy();
    await fireEvent.press(screen.getByRole('link', { name: messages.notFound.home }));
    expect(await screen.findByText('home screen')).toBeTruthy();
  });
});
