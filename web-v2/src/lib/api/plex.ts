import { ApiError, optionalString, request } from './client.js';
import { notifyUnauthorized } from './config.js';

export type PlexHomeUser = {
  id: number;
  title: string;
  admin: boolean;
  protected: boolean;
};

export type PlexLink = {
  user_id: string;
  plex_user_id: number;
  plex_account_id: number;
  plex_title: string;
  last_synced_at: string | null;
  last_error: string | null;
};

export type PlexStatus = {
  server: { base_url: string; machine_id: string; webhook_path: string } | null;
  links: PlexLink[];
  plex_users: PlexHomeUser[];
  plex_users_error?: string | null;
};

// The API answers a token or PIN that Plex refused with 401 and a JSON error
// (routes/admin/plex.rs plex_error). Through request() that 401 would sign the
// admin out, so only a 401 without that body counts as a lost session here.
async function plexPut<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const text = await res.text().catch(() => '');
  let json: { error?: unknown } | undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  if (res.ok) return json as T;
  const message = optionalString(json?.error);
  if (res.status === 401 && !message) notifyUnauthorized(path);
  throw new ApiError(res.status, message ?? optionalString(text) ?? `Request failed: ${res.status}`);
}

export async function getPlexStatus(): Promise<PlexStatus> {
  return request('/api/v1/admin/plex');
}
export async function connectPlexServer(base_url: string, token: string): Promise<PlexStatus> {
  return plexPut('/api/v1/admin/plex/server', { base_url, token });
}
export async function disconnectPlexServer(): Promise<void> {
  return request('/api/v1/admin/plex/server', { method: 'DELETE' });
}
export async function linkPlexUser(userId: string, plexUserId: number, pin?: string): Promise<PlexStatus> {
  return plexPut(`/api/v1/admin/plex/links/${userId}`, { plex_user_id: plexUserId, pin: pin || undefined });
}
export async function unlinkPlexUser(userId: string): Promise<void> {
  return request(`/api/v1/admin/plex/links/${userId}`, { method: 'DELETE' });
}
export async function syncPlex(): Promise<void> {
  return request('/api/v1/admin/plex/sync', { method: 'POST' });
}
