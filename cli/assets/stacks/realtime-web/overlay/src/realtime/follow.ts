// The server only says which list changed; the list is then read again through the REST API, which renews an
// expired sign-in by itself. Nothing is lost when an event is missed: connecting again reads the list once.
const GATHER_MS = 500;
const FIRST_RETRY_MS = 1000;
const LAST_RETRY_MS = 30_000;

/** Calls "reload" when the list "topic" changed. Returns how to stop. */
export function follow(topic: string, reload: () => Promise<unknown>): () => void {
  // Rendering on the server has no EventSource.
  if (typeof EventSource === 'undefined') return () => undefined;
  let source: EventSource;
  let gather: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let wait = FIRST_RETRY_MS;
  let stopped = false;

  // Several changes in a row are read once.
  const changed = () => {
    gather ??= setTimeout(() => {
      gather = undefined;
      void reload();
    }, GATHER_MS);
  };
  const open = () => {
    source = new EventSource('/api/events');
    source.onopen = () => {
      wait = FIRST_RETRY_MS;
      // Something may have changed between the first read and now.
      changed();
    };
    source.onmessage = ({ data }) => {
      if (data === topic || data === '*') changed();
    };
    source.onerror = () => {
      // By itself the browser gives up on a refusal, and never says which one.
      source.close();
      // Spread out, so that the clients of a restarted server do not all come back at once.
      retry = setTimeout(async () => {
        await reload().catch(() => undefined);
        if (!stopped) open();
      }, wait * (0.5 + Math.random() / 2));
      wait = Math.min(wait * 2, LAST_RETRY_MS);
    };
  };
  open();

  return () => {
    stopped = true;
    clearTimeout(gather);
    clearTimeout(retry);
    source.close();
  };
}
