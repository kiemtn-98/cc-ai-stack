import { api } from '../lib/api';

export type Item = { id: number; title: string };

/** Newest first; "nextCursor" is null on the last page. Send it back as it is for the next one. */
export type ItemPage = { items: Item[]; nextCursor: string | null };

export const listItems = (cursor?: string) =>
  api<ItemPage>(cursor ? `/items?cursor=${encodeURIComponent(cursor)}` : '/items');

export const createItem = (title: string) =>
  api<Item>('/items', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title }),
  });
