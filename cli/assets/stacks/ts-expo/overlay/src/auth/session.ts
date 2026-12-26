/** How a request to the API is sent. Sign-in adds who is calling; until the project has it (auth), nothing. */
export const authFetch: (url: string, init?: RequestInit) => Promise<Response> = (url, init) => fetch(url, init);
