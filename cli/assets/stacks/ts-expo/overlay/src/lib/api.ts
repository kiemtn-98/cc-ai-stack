// The one way the app calls the API. A native app has no origin of its own, so the address is absolute.
import { authFetch } from '../auth/session';
import { API_URL } from '../config';

const TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  /** HTTP status; 0 when there was no response. */
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

// Only the shapes an API answers with: anything else, such as the HTML page of a proxy, is left out.
function serverMessage(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { message, detail, error } = body as Record<string, unknown>;
  for (const value of [message, detail, error]) {
    const entries: unknown[] = Array.isArray(value) ? value : [value];
    const text = entries
      .map((entry) => (typeof entry === 'object' && entry !== null ? (entry as { msg?: unknown }).msg : entry))
      .filter((entry) => typeof entry === 'string')
      .join(' ');
    if (text) return text;
  }
  return undefined;
}

export async function api<T>(path: string, init?: Omit<RequestInit, 'signal'>): Promise<T> {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), TIMEOUT_MS);
  // Also while sign-in renews the token first, which the signal of this request does not stop.
  const expired = new Promise<never>((_, reject) => limit.signal.addEventListener('abort', () => reject(new Error('expired'))));
  let response: Response;
  let text: string;
  try {
    response = await Promise.race([authFetch(`${API_URL}/api${path}`, { ...init, signal: limit.signal }), expired]);
    text = await Promise.race([response.text(), expired]);
  } catch {
    throw new ApiError(0, limit.signal.aborted ? 'The server took too long to answer.' : 'Could not reach the server.');
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new ApiError(response.status, serverMessage(parse(text)) ?? `Request failed (${response.status})`);
  // 204 and other empty answers.
  if (!text) return undefined as T;
  const data = parse(text);
  if (data === undefined) throw new ApiError(response.status, `Unexpected answer (${response.status})`);
  return data as T;
}
