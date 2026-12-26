import { api } from '../lib/api';

export type User = { id: number; email: string };
export type Credentials = { email: string; password: string };

const post = <T>(path: string, body?: object) =>
  api<T>(`/auth/${path}`, {
    method: 'POST',
    ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });

export const currentUser = () => api<User>('/auth/me');
export const signIn = (credentials: Credentials) => post<User>('login', credentials);
export const createAccount = (credentials: Credentials) => post<User>('register', credentials);
export const signOut = () => post<void>('logout');
