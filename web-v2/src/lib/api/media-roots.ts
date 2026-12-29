// Filesystem Browsing · Media Roots
// Ported from the old web's src/lib/api/client.ts.

import { buildQueryString, request } from './client.js';
import type {
	FileListLiteResponse,
	MediaRoot,
	MediaRootFile,
	NasHealthSnapshot,
	StatusCountsResponse,
	VisionHealthSnapshot
} from './types.js';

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

export async function getNasHealth(): Promise<NasHealthSnapshot> {
	return request('/api/v1/admin/system/nas-health');
}

export async function getVisionHealth(): Promise<VisionHealthSnapshot> {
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
): Promise<FileListLiteResponse> {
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

export async function listStatusCounts(rootId: string): Promise<StatusCountsResponse> {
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

export type ManualCandidate = {
	provider: string;
	provider_id: string;
	title: string;
	year?: number | string | null;
} & CandidateExtras;

export async function resolveMediaRootFileMatch(
	fileId: string,
	data: ManualCandidate
): Promise<{ status: string }> {
	return request(`/api/v1/admin/media-roots/files/${fileId}/match`, {
		method: 'POST',
		body: JSON.stringify(data)
	});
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
): Promise<{ job_id?: string; file_count: number }> {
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
	created_at?: string;
	modified_at?: string | null;
}

/** Every file still waiting for a decision: not in the library and not skipped. */
export async function getMediaRootInbox(
	rootId: string
): Promise<{ items: InboxItem[]; total: number }> {
	return request(`/api/v1/admin/media-roots/${rootId}/inbox`);
}

export interface EpisodePlacement {
	file_id: string;
	season: number;
	episodes: number[];
}

/** Each file becomes the season and episodes given, waiting to be added. All or none are written. */
export async function placeEpisodes(
	data: { placements: EpisodePlacement[] } & ManualCandidate
): Promise<{ placed: number }> {
	return request('/api/v1/admin/media-roots/files/place-episodes', {
		method: 'POST',
		body: JSON.stringify(data)
	});
}

export interface FileFailure {
	id: string;
	error: string;
}

/** Deletes the files from disk. Files that belong to a title are refused. */
export async function bulkDeleteMediaRootFiles(
	fileIds: string[]
): Promise<{ deleted: number; failed: FileFailure[] }> {
	return request('/api/v1/admin/media-roots/files/bulk-delete', {
		method: 'POST',
		body: JSON.stringify({ file_ids: fileIds })
	});
}

/** Moves files on disk to a folder below their media folder ('' for its top), making it if needed. */
export async function bulkMoveMediaRootFiles(
	fileIds: string[],
	directory: string
): Promise<{ moved: number; failed: FileFailure[] }> {
	return request('/api/v1/admin/media-roots/files/bulk-move', {
		method: 'POST',
		body: JSON.stringify({ file_ids: fileIds, directory })
	});
}

export interface FileProbe {
	file_size: number | null;
	modified_at: string | null;
	duration_seconds: number | null;
	width: number | null;
	height: number | null;
	video_codec: string | null;
	audio_codecs: string[] | null;
	audio_languages: string[] | null;
	subtitle_languages: string[] | null;
	container: string | null;
}

export async function probeMediaRootFile(fileId: string): Promise<FileProbe> {
	return request(`/api/v1/admin/media-roots/files/${fileId}/probe`);
}

/** A still from `at` (0 to 1) of the way through. */
export function mediaRootFrameUrl(fileId: string, at: number, width = 480): string {
	return `/api/v1/admin/media-roots/files/${fileId}/frame?at=${at}&w=${width}`;
}

/** About 20 seconds from `at` (0 to 1) of the way through, in a format every browser plays. */
export function mediaRootClipUrl(fileId: string, at: number): string {
	return `/api/v1/admin/media-roots/files/${fileId}/clip.mp4?at=${at}`;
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

// Video Playback
