// Filesystem Browsing · Media Roots
// Ported from the old web's src/lib/api/client.ts.

import { buildQueryString, request } from './client.js';
import type { EntityGroupsResponse, FileListLiteResponse, MediaRoot, MediaRootFile, NasHealthSnapshot, StatusCountsResponse, VisionHealthSnapshot } from './types.js';

export type DirectoryEntry = {
  name: string;
  path: string;
};

export type BrowseResponse = {
  current_path: string;
  parent_path: string | null;
  directories: DirectoryEntry[];
};

export async function browseDirectories(path?: string): Promise<BrowseResponse> {
  const params = path ? `?path=${encodeURIComponent(path)}` : '';
  return request(`/api/v1/admin/filesystem/browse${params}`);
}

export type DetectMediaTypeResponse = {
  suggested_type: 'tv' | 'movie' | 'book' | 'audiobook' | null;
  confidence: 'high' | 'low' | null;
  counts: { book: number; video: number; audio: number; subtitle: number };
  files_sampled: number;
};

export async function detectMediaType(path: string): Promise<DetectMediaTypeResponse> {
  return request(`/api/v1/admin/filesystem/detect-media-type?path=${encodeURIComponent(path)}`);
}

// Media Roots

export async function listMediaRoots(): Promise<MediaRoot[]> {
  return request('/api/v1/admin/media-roots');
}

export async function getNasHealth(): Promise<import('./types.js').NasHealthSnapshot> {
  return request('/api/v1/admin/system/nas-health');
}

export async function getVisionHealth(): Promise<import('./types.js').VisionHealthSnapshot> {
  return request('/api/v1/admin/system/vision-health');
}

