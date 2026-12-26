import { authFetch } from '../auth/session';
import { API_URL } from '../config';

export type Item = { id: number; title: string };

// A native app has no origin of its own, so the address is absolute.
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authFetch(`${API_URL}/api${path}`, init);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return (await response.json()) as T;
}

/** Newest first; "nextCursor" is null on the last page. Send it back as it is for the next one. */
export type ItemPage = { items: Item[]; nextCursor: string | null };

export async function listItems(cursor?: string): Promise<ItemPage> {
  const body = await call<ItemPage | Item[]>(cursor ? `/items?cursor=${encodeURIComponent(cursor)}` : '/items');
  // An API generated before lists had pages answers a plain array.
  return Array.isArray(body) ? { items: body, nextCursor: null } : body;
}

export const createItem = (title: string) =>
  call<Item>('/items', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title }),
  });
