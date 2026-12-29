/** How a request to the API is sent. Sign-in adds who is calling; until the project has it (auth), nothing. */
/** What sends a request: "fetch", or one that can read the answer while it arrives. */
export type Send = (url: string, init?: RequestInit) => Promise<Response>;

export const authFetch: (url: string, init?: RequestInit, send?: Send) => Promise<Response> = (url, init, send = fetch) => send(url, init);
