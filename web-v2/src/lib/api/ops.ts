// Ingest Tokens · Proxy Logs · Get URL for downloading proxy logs as a ZIP · Job concurrency · Get URL for downloading a proxy log blob · Jobs · Backup & Restore · Ingest Queue · Orphan Cleanup · Dev Snapshot (Dev Mode Only) · Search Status
// Ported from the old web's src/lib/api/client.ts.

import { ApiError, apiFetch, buildQueryString, request } from './client.js';
import type { MetadataResult } from './library.js';
import type { Book, IngestQueueListResponse, IngestTokenSummary, Job } from './types.js';

export async function getIngestTokens(): Promise<IngestTokenSummary[]> {
  return request('/api/v1/admin/ingest-tokens');
}

export async function createIngestToken(name?: string): Promise<{ token: string }> {
  return request('/api/v1/admin/ingest-tokens', {
    method: 'POST',
    body: name ? JSON.stringify({ name }) : undefined
  });
}

export async function createPlaybackToken(
  ttlHours?: number
): Promise<{ token: string; expires_at: string }> {
  return request('/api/v1/admin/playback/tokens', {
    method: 'POST',
    body: ttlHours ? JSON.stringify({ ttl_hours: ttlHours }) : undefined
  });
}

export async function revokePlaybackToken(token: string): Promise<void> {
  return request(`/api/v1/admin/playback/tokens/${token}`, {
    method: 'DELETE'
  });
}

export async function revokeIngestToken(tokenId: string): Promise<void> {
  return request(`/api/v1/admin/ingest-tokens/${tokenId}/revoke`, {
    method: 'POST'
  });
}

/** Only a revoked token can be deleted (409 otherwise). */
export async function deleteIngestToken(id: string): Promise<void> {
  return request(`/api/v1/admin/ingest-tokens/${id}`, { method: 'DELETE' });
}

