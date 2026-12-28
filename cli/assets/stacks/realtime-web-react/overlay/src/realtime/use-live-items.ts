import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { follow } from './follow';

/** Keeps the list of items up to date while it is on the screen. */
export function useLiveItems(): void {
  const client = useQueryClient();
  useEffect(() => follow('items', () => client.invalidateQueries({ queryKey: ['items'] })), [client]);
}
