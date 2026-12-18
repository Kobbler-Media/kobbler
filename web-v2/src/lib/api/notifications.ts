// Notifications · Notification Inbox (in-app)
// Ported from the old web's src/lib/api/client.ts.

import { request } from './client.js';
import type { UserNotification } from './types.js';

export interface NotificationTrigger {
  id: string;
  display_name: string;
  description: string;
}

export interface NotificationConfigField {
  key: string;
  label: string;
  field_type: 'string' | 'secret' | 'url' | 'number';
  required: boolean;
  description?: string;
  help_url?: string;
  default?: string;
}

export interface NotificationAgentType {
  id: string;
  display_name: string;
  description: string;
  supported_triggers: string[];
  config_fields: NotificationConfigField[];
}

export interface NotificationAgent {
  id: string;
  agent_type: string;
  name: string;
  enabled: boolean;
  config: Record<string, unknown>;
  triggers: string[];
  created_at: string;
  updated_at: string;
  display_name: string;
  description: string;
}

export interface CreateNotificationAgentRequest {
  agent_type: string;
  name: string;
  enabled?: boolean;
  config: Record<string, unknown>;
  triggers: string[];
}

export interface UpdateNotificationAgentRequest {
  name?: string;
  enabled?: boolean;
  config?: Record<string, unknown>;
  triggers?: string[];
}

export async function listNotificationTypes(): Promise<NotificationAgentType[]> {
  return request('/api/v1/admin/notifications/types');
}

export async function listNotificationAgents(): Promise<NotificationAgent[]> {
  return request('/api/v1/admin/notifications/agents');
}

export async function createNotificationAgent(
  input: CreateNotificationAgentRequest
): Promise<NotificationAgent> {
  return request('/api/v1/admin/notifications/agents', {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export async function updateNotificationAgent(
  id: string,
  input: UpdateNotificationAgentRequest
): Promise<NotificationAgent> {
  return request(`/api/v1/admin/notifications/agents/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
}

export async function deleteNotificationAgent(id: string): Promise<void> {
  return request(`/api/v1/admin/notifications/agents/${id}`, {
    method: 'DELETE'
  });
}

export async function testNotificationAgent(id: string): Promise<void> {
  return request(`/api/v1/admin/notifications/agents/${id}/test`, {
    method: 'POST'
  });
}

export async function getVapidKey(): Promise<string> {
  const data = await request<{ public_key: string }>(
    '/api/v1/admin/notifications/webpush/vapid-key'
  );
  return data.public_key;
}

export async function subscribeWebPush(subscription: {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent?: string;
}): Promise<void> {
  return request('/api/v1/admin/notifications/webpush/subscribe', {
    method: 'POST',
    body: JSON.stringify(subscription)
  });
}

export async function unsubscribeWebPush(endpoint: string): Promise<void> {
  return request('/api/v1/admin/notifications/webpush/subscribe', {
    method: 'DELETE',
    body: JSON.stringify({ endpoint })
  });
}

// Notification Inbox (in-app)



export interface NotificationInboxResponse {
  notifications: UserNotification[];
  total: number;
}

export async function getNotificationInbox(
  params: {
    limit?: number;
    offset?: number;
    unread_only?: boolean;
  } = {}
): Promise<NotificationInboxResponse> {
  const query = new URLSearchParams();
  if (params.limit != null) query.set('limit', String(params.limit));
  if (params.offset != null) query.set('offset', String(params.offset));
  if (params.unread_only) query.set('unread_only', 'true');
  const qs = query.toString();
  return request(`/api/v1/admin/notifications/inbox${qs ? `?${qs}` : ''}`);
}

export async function getUnreadNotificationCount(): Promise<number> {
  const data = await request<{ count: number }>('/api/v1/admin/notifications/inbox/unread-count');
  return data.count;
}

export async function markNotificationRead(id: string): Promise<void> {
  return request(`/api/v1/admin/notifications/inbox/${id}/read`, {
    method: 'PATCH'
  });
}

export async function markAllNotificationsRead(): Promise<void> {
  return request('/api/v1/admin/notifications/inbox/mark-all-read', {
    method: 'POST'
  });
}

export async function deleteNotification(id: string): Promise<void> {
  return request(`/api/v1/admin/notifications/inbox/${id}`, { method: 'DELETE' });
}

export async function deleteReadNotifications(): Promise<{ deleted: number }> {
  return request('/api/v1/admin/notifications/inbox/read', { method: 'DELETE' });
}

// Migration (Sonarr/Radarr import)
