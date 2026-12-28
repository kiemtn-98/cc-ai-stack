// Tells when the API says a list changed, while the app is on screen. A native app has no EventSource:
// the stream is read with the fetch of Expo.
import { fetch as streamingFetch } from 'expo/fetch';
import { AppState } from 'react-native';
import { authFetch, type Send } from '../auth/session';
import { API_URL } from '../config';

const GATHER_MS = 500;
/** Longer than the heartbeat of the server: after this much silence the connection is taken for dead. */
const SILENT_MS = 60_000;
const FIRST_WAIT_MS = 1_000;
const LONGEST_WAIT_MS = 30_000;

/** Runs "reload" when the list "topic" changed, and after every new connection. Returns what stops it. */
export function follow(topic: string, reload: () => Promise<unknown>): () => void {
  let stream: AbortController | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let gather: ReturnType<typeof setTimeout> | undefined;
  let wait = FIRST_WAIT_MS;
  let stopped = false;
  let dirty = false;
  let reading = false;

  // Several changes in a row are read once, and one read at a time: under steady changes a new one would otherwise
  // cancel the one before, and the list would never show.
  const changed = () => {
    dirty = true;
    if (reading || stopped) return;
    gather ??= setTimeout(async () => {
      gather = undefined;
      dirty = false;
      reading = true;
      await reload().catch(() => undefined);
      reading = false;
      if (dirty) changed();
    }, GATHER_MS);
  };

  const listen = async (current: AbortController) => {
    let silent: ReturnType<typeof setTimeout> | undefined;
    const alive = () => {
      clearTimeout(silent);
      silent = setTimeout(() => current.abort(), SILENT_MS);
    };
    try {
      alive();
      // Signed like every request; an expired sign-in is renewed here, after the server has ended the stream.
      const response = await authFetch(`${API_URL}/api/events`, { signal: current.signal }, streamingFetch as unknown as Send);
      const reader = response.ok ? response.body?.getReader() : undefined;
      if (!reader) return;
      wait = FIRST_WAIT_MS;
      // What changed while the app was not listening is unknown.
      changed();
      let rest = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        alive();
        // The lines name a list of the API and nothing else: plain ASCII, one byte per character.
        const lines = (rest + String.fromCharCode(...(value ?? []))).split('\n');
        rest = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === topic || data === '*') changed();
        }
      }
    } catch {
      // No network, or closed here: the same as a stream that ended.
    } finally {
      clearTimeout(silent);
    }
  };

  const open = () => {
    const current = new AbortController();
    stream = current;
    void listen(current).then(() => {
      // Closed on purpose: another one may be open already.
      if (stream !== current || stopped) return;
      retry = setTimeout(
        () => {
          // Read also while the stream is refused, as with too many of them open: the list stays fresh by itself.
          changed();
          open();
        },
        wait / 2 + (Math.random() * wait) / 2,
      );
      wait = Math.min(wait * 2, LONGEST_WAIT_MS);
    });
  };

  const close = () => {
    clearTimeout(retry);
    const current = stream;
    stream = undefined;
    current?.abort();
  };

  // A phone stops the app in the background: the stream is closed then and opened again on return.
  const state = AppState.addEventListener('change', (next) => {
    if (next === 'background') close();
    else if (next === 'active' && !stream) {
      // The phone has been away: read now, and do not wait as long as after the last failure.
      wait = FIRST_WAIT_MS;
      changed();
      open();
    }
  });
  open();

  return () => {
    stopped = true;
    clearTimeout(gather);
    close();
    state.remove();
  };
}
