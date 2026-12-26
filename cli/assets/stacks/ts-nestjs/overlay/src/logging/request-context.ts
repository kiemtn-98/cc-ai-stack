import { AsyncLocalStorage } from 'node:async_hooks';

// What belongs to the request being handled. Every log line written during it carries the id.
export const requestContext = new AsyncLocalStorage<{ requestId: string }>();

export const currentRequestId = (): string | undefined => requestContext.getStore()?.requestId;
