import type { User } from '../../shared/types.ts';

async function request<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined && path === '/api/me' ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? 'Bir şeyler ters gitti.');
  return data as T;
}

export const api = {
  me: () => request<User>('/api/me'),
  register: (email: string, name: string, password: string) => request<User>('/api/register', { email, name, password }),
  login: (email: string, password: string) => request<User>('/api/login', { email, password }),
  logout: () => request<void>('/api/logout'),
  subscribe: () => request<User>('/api/subscribe'),
};
