// Users
// Ported from the old web's src/lib/api/client.ts.

import { apiFetch, request } from './client.js';
import { failure } from './ops.js';
import type { ChatNotificationPrefs, ChatNotificationPrefsUpdate, UserSummary } from './types.js';

export async function getUsers(): Promise<UserSummary[]> {
  return request('/api/v1/admin/users');
}

export async function createUser(
  email: string,
  password: string,
  role: string = 'viewer',
  display_name?: string,
  is_kids: boolean = false
): Promise<{ user_id: string }> {
  return request('/api/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify({ email, password, role, display_name, is_kids })
  });
}

export async function updateUser(
  userId: string,
  data: {
    email?: string;
    password?: string;
    role?: string;
    display_name?: string;
    timezone?: string;
    is_kids?: boolean;
  }
): Promise<{ user_id: string; email: string; role: string }> {
  return request(`/api/v1/admin/users/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}

// Empty string clears it, putting the user back on the server's clock.

export async function updateMyTimezone(timezone: string): Promise<void> {
  return request('/api/v1/admin/me/timezone', {
    method: 'PUT',
    body: JSON.stringify({ timezone })
  });
}

export async function getMyNotificationPrefs(): Promise<ChatNotificationPrefs> {
  return request('/api/v1/admin/me/notification-prefs');
}

// One PUT per change, and the response is the whole new state: the server owns
// what a mute or a trigger flip implies, exactly as it does for the chat bot.

export async function updateMyNotificationPrefs(
  update: ChatNotificationPrefsUpdate
): Promise<ChatNotificationPrefs> {
  return request('/api/v1/admin/me/notification-prefs', {
    method: 'PUT',
    body: JSON.stringify(update)
  });
}

export async function deleteUser(userId: string): Promise<void> {
  return request(`/api/v1/admin/users/${userId}`, {
    method: 'DELETE'
  });
}

// Linked sessions (auth tokens)

// Plain fetch, not apiFetch: a wrong current password is a 401 here, and
// apiFetch treats every 401 as the session having ended.
export async function changeMyPassword(currentPassword: string, newPassword: string): Promise<void> {
  const response = await fetch('/api/v1/admin/me/password', {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword })
  });
  if (!response.ok) throw await failure(response, 'Could not change the password');
}

// Empty clears it, so the account menu falls back to the email.
export async function updateMyDisplayName(displayName: string): Promise<void> {
  return request('/api/v1/admin/me/display-name', {
    method: 'PUT',
    body: JSON.stringify({ display_name: displayName })
  });
}

export async function uploadMyAvatar(image: Blob): Promise<void> {
  const response = await apiFetch('/api/v1/admin/me/avatar', {
    method: 'PUT',
    headers: { 'Content-Type': image.type || 'image/jpeg' },
    body: image
  });
  if (!response.ok) throw await failure(response, 'Avatar upload failed');
}

export async function deleteMyAvatar(): Promise<void> {
  return request('/api/v1/admin/me/avatar', { method: 'DELETE' });
}

export async function setMyProfilePin(pin: string): Promise<void> {
  return request('/api/v1/admin/me/profile-pin', { method: 'PUT', body: JSON.stringify({ pin }) });
}

export async function clearMyProfilePin(): Promise<void> {
  return request('/api/v1/admin/me/profile-pin', { method: 'DELETE' });
}

/** Links an app showing a pairing code to this account. */
export async function linkAppWithPin(pin: string, apiUrl: string): Promise<void> {
  return request('/api/v1/admin/pin-login', {
    method: 'POST',
    body: JSON.stringify({ pin, api_url: apiUrl })
  });
}
