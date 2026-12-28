import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import type { PrismaService } from '../prisma/prisma.service';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';

type Row = { id: number; ownerId: number; key: string; name: string; type: string; size: number; createdAt: Date };
type Where = { id?: number | { lt: number }; ownerId?: number };

// The few queries of the service, on an array. The real database is exercised by test/files.e2e-spec.ts.
function fakePrisma(rows: Row[], failCreate = false) {
  const match = (where: Where = {}) =>
    rows.filter(
      (row) =>
        (where.ownerId === undefined || row.ownerId === where.ownerId) &&
        (where.id === undefined || (typeof where.id === 'number' ? row.id === where.id : row.id < where.id.lt)),
    );
  const prisma = {
    $executeRaw: async () => 0,
    $transaction: async (run: (tx: unknown) => unknown) => run(prisma),
    file: {
      aggregate: async ({ where }: { where: Where }) => ({ _sum: { size: match(where).reduce((sum, row) => sum + row.size, 0) || null } }),
      create: async ({ data }: { data: Omit<Row, 'id' | 'createdAt'> }) => {
        if (failCreate) throw new Error('database gone');
        const row = { ...data, id: rows.length + 1, createdAt: new Date() };
        rows.push(row);
        return row;
      },
      findMany: async ({ where, take }: { where?: Where; take?: number }) => [...match(where)].sort((a, b) => b.id - a.id).slice(0, take),
      findFirst: async ({ where }: { where: Where }) => match(where)[0] ?? null,
      deleteMany: async ({ where }: { where: Where }) => {
        const found = match(where);
        for (const row of found) rows.splice(rows.indexOf(row), 1);
        return { count: found.length };
      },
    },
  };
  return prisma as unknown as PrismaService;
}

const pdf = (length = 20) => Buffer.from('%PDF-1.7'.padEnd(length, '.'));
const body = (...chunks: Buffer[]) => Readable.from(chunks, { objectMode: false });

let dir: string;
let rows: Row[];

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'files-'));
  Object.assign(process.env, { FILES_DIR: dir, FILES_MAX_BYTES: '100', FILES_QUOTA_BYTES: '150' });
  rows = [];
});

afterEach(async () => {
  delete process.env.FILES_DIR;
  delete process.env.FILES_MAX_BYTES;
  delete process.env.FILES_QUOTA_BYTES;
  await rm(dir, { recursive: true, force: true });
});

const service = (failCreate = false) => new FilesService(fakePrisma(rows, failCreate));
const stored = async () => (await readdir(dir)).filter((name) => name !== 'tmp');
const temporary = () => readdir(join(dir, 'tmp')).catch(() => []);

