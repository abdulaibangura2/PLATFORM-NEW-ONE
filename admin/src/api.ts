import { create } from 'zustand';

const env = (import.meta as ImportMeta & { env: Record<string, string | undefined> }).env;
export const API_URL = (env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');
export type CurrentUser = { user_id: string; name: string; email: string; role: string; seller_status: string; is_admin: boolean; profilePhoto?: string };
export const useAdminSession = create<{ token: string; user: CurrentUser | null }>(() => ({ token: '', user: null }));

export async function api<T = any>(path: string, options: RequestInit = {}, token = useAdminSession.getState().token): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options, signal: options.signal || AbortSignal.timeout(45000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers }
  });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && token === useAdminSession.getState().token) useAdminSession.setState({ token: '', user: null });
    throw new Error(data.error || 'Request failed. Please try again.');
  }
  return data;
}

export async function finishAdminLogin(token: string, profilePhoto?: string) {
  const user = await api<CurrentUser>('/me', {}, token);
  if (!user.is_admin) {
    await api('/auth/logout', { method: 'POST', body: '{}' }, token).catch(() => {});
    throw new Error('This account does not have administrator access.');
  }
  // Keep credentials in memory, never in localStorage or the compiled frontend.
  useAdminSession.setState({ token, user: { ...user, profilePhoto: profilePhoto || user.profilePhoto } });
  return user;
}
