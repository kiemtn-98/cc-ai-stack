import {
  BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, PayloadTooLargeException, UnsupportedMediaTypeException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { toPage } from '../items/page';
import { PrismaService } from '../prisma/prisma.service';
import { HEAD_BYTES, typeOf } from './content';
import { storageSettings } from './settings';

/** What the clients see: the key of the file on the disk stays here. */
export type FileInfo = { id: number; name: string; type: string; size: number; createdAt: Date };
const SHOWN = { id: true, name: true, type: true, size: true, createdAt: true } as const;

// Any number no other advisory lock of this database uses.
const QUOTA_LOCK = 4711;
const DAY = 24 * 60 * 60 * 1000;
// What one account may send at the same time: each upload takes disk space before the limit of the account is checked.
const UPLOADS_AT_ONCE = 3;
// The names this service gives its files. Nothing else is ever removed.
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

@Injectable()
export class FilesService {
  private readonly settings = storageSettings();
  private readonly running = new Map<number, number>();

  constructor(private readonly prisma: PrismaService) {}

  async upload(ownerId: number, name: string, body: Readable): Promise<FileInfo> {
    const running = this.running.get(ownerId) ?? 0;
    if (running >= UPLOADS_AT_ONCE) throw new HttpException('Too many uploads at once', 429);
    this.running.set(ownerId, running + 1);
    try {
      // An account that is full sends nothing to the disk.
      if ((await this.used(this.prisma, ownerId)) >= this.settings.quotaBytes) throw new ConflictException('Not enough space left for this file');
      return await this.save(ownerId, name, body);
    } finally {
      const left = this.running.get(ownerId)! - 1;
      if (left) this.running.set(ownerId, left);
      else this.running.delete(ownerId);
    }
  }

  private async used(client: Pick<PrismaService, 'file'>, ownerId: number): Promise<number> {
    return (await client.file.aggregate({ where: { ownerId }, _sum: { size: true } }))._sum.size ?? 0;
  }

  private async save(ownerId: number, name: string, body: Readable): Promise<FileInfo> {
    const temporary = join(this.settings.dir, 'tmp', randomUUID());
    await mkdir(join(this.settings.dir, 'tmp'), { recursive: true });
    try {
      const { size, head } = await this.receive(body, temporary);
      if (!size) throw new BadRequestException(['the file is empty']);
      const type = typeOf(head);
      if (!type) throw new UnsupportedMediaTypeException('Only PNG, JPEG, WebP and PDF files are accepted');
      return await this.store(ownerId, { name, type, size }, temporary);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  /** Writes the body to the disk as it arrives. The size is counted here: Content-Length is only a claim. */
  private async receive(body: Readable, path: string): Promise<{ size: number; head: Buffer }> {
    const { maxBytes } = this.settings;
    const file = await open(path, 'wx');
    let size = 0;
    let head = Buffer.alloc(0);
    try {
      for await (const chunk of body as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size <= maxBytes) {
          if (head.length < HEAD_BYTES) head = Buffer.concat([head, chunk]).subarray(0, HEAD_BYTES);
          // "write" may stop partway, on a full disk for one; this one writes all of it or fails.
          await file.writeFile(chunk);
        } else if (size > 2 * maxBytes) {
          // Reading on lets the client see the answer; past this point it is not worth it. Ending the loop closes the body.
          break;
        }
      }
    } finally {
      await file.close();
    }
    if (size > maxBytes) throw new PayloadTooLargeException(`A file may have at most ${maxBytes} bytes`);
    return { size, head };
  }

  // The file is in place before its row is: a failure in between leaves a file nobody sees, never a row without a file.
  private async store(ownerId: number, file: { name: string; type: string; size: number }, temporary: string): Promise<FileInfo> {
    const key = randomUUID();
    const path = join(this.settings.dir, key);
    try {
      return await this.prisma.$transaction(async (tx) => {
        // One upload of an account at a time passes this point, so two at once cannot both fit under the limit.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${QUOTA_LOCK}::int, ${ownerId}::int)`;
        const used = await this.used(tx, ownerId);
        if (used + file.size > this.settings.quotaBytes) throw new ConflictException('Not enough space left for this file');
        await rename(temporary, path);
        return tx.file.create({ data: { ...file, ownerId, key }, select: SHOWN });
      });
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
  }

  async list(ownerId: number, limit: number, before?: number) {
    const rows = await this.prisma.file.findMany({
      where: { ownerId, ...(before !== undefined && { id: { lt: before } }) },
      orderBy: { id: 'desc' },
      take: limit + 1,
      select: SHOWN,
    });
    return toPage(rows, limit);
  }

  /** A file of someone else answers like a file that does not exist. */
  async content(ownerId: number, id: number) {
    const file = await this.prisma.file.findFirst({ where: { id, ownerId } });
    if (!file) throw new NotFoundException('No such file');
    const handle = await open(join(this.settings.dir, file.key));
    return { ...file, stream: handle.createReadStream() };
  }

  async remove(ownerId: number, id: number): Promise<void> {
    const file = await this.prisma.file.findFirst({ where: { id, ownerId } });
    // The row first: if removing the file fails, "files:clean" takes it later.
    if (!file || !(await this.prisma.file.deleteMany({ where: { id, ownerId } })).count) throw new NotFoundException('No such file');
    await rm(join(this.settings.dir, file.key), { force: true });
  }

  /**
   * Removes what no row points to and is old enough not to be an upload still on its way. Returns how many.
   * When there are files but the database knows none of them, it is most likely the wrong database: "force" removes them.
   */
  async clean({ force = false, dryRun = false, now = Date.now() } = {}): Promise<number> {
    const keys = new Set((await this.prisma.file.findMany({ select: { key: true } })).map((file) => file.key));
    const stored = await this.names(this.settings.dir);
    const orphans = stored.filter((name) => !keys.has(name));
    if (!force && orphans.length && orphans.length === stored.length) {
      throw new Error(`The database knows none of the ${stored.length} files in ${this.settings.dir}. Check DATABASE_URL and FILES_DIR, or run again with --force.`);
    }
    const temporary = join(this.settings.dir, 'tmp');
    let removed = 0;
    for (const [dir, age, names] of [
      [this.settings.dir, 7 * DAY, orphans],
      [temporary, DAY, await this.names(temporary)],
    ] as const) {
      for (const name of names) {
        const path = join(dir, name);
        if (now - (await stat(path)).mtimeMs < age) continue;
        if (!dryRun) await rm(path, { force: true });
        removed++;
      }
    }
    return removed;
  }

  /** The files of this service in a folder. A folder that is not there yet has none; any other problem is reported. */
  private async names(dir: string): Promise<string[]> {
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      return entries.filter((entry) => entry.isFile() && KEY.test(entry.name)).map((entry) => entry.name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }
}
