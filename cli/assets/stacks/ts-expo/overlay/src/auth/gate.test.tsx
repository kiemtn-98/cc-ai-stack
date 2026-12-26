import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { AuthGate } from './gate';

it('shows the app', async () => {
  await render(
    <AuthGate>
      <Text>screen</Text>
    </AuthGate>,
  );
  expect(screen.getByText('screen')).toBeTruthy();
});
