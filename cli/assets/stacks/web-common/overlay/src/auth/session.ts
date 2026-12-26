/** Called when the API answers 401. True means the session was renewed and the request is worth sending again. */
export const renewSession: (path: string) => Promise<boolean> = async () => false;
