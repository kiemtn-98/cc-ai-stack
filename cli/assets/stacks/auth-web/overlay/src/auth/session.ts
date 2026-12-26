// Keeps the user signed in. The tokens are cookies that scripts cannot read; this only asks for new ones.
// It calls "fetch" itself: "lib/api" uses this file.
const TIMEOUT_MS = 15_000;

const listeners = new Set<() => void>();

/** Runs "listener" when the session is over and only a new sign-in helps. */
export function onSessionEnd(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const send = (path: string, method = 'GET') => fetch(`/api${path}`, { method, signal: AbortSignal.timeout(TIMEOUT_MS) });

async function renew(): Promise<boolean> {
  // Another tab may have renewed while this one waited its turn: sending the old refresh token again would end the session.
  if ((await send('/auth/me')).ok) return true;
  const response = await send('/auth/refresh', 'POST');
  if (response.status === 401) listeners.forEach((listener) => listener());
  return response.ok;
}

// One tab at a time. Browsers only offer locks over HTTPS and on localhost.
const inTurn = async (work: () => Promise<boolean>): Promise<boolean> =>
  globalThis.navigator?.locks ? await globalThis.navigator.locks.request('auth-refresh', work) : work();

let pending: Promise<boolean> | undefined;

/** Called when the API answers 401. True means the session was renewed and the request is worth sending again. */
export function renewSession(path: string): Promise<boolean> {
  // A wrong password is a 401 too. "/auth/me" is how a reload finds out that the access token has expired.
  if (path.startsWith('/auth/') && path !== '/auth/me') return Promise.resolve(false);
  // Requests that fail together share one renewal.
  pending ??= inTurn(renew)
    .catch(() => false)
    .finally(() => {
      pending = undefined;
    });
  return pending;
}
