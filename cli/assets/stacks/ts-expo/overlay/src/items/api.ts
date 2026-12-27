import { api } from '../lib/api';

export type Item = { id: number; title: string };

/** Newest first; "nextCursor" is null on the last page. Send it back as it is for the next one. */
export type ItemPage = { items: Item[]; nextCursor: string | null };

export async function listItems(cursor?: string): Promise<ItemPage> {
  const body = await api<ItemPage | Item[]>(cursor ? `/items?cursor=${encodeURIComponent(cursor)}` : '/items');
  // An API generated before lists had pages answers a plain array.
  return Array.isArray(body) ? { items: body, nextCursor: null } : body;
}

export const createItem = (title: string) =>
  api<Item>('/items', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title }),
  });
