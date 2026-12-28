// Files of the signed-in account. A file goes up and comes down as raw bytes, without the time limit of "api".
import { renewSession } from '../auth/session';
import { api, ApiError } from '../lib/api';

export type StoredFile = { id: number; name: string; type: string; size: number; createdAt: string };

export type FilePage = { items: StoredFile[]; nextCursor: string | null };

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
    if (response.status === 401 && (await renewSession(path))) response = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0, 'Could not reach the server.');
  }
  if (!response.ok) throw new ApiError(response.status, `Request failed (${response.status})`);
  return response;
}

export const listFiles = (cursor?: string) =>
  api<FilePage>(cursor ? `/files?cursor=${encodeURIComponent(cursor)}` : '/files');

export const uploadFile = async (file: File): Promise<void> => {
  await send(`/files?name=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: file,
  });
};

export const downloadFile = async (id: number): Promise<Blob> => (await send(`/files/${id}/content`)).blob();

export const deleteFile = (id: number) => api<void>(`/files/${id}`, { method: 'DELETE' });
