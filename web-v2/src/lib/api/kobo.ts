// Devices · Device Activity (for sidebar display) · Device Books (per-device entitlements) · Book Devices (per-book entitlements - inverse of Device Books) · List admin devices (different from library devices endpoint)
// Ported from the old web's src/lib/api/client.ts.

import { request } from './client.js';
import type { DeviceActivity, DeviceSummary } from './types.js';

/** The library list carries only these fields; the full rows come from getAdminDevices. */
export type DeviceRef = Pick<DeviceSummary, 'id' | 'name' | 'user_id'>;

export async function getDevices(): Promise<DeviceRef[]> {
  return request('/api/v1/library/devices');
}

export async function createDevice(
  userId: string,
  name?: string,
  deviceType?: string
): Promise<{
  device_id: string;
  device_token: string;
  sync_url: string;
}> {
  return request('/api/v1/admin/devices', {
    method: 'POST',
    body: JSON.stringify({
      user_id: userId,
      name: name || undefined,
      device_type: deviceType || undefined
    })
  });
}

export async function rotateDeviceToken(deviceId: string): Promise<{
  device_id: string;
  device_token: string;
  sync_url: string;
}> {
  return request(`/api/v1/admin/devices/${deviceId}/token`, {
    method: 'POST'
  });
}

export async function resyncDevice(deviceId: string): Promise<void> {
  return request(`/api/v1/admin/devices/${deviceId}/resync`, {
    method: 'POST'
  });
}

export async function updateDevice(
  deviceId: string,
  updates: { name?: string; kobo_api_url?: string; auto_sync_new_books?: boolean }
): Promise<void> {
  return request(`/api/v1/admin/devices/${deviceId}`, {
    method: 'PATCH',
    body: JSON.stringify(updates)
  });
}

export async function deleteDevice(deviceId: string): Promise<void> {
  return request(`/api/v1/admin/devices/${deviceId}`, {
    method: 'DELETE'
  });
}

// Device Activity (for sidebar display)

export async function getDeviceActivity(deviceId: string): Promise<DeviceActivity> {
  return request(`/api/v1/admin/devices/${deviceId}/activity`);
}

// Device Books (per-device entitlements)

export interface DeviceBookSummary {
  book_id: string;
  title: string;
  author_sort: string | null;
}

export async function getDeviceBooks(deviceId: string): Promise<DeviceBookSummary[]> {
  return request(`/api/v1/admin/devices/${deviceId}/books`);
}

export async function addDeviceBooks(
  deviceId: string,
  bookIds: string[]
): Promise<{ added: number }> {
  return request(`/api/v1/admin/devices/${deviceId}/books`, {
    method: 'POST',
    body: JSON.stringify({ book_ids: bookIds })
  });
}

// Book Devices (per-book entitlements - inverse of Device Books)

export interface BookDeviceStatus {
  device_id: string;
  device_name: string | null;
  device_type: 'kobo' | 'kindle' | 'generic';
  entitled: boolean;
  is_removed: boolean;
}

export interface BookDevicesResponse {
  devices: BookDeviceStatus[];
  all_users_entitled: boolean;
}

export async function getBookDevices(bookId: string): Promise<BookDevicesResponse> {
  return request(`/api/v1/admin/books/${bookId}/devices`);
}

export async function addBookDevice(bookId: string, deviceId: string): Promise<void> {
  return request(`/api/v1/admin/books/${bookId}/devices/${deviceId}`, {
    method: 'POST'
  });
}

export async function removeBookDevice(bookId: string, deviceId: string): Promise<void> {
  return request(`/api/v1/admin/books/${bookId}/devices/${deviceId}`, {
    method: 'DELETE'
  });
}

export async function addBookAllDevices(bookId: string): Promise<void> {
  return request(`/api/v1/admin/books/${bookId}/devices/all`, {
    method: 'POST'
  });
}

// Chat Identities

export async function getAdminDevices(): Promise<DeviceSummary[]> {
  return request('/api/v1/admin/devices');
}

// Proxy Logs
