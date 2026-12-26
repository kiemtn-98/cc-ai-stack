// Sends an unexpected error to the monitoring tool. Empty until one is chosen (infra.observability).
export const reportError: (error: unknown, requestId: string | undefined) => void = () => {};