describe('FilesService', () => {
  it('[ST-01] stores a file under a random key and gives the same bytes back', async () => {
    const files = service();
    const info = await files.upload(1, 'a.pdf', body(pdf(60).subarray(0, 4), pdf(60).subarray(4)));
    expect(info).toMatchObject({ name: 'a.pdf', type: 'application/pdf', size: 60 });
    expect(await stored()).toEqual([rows[0]!.key]);
    expect(await text((await files.content(1, info.id)).stream)).toBe(pdf(60).toString());
    expect((await files.list(1, 10)).items).toHaveLength(1);
    await files.remove(1, info.id);
    expect(await stored()).toEqual([]);
  });

  it('[ST-02] does not show the file of another account', async () => {
    const files = service();
    const { id } = await files.upload(1, 'a.pdf', body(pdf()));
    await expect(files.content(2, id)).rejects.toThrow('No such file');
    await expect(files.remove(2, id)).rejects.toThrow('No such file');
    expect((await files.list(2, 10)).items).toEqual([]);
    expect(await stored()).toHaveLength(1);
  });

  it.each([101, 500])('[ST-03] refuses %d bytes and keeps nothing', async (size) => {
    const chunks = Array.from({ length: Math.ceil(size / 25) }, (_, i) => pdf(size).subarray(i * 25, (i + 1) * 25));
    await expect(service().upload(1, 'a.pdf', body(...chunks))).rejects.toThrow('at most 100 bytes');
    expect([await stored(), await temporary(), rows]).toEqual([[], [], []]);
  });

  it.each([
    ['an empty file', Buffer.alloc(0), 'empty'],
    ['a page named like a picture', Buffer.from('<html>'), 'Only PNG'],
  ])('[ST-04] refuses %s', async (_, content, message) => {
    await expect(service().upload(1, 'a.png', body(content))).rejects.toThrow(message === 'empty' ? 'Bad Request' : message);
    expect([await stored(), await temporary()]).toEqual([[], []]);
  });

  it('[ST-06] stops at the limit of the account', async () => {
    const files = service();
    await files.upload(1, 'a.pdf', body(pdf(100)));
    await expect(files.upload(1, 'b.pdf', body(pdf(51)))).rejects.toThrow('Not enough space');
    await files.upload(2, 'c.pdf', body(pdf(51)));
    expect(await stored()).toHaveLength(2);
  });

  it('[ST-08] leaves no file and no row when the upload breaks or the database fails', async () => {
    const broken = new Readable({
      read() {
        this.destroy(new Error('aborted'));
      },
    });
    await expect(service().upload(1, 'a.pdf', broken)).rejects.toThrow('aborted');
    await expect(service(true).upload(1, 'a.pdf', body(pdf()))).rejects.toThrow('database gone');
    expect([await stored(), await temporary(), rows]).toEqual([[], [], []]);
  });

  it('takes three uploads of an account at once, and no body from a full account', async () => {
    const files = service();
    const slow = () => new Readable({ read() {} });
    const open = [slow(), slow(), slow()];
    const running = open.map((stream) => files.upload(1, 'a.pdf', stream));
    await expect(files.upload(1, 'd.pdf', body(pdf()))).rejects.toThrow('Too many uploads');
    for (const stream of open) stream.push(null);
    expect((await Promise.allSettled(running)).map((result) => result.status)).toEqual(['rejected', 'rejected', 'rejected']);
    await files.upload(1, 'e.pdf', body(pdf(100)));
    rows[0]!.size = 150;
    await expect(files.upload(1, 'f.pdf', slow())).rejects.toThrow('Not enough space');
  });

  describe('[ST-13] files:clean', () => {
    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const key = (last: number) => `00000000-0000-0000-0000-00000000000${last}`;
    const put = async (name: string, date?: Date) => {
      await writeFile(join(dir, name), 'x');
      if (date) await utimes(join(dir, name), date, date);
    };

    it('removes old files without a row, and no upload still on its way', async () => {
      const files = service();
      await files.upload(1, 'a.pdf', body(pdf()));
      await utimes(join(dir, rows[0]!.key), old, old);
      await put(key(1), old);
      await put(key(2));
      await put(`tmp/${key(3)}`, old);
      await put(`tmp/${key(4)}`);
      expect(await files.clean({ dryRun: true })).toBe(2);
      expect(await stored()).toHaveLength(3);
      expect(await files.clean()).toBe(2);
      expect((await stored()).sort()).toEqual([rows[0]!.key, key(2)].sort());
      expect(await temporary()).toEqual([key(4)]);
    });

    it('never touches a file it did not name', async () => {
      await put('photo.jpg', old);
      expect(await service().clean({ force: true })).toBe(0);
      expect(await stored()).toEqual(['photo.jpg']);
    });

    it('stops when the database knows none of the files, unless forced', async () => {
      await put(key(1), old);
      await expect(service().clean()).rejects.toThrow('Check DATABASE_URL');
      expect(await stored()).toHaveLength(1);
      expect(await service().clean({ force: true })).toBe(1);
    });

    it('has nothing to clean before the first upload, and reports a folder it cannot read', async () => {
      expect(await service().clean()).toBe(0);
      await writeFile(join(dir, 'file'), 'x');
      process.env.FILES_DIR = join(dir, 'file');
      await expect(service().clean()).rejects.toThrow('ENOTDIR');
    });
  });
});

describe('FilesController', () => {
  const request = (content = pdf()) => Object.assign(body(content), { user: { id: 1 } }) as never;
  const controller = () => new FilesController(service());

  it('uploads, lists, downloads and removes for the signed-in account', async () => {
    const files = controller();
    const { id } = await files.upload(request(), 'hóa đơn.pdf');
    expect((await files.list(request())).items).toMatchObject([{ id, name: 'hóa đơn.pdf' }]);
    const headers: Record<string, string> = {};
    const response = { set: (name: string, value: string) => void (headers[name] = value) } as never;
    const download = await files.content(request(), String(id), response);
    expect(download.options).toMatchObject({ type: 'application/pdf', length: 20, disposition: expect.stringContaining('attachment;') });
    expect(headers).toEqual({ 'X-Content-Type-Options': 'nosniff' });
    await text(download.getStream());
    await files.remove(request(), String(id));
    expect(rows).toEqual([]);
  });

  it('refuses a missing name and an id that cannot be one', async () => {
    expect(() => controller().upload(request(), undefined)).toThrow();
    for (const id of ['abc', '0', '1.5', '99999999999']) expect(() => controller().remove(request(), id)).toThrow('No such file');
  });
});
