// The one way the app calls the API. Same origin: the dev server and the production server both proxy /api to it.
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

// Only the shapes an API answers with: anything else, such as the HTML page of a proxy, is never shown.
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

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const limit = AbortSignal.timeout(TIMEOUT_MS);
  // A caller that can cancel, such as a query, keeps the time limit too.
  const signal = init.signal ? AbortSignal.any([init.signal, limit]) : limit;
  let response: Response;
  let text: string;
  try {
    response = await fetch(`/api${path}`, { ...init, signal });
    text = await response.text();
  } catch (error) {
    // The caller gave up: that is not a failure of the server.
    if (init.signal?.aborted) throw error;
    // By name: a DOMException is not an Error everywhere.
    const timedOut = (error as { name?: unknown } | null)?.name === 'TimeoutError';
    throw new ApiError(0, timedOut ? 'The server took too long to answer.' : 'Could not reach the server.');
  }

  // Once the app has sign-in, a 401 is handled here and nowhere else.
  if (!response.ok) throw new ApiError(response.status, serverMessage(parse(text)) ?? `Request failed (${response.status})`);
  // 204 and other empty answers.
  if (!text) return undefined as T;
  const data = parse(text);
  if (data === undefined) throw new ApiError(response.status, `Unexpected answer (${response.status})`);
  return data as T;
}
