import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { LanguageGate } from './switcher';

it('shows the app', async () => {
  await render(
    <LanguageGate>
      <Text>the app</Text>
    </LanguageGate>,
  );
  expect(await screen.findByText('the app')).toBeTruthy();
});
