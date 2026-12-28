import { resolve } from 'node:path';

export type StorageSettings = { dir: string; maxBytes: number; quotaBytes: number };

const MEGABYTE = 1024 * 1024;
// The largest value of the integer column the size of a file is kept in.
const MAX_SIZE = 2_147_483_647;

function bytes(env: Record<string, string | undefined>, name: string, fallback: number, max = Number.MAX_SAFE_INTEGER): number {
  const value = env[name] || String(fallback);
  if (!/^[1-9]\d{0,14}$/.test(value) || Number(value) > max) throw new Error(`${name} must be a number of bytes from 1 to ${max}`);
  return Number(value);
}

/** Read once, when the API starts: a wrong value stops it there. */
export function storageSettings(env: Record<string, string | undefined> = process.env): StorageSettings {
  return {
    // In a container FILES_DIR points at the volume; on your machine the files stay next to the app.
    dir: resolve(env.FILES_DIR || 'data/files'),
    maxBytes: bytes(env, 'FILES_MAX_BYTES', 10 * MEGABYTE, MAX_SIZE),
    quotaBytes: bytes(env, 'FILES_QUOTA_BYTES', 500 * MEGABYTE),
  };
}
