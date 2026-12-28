import { attachment, cleanName, typeOf } from './content';
import { storageSettings } from './settings';

describe('[ST-04] the content of a file', () => {
  it.each([
    ['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
    ['image/jpeg', [0xff, 0xd8, 0xff, 0xe0]],
    ['image/webp', [...Buffer.from('RIFF0000WEBP')]],
    ['application/pdf', [...Buffer.from('%PDF-1.7')]],
  ])('knows %s by its first bytes', (type, head) => expect(typeOf(Buffer.from(head))).toBe(type));

  it.each(['<html><script>', '<svg xmlns=', 'GIF89a', 'RIFF0000WAVE', ''])('refuses %j', (head) => expect(typeOf(Buffer.from(head))).toBeUndefined());
});

describe('[ST-05] the name of a file', () => {
  it.each([
    ['report.pdf', 'report.pdf'],
    ['../../etc/passwd', '.._.._etc_passwd'],
    ['a\\b.png', 'a_b.png'],
    ['line\r\nbreak.png', 'linebreak.png'],
    ['txt.\u202egnp.exe', 'txt.gnp.exe'],
    ['  hóa đơn.pdf  ', 'hóa đơn.pdf'],
  ])('%j becomes %j', (name, clean) => expect(cleanName(name)).toBe(clean));

  it.each([undefined, ['a', 'b'], '', '  ', '.', '..', 'x'.repeat(256)])('refuses %j', (name) => expect(cleanName(name)).toBeUndefined());

  it('keeps any name inside the header of a download', () => {
    expect(attachment('hóa "đơn" (1)*.pdf')).toBe(
      `attachment; filename="h_a ___n_ (1)*.pdf"; filename*=UTF-8''h%C3%B3a%20%22%C4%91%C6%A1n%22%20%281%29%2A.pdf`,
    );
  });
});

describe('the storage settings', () => {
  it('has a default for everything', () => {
    expect(storageSettings({})).toEqual({ dir: expect.stringMatching(/data[/\\]files$/), maxBytes: 10485760, quotaBytes: 524288000 });
    expect(storageSettings({ FILES_DIR: '/data/files', FILES_MAX_BYTES: '5', FILES_QUOTA_BYTES: '9' })).toEqual({ dir: '/data/files', maxBytes: 5, quotaBytes: 9 });
  });

  it.each(['0', '-1', '10mb', '1.5'])('refuses %j and names the variable', (value) => {
    expect(() => storageSettings({ FILES_MAX_BYTES: value })).toThrow(/FILES_MAX_BYTES/);
    expect(() => storageSettings({ FILES_QUOTA_BYTES: value })).toThrow(/FILES_QUOTA_BYTES/);
  });

  it('refuses a largest file the database could not record', () => {
    expect(() => storageSettings({ FILES_MAX_BYTES: '2147483648' })).toThrow(/FILES_MAX_BYTES/);
    expect(storageSettings({ FILES_QUOTA_BYTES: '5000000000' }).quotaBytes).toBe(5_000_000_000);
  });
});
