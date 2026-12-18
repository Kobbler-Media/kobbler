// Calendar · Dashboard
// Ported from the old web's src/lib/api/client.ts.

import { buildQueryString, request } from './client.js';
import type { CalendarItem, DashboardResponse } from './types.js';
import type { ProxyLogsQuery, ProxyLogsResponse } from './ops.js';

export async function getCalendar(from: string, to: string): Promise<CalendarItem[]> {
  const res: { items: CalendarItem[] } = await request(
    `/api/v1/admin/calendar${buildQueryString({ from, to })}`
  );
  return res.items;
}

// Dashboard

export async function getDashboard(): Promise<DashboardResponse> {
  return request('/api/v1/admin/dashboard');
}

export async function getProxyLogs(query: ProxyLogsQuery = {}): Promise<ProxyLogsResponse> {
  return request(
    `/api/v1/admin/proxy-logs${buildQueryString({
      limit: query.limit,
      offset: query.offset,
      device_id: query.device_id,
      severity: query.severity,
      path: query.path,
      method: query.method,
      has_alert: query.has_alert
    })}`
  );
}

export async function clearProxyLogs(): Promise<{ deleted: number }> {
  return request('/api/v1/admin/proxy-logs', { method: 'DELETE' });
}

export async function clearMetadataCache(): Promise<{ deleted: number }> {
  return request('/api/v1/admin/metadata-cache', { method: 'DELETE' });
}

export async function triggerLibraryCleanup(): Promise<{ job_id: string }> {
  return request('/api/v1/admin/library-cleanup', { method: 'POST' });
}

export async function triggerMetadataWriteAll(): Promise<{ message: string; count: number }> {
  return request('/api/v1/admin/metadata-write-all', { method: 'POST' });
}

// Get URL for downloading proxy logs as a ZIP

// Library Search and Download