export async function renameIngestToken(id: string, name: string): Promise<void> {
  return request(`/api/v1/admin/ingest-tokens/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ name })
  });
}

// Book management

export interface EntityRef {
  uuid: string;
  entity_type: string;
  name: string;
  source: string;
}

export interface ProxyLogEntry {
  id: string;
  device_id: string | null;
  request_method: string;
  request_path: string;
  request_query: string | null;
  request_headers: Record<string, string> | null;
  request_body: string | null;
  request_body_size: number;
  upstream_status: number | null;
  upstream_headers: Record<string, string> | null;
  upstream_body: string | null;
  upstream_body_size: number;
  response_status: number | null;
  response_headers: Record<string, string> | null;
  response_body: string | null;
  response_body_size: number;
  decision: string;
  upstream_url: string | null;
  upstream_duration_ms: number | null;
  total_duration_ms: number | null;
  severity: string;
  notes: string | null;
  created_at: string;
  has_request_blob: boolean;
  has_response_blob: boolean;
  entity_refs: EntityRef[];
  has_alert: boolean;
  alert_message: string | null;
}

export interface ProxyLogsResponse {
  logs: ProxyLogEntry[];
  total: number;
}

export interface ProxyLogsQuery {
  limit?: number;
  offset?: number;
  device_id?: string;
  severity?: string;
  path?: string;
  method?: string;
  has_alert?: boolean;
}

// Calendar

export function getProxyLogsExportUrl(includeBlobs: boolean = true): string {
  return `/api/v1/admin/proxy-logs/export?include_blobs=${includeBlobs}`;
}

// System Config

export interface JobConcurrencyItem {
  job_type: string;
  name: string;
  description: string;
  concurrency: number;
  is_default: boolean;
  default: number;
  resource_notes: string;
  resource_group: string;
  pending: number;
  running: number;
}

export interface JobConcurrencyResponse {
  jobs: JobConcurrencyItem[];
  restart_required: boolean;
}

export async function getJobConcurrency(): Promise<JobConcurrencyResponse> {
  return request('/api/v1/admin/jobs/concurrency');
}

/** `null` goes back to the job's default. */
export async function updateJobConcurrency(job_type: string, concurrency: number | null): Promise<void> {
  await request('/api/v1/admin/jobs/concurrency', {
    method: 'PUT',
    body: JSON.stringify({ job_type, concurrency })
  });
}

// Chat

export function getProxyLogBlobUrl(logId: string, blobType: 'request' | 'response'): string {
  return `/api/v1/admin/proxy-logs/${logId}/blob?blob_type=${blobType}`;
}

// Metadata Providers

export interface JobsResponse {
  jobs: Job[];
  total: number;
}

export interface JobsQuery {
  limit?: number;
  offset?: number;
  status?: string;
  job_type?: string;
  exclude_routine?: boolean;
}

export async function getJobs(query: JobsQuery = {}): Promise<JobsResponse> {
  return request(
    `/api/v1/admin/jobs${buildQueryString({
      limit: query.limit,
      offset: query.offset,
      status: query.status,
      job_type: query.job_type,
      exclude_routine: query.exclude_routine
    })}`
  );
}

export async function getJob(jobId: string): Promise<Job> {
  return request(`/api/v1/admin/jobs/${jobId}`);
}

export async function getRunningJobsCount(excludeRoutine = true): Promise<{ count: number }> {
  return request(
    `/api/v1/admin/jobs/running${buildQueryString({ exclude_routine: excludeRoutine })}`
  );
}

export async function deleteJob(jobId: string): Promise<{ deleted: boolean; message: string }> {
  return request(`/api/v1/admin/jobs/${jobId}`, { method: 'DELETE' });
}

export async function cancelJob(jobId: string): Promise<{ cancelled: boolean; message: string }> {
  return request(`/api/v1/admin/jobs/${jobId}/cancel`, { method: 'POST' });
}

export async function deleteCompletedJobs(): Promise<{ deleted: number; message: string }> {
  return request(`/api/v1/admin/jobs/completed`, { method: 'DELETE' });
}

// Backup & Restore

export function getBackupUrl(includeProxyBlobs: boolean = false): string {
  const params = includeProxyBlobs ? '?include_proxy_blobs=true' : '';
  return `/api/v1/admin/backup${params}`;
}

export interface RestoreStats {
  tables_restored: number;
  books_restored: number;
  files_restored: number;
}

export interface RestoreResult {
  success: boolean;
  message: string;
  stats: RestoreStats;
}

// Ingest Queue

export async function getIngestQueueItem(itemId: string): Promise<Book> {
  return request(`/api/v1/admin/ingest-queue/${itemId}`);
}

export type IngestScope = 'all_users' | 'user' | 'device';

/** device_ids wins over scope_type on the server: listing devices means device scope. */
export async function approveIngestItem(
  itemId: string,
  opts: { scope?: IngestScope; deviceIds?: string[] } = {}
): Promise<void> {
  return request(`/api/v1/admin/ingest-queue/${itemId}/approve`, {
    method: 'POST',
    body: JSON.stringify({
      scope_type: opts.scope,
      device_ids: opts.deviceIds?.length ? opts.deviceIds : undefined
    })
  });
}

export async function rejectIngestItem(itemId: string): Promise<void> {
  return request(`/api/v1/admin/ingest-queue/${itemId}/reject`, {
    method: 'POST'
  });
}

export async function restoreIngestQueueItem(itemId: string): Promise<void> {
  return request(`/api/v1/admin/ingest-queue/${itemId}/restore`, {
    method: 'POST'
  });
}

export async function uploadIngestCover(itemId: string, file: File): Promise<void> {
  const formData = new FormData();
  formData.append('cover', file);
  const response = await apiFetch(`/api/v1/admin/ingest-queue/${itemId}/cover`, {
    method: 'PUT',
    credentials: 'include',
    body: formData
  });
  if (!response.ok) throw await failure(response, 'Cover upload failed');
}

// Handlers answer with plain-text reasons ("avatar must be 256KB or smaller"); keep them.
export async function failure(response: Response, fallback: string): Promise<ApiError> {
  const text = (await response.text().catch(() => '')).trim();
  let message = text || fallback;
  try {
    const body = JSON.parse(text);
    message = body?.message ?? body?.error ?? message;
  } catch {
    // plain text body
  }
  return new ApiError(response.status, message);
}

export interface IngestQueueQuery {
  status?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export async function listIngestQueue(query: IngestQueueQuery = {}): Promise<IngestQueueListResponse> {
  return request(`/api/v1/admin/ingest-queue${buildQueryString({ ...query })}`);
}

export async function deleteIngestItem(itemId: string): Promise<void> {
  return request(`/api/v1/admin/ingest-queue/${itemId}`, { method: 'DELETE' });
}

export async function batchRejectIngestItems(ids: string[]): Promise<{ rejected_count: number }> {
  return request('/api/v1/admin/ingest-queue/batch-reject', {
    method: 'POST',
    body: JSON.stringify({ ids })
  });
}

export async function extractIngestMetadata(itemId: string): Promise<void> {
  await request(`/api/v1/admin/ingest-queue/${itemId}/extract-metadata`, { method: 'POST' });
}

export interface ApplyIngestMetadata {
  title?: string | null;
  authors?: { name: string; hardcover_id?: string }[];
  isbn?: string | null;
  description?: string | null;
  cover_url?: string | null;
  provider?: string | null;
  external_id?: string | null;
  series?: string | null;
  series_hardcover_id?: string | null;
  series_index?: number | null;
  page_count?: number | null;
  subjects?: string[];
  rating?: number | null;
  rating_count?: number | null;
}

export async function applyIngestMetadata(itemId: string, body: ApplyIngestMetadata): Promise<void> {
  await request(`/api/v1/admin/ingest-queue/${itemId}/apply-metadata`, {
    method: 'POST',
    body: JSON.stringify(body)
  });
}

export async function uploadIngestBook(file: File): Promise<void> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await apiFetch('/api/v1/admin/ingest-queue', { method: 'POST', body: formData });
  if (!response.ok) throw await failure(response, 'Upload failed');
}

export async function searchIngestMetadata(q: { title?: string; author?: string; isbn?: string }): Promise<MetadataResult[]> {
  const res = await request<{ results: MetadataResult[] }>(`/api/v1/admin/metadata/search${buildQueryString({ ...q })}`);
  return res.results;
}

export interface JobCounts {
  pending: number;
  running: number;
  completed: number;
  failed: number;
  retrying: number;
}

export async function getJobCounts(): Promise<JobCounts> {
  return request('/api/v1/admin/jobs/counts');
}

export async function retryJob(jobId: string): Promise<void> {
  await request(`/api/v1/admin/jobs/${jobId}/retry`, { method: 'POST' });
}

export async function restoreBackup(file: File): Promise<RestoreResult> {
  const response = await apiFetch(`/api/v1/admin/restore`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/gzip'
    },
    body: file
  });

  if (!response.ok) {
    let message = `Restore failed: ${response.status}`;
    try {
      const text = await response.text();
      if (text.trim()) {
        message = text.trim();
      }
    } catch {
      // Use default message
    }
    throw new ApiError(response.status, message);
  }

  return response.json();
}

// Orphan Cleanup

export async function triggerOrphanCleanup(): Promise<{ job_id: string }> {
  return request('/api/v1/admin/orphan-cleanup', { method: 'POST' });
}

// Sync Provider Settings

export interface DevSnapshotStatus {
  exists: boolean;
  size: number | null;
  created_at: string | null;
  dev_mode: boolean;
}

export interface DevSnapshotSaveResult {
  success: boolean;
  message: string;
  books_count: number;
  files_count: number;
}

export async function getDevSnapshotStatus(): Promise<DevSnapshotStatus> {
  return request('/api/v1/admin/dev/snapshot');
}

export async function saveDevSnapshot(): Promise<DevSnapshotSaveResult> {
  return request('/api/v1/admin/dev/snapshot/save', {
    method: 'POST'
  });
}

export async function deleteDevSnapshot(): Promise<{ success: boolean; message: string }> {
  return request('/api/v1/admin/dev/snapshot', {
    method: 'DELETE'
  });
}

export interface SearchBackendStatus {
  backend_type: string;
  connected: boolean;
  url: string;
  book_count: number | null;
  author_count: number | null;
  series_count: number | null;
  genre_count: number | null;
  embedded_document_count: number | null;
  movie_count?: number | null;
  tv_show_count?: number | null;
  tv_season_count?: number | null;
  tv_episode_count?: number | null;
  person_count?: number | null;
  error: string | null;
}

export interface TestConnectionRequest {
  url: string;
  master_key: string;
}

export interface TestConnectionResponse {
  success: boolean;
  message: string;
  version: string | null;
}

/**
 * Get search backend status
 */

export async function getSearchStatus(): Promise<SearchBackendStatus> {
  return request('/api/v1/admin/search/status');
}

/**
 * Test a MeiliSearch connection without affecting the running backend
 */

export async function testSearchConnection(
  params: TestConnectionRequest
): Promise<TestConnectionResponse> {
  return request('/api/v1/admin/search/test', {
    method: 'POST',
    body: JSON.stringify(params)
  });
}

// Downloads (Kobload proxy)

// Audiobook API

// Browsers seek a VBR mp3 by estimate and then report the requested time; the server
// serves mp3s in mp4 for this flag and leaves every other format as it is.
