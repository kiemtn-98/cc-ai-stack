// What a file may be, decided by its first bytes: the name and the type the client sends are only claims.
const SIGNATURES: [string, (head: Buffer) => boolean][] = [
  ['image/png', (head) => head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['image/jpeg', (head) => head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff],
  ['image/webp', (head) => head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP'],
  ['application/pdf', (head) => head.toString('latin1', 0, 5) === '%PDF-'],
];

/** How many bytes "typeOf" looks at. */
export const HEAD_BYTES = 12;

export const typeOf = (head: Buffer): string | undefined => SIGNATURES.find(([, matches]) => matches(head))?.[0];

// Control characters, and the ones that make a name read backwards ("gnp.exe").
const HIDDEN = /[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;

/** The name to show and to offer at download. It is never used as a path: files are stored under a random key. */
export function cleanName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = value.replace(HIDDEN, '').replace(/[/\\]/g, '_').trim();
  return name && name !== '.' && name !== '..' && name.length <= 255 ? name : undefined;
}

/** "attachment" with the name in both forms of RFC 6266: the plain one is for clients that know no other. */
export function attachment(name: string): string {
  const plain = name.replace(/[^\x20-\x7e]|["\\%]/g, '_');
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${plain}"; filename*=UTF-8''${encoded}`;
}