export async function createMediaRoot(data: {
  path: string;
  name?: string;
  media_type: string;
  auto_add?: boolean;
  naming_template?: string | null;
  write_sidecars?: boolean;
  write_images?: boolean;
  is_default?: boolean;
}): Promise<MediaRoot> {
  return request('/api/v1/admin/media-roots', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function getMediaRoot(id: string): Promise<MediaRoot> {
  return request(`/api/v1/admin/media-roots/${id}`);
}

export async function updateMediaRoot(
  id: string,
  data: {
    path?: string;
    name?: string;
    enabled?: boolean;
    auto_add?: boolean;
    naming_template?: string | null;
    write_sidecars?: boolean;
    write_images?: boolean;
    is_default?: boolean;
    max_concurrent_io?: number;
    /**
     * Per-root scan interval override. Sentinel: `0` means "clear override and
     * use the global default"; a positive number sets the override; omit the
     * field to leave it untouched.
     */
    scan_interval_seconds?: number;
  }
): Promise<MediaRoot> {
  return request(`/api/v1/admin/media-roots/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  });
}

export async function setDefaultMediaRoot(id: string): Promise<void> {
  return request(`/api/v1/admin/media-roots/${id}/set-default`, { method: 'POST' });
}

export async function deleteMediaRoot(id: string): Promise<void> {
  return request(`/api/v1/admin/media-roots/${id}`, { method: 'DELETE' });
}

export async function triggerMediaRootScan(id: string): Promise<{ job_id: string }> {
  return request(`/api/v1/admin/media-roots/${id}/scan`, { method: 'POST' });
}

export async function triggerSidecarRewrite(): Promise<{ job_id: string; message: string }> {
  return request('/api/v1/admin/media-roots/sidecar-rewrite', { method: 'POST' });
}

export async function triggerWriteSidecars(id: string): Promise<{ job_id: string }> {
  return request(`/api/v1/admin/media-roots/${id}/write-sidecars`, { method: 'POST' });
}

export async function triggerWriteImages(id: string): Promise<{ job_id: string }> {
  return request(`/api/v1/admin/media-roots/${id}/write-images`, { method: 'POST' });
}

export async function getMediaRootFile(fileId: string): Promise<MediaRootFile> {
  return request(`/api/v1/admin/media-roots/files/${fileId}`);
}

export async function listMediaRootFilesLite(
  id: string,
  options?: {
    status?: string;
    group_key?: string;
    season?: number;
    directory?: string;
    limit?: number;
    offset?: number;
  }
): Promise<import('./types.js').FileListLiteResponse> {
  const qs = buildQueryString({ ...options, lite: true });
  // buildQueryString strips empty strings, but directory='' is meaningful (root-level only).
  // Append it manually if directory was explicitly provided.
  if (options?.directory !== undefined) {
    const sep = qs ? '&' : '?';
    const dirParam = `directory=${encodeURIComponent(options.directory)}`;
    if (!qs.includes('directory=')) {
      return request(`/api/v1/admin/media-roots/${id}/files${qs}${sep}${dirParam}`);
    }
  }
  return request(`/api/v1/admin/media-roots/${id}/files${qs}`);
}

export async function listMediaRootDirectories(
  id: string,
  parent?: string
): Promise<import('./types.js').DirectoryEntry[]> {
  const params = parent ? `?parent=${encodeURIComponent(parent)}` : '';
  return request(`/api/v1/admin/media-roots/${id}/directories${params}`);
}

export async function listStatusCounts(
  rootId: string
): Promise<import('./types.js').StatusCountsResponse> {
  return request(`/api/v1/admin/media-roots/${rootId}/status-counts`);
}

export async function triggerMediaRootReorganize(
  id: string,
  dryRun = false,
  includeUnconfirmed = false
): Promise<{ job_id: string }> {
  return request(`/api/v1/admin/media-roots/${id}/reorganize`, {
    method: 'POST',
    body: JSON.stringify({ dry_run: dryRun, include_unconfirmed: includeUnconfirmed })
  });
}

/** Beyond the picked provider's own id: the same title's ids on other providers, and its art and authors. */
export interface CandidateExtras {
  identifiers?: Record<string, string>;
  authors?: string[];
  poster_url?: string | null;
  cover_url?: string | null;
}

export type ManualCandidate = { provider: string; provider_id: string; title: string; year?: number | string | null } & CandidateExtras;

export async function resolveMediaRootFileMatch(
  fileId: string,
  data: ManualCandidate
): Promise<{ status: string }> {
  return request(`/api/v1/admin/media-roots/files/${fileId}/match`, {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function addMediaRootFileToLibrary(fileId: string): Promise<{ status: string }> {
  return request(`/api/v1/admin/media-roots/files/${fileId}/add`, { method: 'POST' });
}

export async function ignoreMediaRootFile(fileId: string): Promise<void> {
  return request(`/api/v1/admin/media-roots/files/${fileId}/ignore`, { method: 'POST' });
}

export async function rematchMediaRootFile(fileId: string): Promise<void> {
  return request(`/api/v1/admin/media-roots/files/${fileId}/rematch`, { method: 'POST' });
}

export async function bulkResolveMediaRootFiles(fileIds: string[]): Promise<{ job_id: string }> {
  return request('/api/v1/admin/media-roots/files/bulk-resolve', {
    method: 'POST',
    body: JSON.stringify({ file_ids: fileIds })
  });
}

export async function bulkManualResolveMediaRootFiles(
  fileIds: string[],
  candidate: ManualCandidate
): Promise<{ job_id: string }> {
  return request('/api/v1/admin/media-roots/files/bulk-manual-resolve', {
    method: 'POST',
    body: JSON.stringify({ file_ids: fileIds, ...candidate })
  });
}

export async function matchMediaRootToLibrary(
  rootId: string
): Promise<{ job_id: string; file_count: number }> {
  return request(`/api/v1/admin/media-roots/${rootId}/match-to-library`, { method: 'POST' });
}

export async function bulkRematchMediaRootFiles(fileIds: string[]): Promise<void> {
  return request('/api/v1/admin/media-roots/files/bulk-rematch', {
    method: 'POST',
    body: JSON.stringify({ file_ids: fileIds })
  });
}

export async function bulkIgnoreMediaRootFiles(fileIds: string[]): Promise<void> {
  return request('/api/v1/admin/media-roots/files/bulk-ignore', {
    method: 'POST',
    body: JSON.stringify({ file_ids: fileIds })
  });
}

export async function directoryAction(
  mediaRootId: string,
  directory: string,
  action: 'ignore' | 'rematch'
): Promise<{ count: number }> {
  return request(`/api/v1/admin/media-roots/${mediaRootId}/directory-action`, {
    method: 'POST',
    body: JSON.stringify({ directory, action })
  });
}

export async function linkMediaRootFileToEntity(
  fileId: string,
  data: { entity_type: string; entity_id: string }
): Promise<{ status: string; entity_type: string; entity_id: string }> {
  return request(`/api/v1/admin/media-roots/files/${fileId}/link`, {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function bulkLinkMediaRootFilesToEntity(
  fileIds: string[],
  entityType: string,
  entityId: string
): Promise<{ linked: number }> {
  return request('/api/v1/admin/media-roots/files/bulk-link', {
    method: 'POST',
    body: JSON.stringify({ file_ids: fileIds, entity_type: entityType, entity_id: entityId })
  });
}

/** The top match the scanner or a person chose; the full list stays on the file. */
export interface InboxCandidate {
  provider: string;
  provider_id: string | number;
  title: string;
  year?: number | string | null;
  poster_url?: string | null;
  cover_url?: string | null;
  authors?: string[] | null;
  narrator?: string | null;
  confidence?: number | null;
  identifiers?: Record<string, string> | null;
  resolved?: boolean;
}

export interface InboxItem {
  id: string;
  file_path: string;
  file_name: string;
  file_size: number | null;
  match_status: 'pending' | 'identified' | 'unmatched' | 'ambiguous' | 'review';
  interpretation: Record<string, unknown> | null;
  candidate: InboxCandidate | null;
  candidate_count: number;
  available: boolean;
}

/** Every file still waiting for a decision: not in the library and not skipped. */
export async function getMediaRootInbox(rootId: string): Promise<{ items: InboxItem[]; total: number }> {
  return request(`/api/v1/admin/media-roots/${rootId}/inbox`);
}

/** Files in playing order become consecutive episodes of one season, waiting to be added. */
export async function placeEpisodes(
  data: { file_ids: string[]; season: number; start_episode: number } & ManualCandidate
): Promise<{ placed: number }> {
  return request('/api/v1/admin/media-roots/files/place-episodes', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export interface MediaRootFileSearchResult {
  id: string;
  file_name: string;
  file_path: string;
  match_status: string;
  entity_type: string | null;
  show_name: string | null;
  movie_title: string | null;
  book_title: string | null;
  series_name: string | null;
}

export async function reinterpretMediaRootFiles(
  rootId: string,
  status?: string
): Promise<{ count: number }> {
  return request(`/api/v1/admin/media-roots/${rootId}/reinterpret`, {
    method: 'POST',
    body: JSON.stringify({ status })
  });
}

export async function searchMediaRootFiles(
  rootId: string,
  query: string,
  limit?: number,
  offset?: number
): Promise<MediaRootFileSearchResult[]> {
  const params: Record<string, string | number> = { q: query };
  if (limit) params.limit = limit;
  if (offset) params.offset = offset;
  return request(`/api/v1/admin/media-roots/${rootId}/files/search${buildQueryString(params)}`);
}

// Video Playback
