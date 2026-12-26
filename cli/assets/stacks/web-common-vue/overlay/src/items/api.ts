import { api } from '../lib/api';

export type Item = { id: number; title: string };

export const listItems = () => api<Item[]>('/items');

export const createItem = (title: string) =>
  api<Item>('/items', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title }),
  });
