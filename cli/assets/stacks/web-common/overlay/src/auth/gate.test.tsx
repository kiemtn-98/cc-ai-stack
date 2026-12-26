import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { AuthGate } from './gate';

it('shows the page', () => {
  render(<AuthGate>page</AuthGate>);
  expect(screen.getByText('page')).toBeDefined();
});
