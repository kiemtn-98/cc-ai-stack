import { BadRequestException } from '@nestjs/common';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
// The largest value of the integer id column.
const MAX_ID = 2_147_483_647;

// Opaque to clients, so what is inside can change without breaking them.
export const encodeCursor = (id: number) => Buffer.from(String(id)).toString('base64url');

function parseLimit(value: unknown): number {
  if (value === undefined) return DEFAULT_LIMIT;
  const limit = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : 0;
  if (limit < 1 || limit > MAX_LIMIT) throw new BadRequestException([`limit must be between 1 and ${MAX_LIMIT}`]);
  return limit;
}

function parseCursor(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  const id = typeof value === 'string' ? Number(Buffer.from(value, 'base64url').toString()) : NaN;
  // Encoding it again must give the same text: the decoder of Node skips what it does not understand.
  if (!Number.isInteger(id) || id < 1 || id > MAX_ID || encodeCursor(id) !== value) {
    throw new BadRequestException(['cursor is not valid']);
  }
  return id;
}

/** The query of a list: at most "limit" items, older than "before". */
export const pageRequest = (limit?: unknown, cursor?: unknown) => ({ limit: parseLimit(limit), before: parseCursor(cursor) });

/** "rows" holds one item more than the page when there is a next one. */
export function toPage<T extends { id: number }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? encodeCursor(items[items.length - 1]!.id) : null };
}
