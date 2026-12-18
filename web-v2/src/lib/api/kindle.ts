// Kindle
// Ported from the old web's src/lib/api/client.ts.

import { request } from './client.js';

export interface KindleTarget {
  id: string;
  device_serial: string;
  device_name: string | null;
  enabled: boolean;
}

export interface KindleAccount {
  connected: boolean;
  account_id: string | null;
  targets: KindleTarget[];
}

export interface KindleDelivery {
  id: string;
  target_id: string;
  device_name: string | null;
  delivered_at: string;
}

export async function getKindleOAuthUrl(): Promise<{ url: string }> {
  return request('/api/v1/admin/kindle/oauth-url');
}

export async function completeKindleOAuth(
  redirectUrl: string,
  deviceId?: string
): Promise<{ account_id: string }> {
  return request('/api/v1/admin/kindle/oauth-complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ redirect_url: redirectUrl, device_id: deviceId })
  });
}

export async function getKindleAccount(): Promise<KindleAccount> {
  return request('/api/v1/admin/kindle/account');
}

export async function disconnectKindle(): Promise<void> {
  return request('/api/v1/admin/kindle/account', { method: 'DELETE' });
}

export async function refreshKindleDevices(
  deviceId?: string
): Promise<{ targets: KindleTarget[] }> {
  return request('/api/v1/admin/kindle/refresh-devices', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ device_id: deviceId })
  });
}

export async function updateKindleTarget(targetId: string, enabled: boolean): Promise<void> {
  return request(`/api/v1/admin/kindle/targets/${targetId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled })
  });
}

export async function sendToKindle(
  bookId: string,
  targetId: string,
  force = false
): Promise<{ job_id: string }> {
  return request(`/api/v1/admin/books/${bookId}/kindle`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target_id: targetId, force })
  });
}

export async function getBookKindleDeliveries(
  bookId: string
): Promise<{ deliveries: KindleDelivery[] }> {
  return request(`/api/v1/admin/books/${bookId}/kindle/deliveries`);
}

// Video Metadata Providers
