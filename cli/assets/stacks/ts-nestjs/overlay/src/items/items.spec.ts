import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { ItemsController } from './items.controller';
import { ItemsService } from './items.service';
import { encodeCursor } from './page';

const item = { findMany: jest.fn(), create: jest.fn().mockResolvedValue({ id: 1 }) };
const controller = new ItemsController(new ItemsService({ item } as unknown as PrismaService));

// Newest first, as the query returns them.
const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ id: count - index }));

describe('items', () => {
  beforeEach(() => item.findMany.mockReset().mockResolvedValue([]));

  it.each([0, 1, 2])('[PG-01] answers %d items as the last page', async (count) => {
    item.findMany.mockResolvedValue(rows(count));
    await expect(controller.list('2')).resolves.toEqual({ items: rows(count), nextCursor: null });
    expect(item.findMany).toHaveBeenCalledWith({ orderBy: { id: 'desc' }, take: 3 });
  });

  it('[PG-01] leaves the extra item to the next page', async () => {
    item.findMany.mockResolvedValue(rows(3));
    await expect(controller.list('2')).resolves.toEqual({ items: [{ id: 3 }, { id: 2 }], nextCursor: encodeCursor(2) });
  });

  it('asks for 20 items by default and continues after the cursor', async () => {
    await controller.list(undefined, encodeCursor(7));
    expect(item.findMany).toHaveBeenCalledWith({ where: { id: { lt: 7 } }, orderBy: { id: 'desc' }, take: 21 });
  });

  it('accepts the largest limit', async () => {
    await controller.list('100');
    expect(item.findMany).toHaveBeenCalledWith({ orderBy: { id: 'desc' }, take: 101 });
  });

  it.each(['0', '-1', '101', 'ten', '1.5', '', ['1', '2']])('[PG-03] rejects the limit %j', async (limit) => {
    await expect(async () => controller.list(limit as string)).rejects.toThrow(BadRequestException);
    expect(item.findMany).not.toHaveBeenCalled();
  });

  it.each(['', 'nonsense', '7', `${encodeCursor(7)}!`, encodeCursor(0), encodeCursor(2 ** 31), ['a', 'b']])(
    '[PG-03] rejects the cursor %j',
    async (cursor) => {
      await expect(async () => controller.list(undefined, cursor as string)).rejects.toThrow(BadRequestException);
      expect(item.findMany).not.toHaveBeenCalled();
    },
  );

  it('creates an item with the given title', async () => {
    await expect(controller.create({ title: 'a' })).resolves.toEqual({ id: 1 });
    expect(item.create).toHaveBeenCalledWith({ data: { title: 'a' } });
  });
});
