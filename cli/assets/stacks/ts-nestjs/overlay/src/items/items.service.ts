import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { toPage } from './page';

// Sample resource showing the layers. Replace it with the first real feature.
@Injectable()
export class ItemsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(limit: number, before?: number) {
    // By id and not by offset: items added meanwhile neither repeat nor hide others.
    const rows = await this.prisma.item.findMany({
      ...(before !== undefined && { where: { id: { lt: before } } }),
      orderBy: { id: 'desc' },
      take: limit + 1,
    });
    return toPage(rows, limit);
  }

  create(title: string) {
    return this.prisma.item.create({ data: { title } });
  }
}
