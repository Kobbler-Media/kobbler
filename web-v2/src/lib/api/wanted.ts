// Wanted + Kobload · Wanted status and actions · Kobload quality profiles (proxied from Kobload) · Kobload connection testing · Library Search and Download · Downloads (Kobload proxy)
// Ported from the old web's src/lib/api/client.ts.

import { buildQueryString, request } from './client.js';
import type {
	DownloadToLibraryRequest,
	DownloadToLibraryResponse,
	KobloadDownloadListItem,
	LibrarySearchResponse,
	ListWantedResponse,
	WantedStatusResponse
} from './types.js';

export interface ListWantedQuery {
	search?: string;
	status?: string;
}

/** The list endpoint returns books only, shaped differently from WantedItem. */
export interface WantedBook {
	id: string;
	title: string;
	author: string | null;
	series: string | null;
	series_index: number | null;
	identifiers: Record<string, string> | null;
	cover_url: string | null;
	want_status: string;
	attempt_status: string | null;
	last_attempt_at: string | null;
	created_at: string;
	updated_at: string;
}

export interface WantedBooksResponse {
	items: WantedBook[];
	status_counts: ListWantedResponse['status_counts'];
}

export async function listWanted(query: ListWantedQuery = {}): Promise<WantedBooksResponse> {
	return request(
		`/api/v1/admin/wanted${buildQueryString({
			search: query.search?.trim(),
			status: query.status?.trim()
		})}`
	);
}

export type WantedEntryKind = 'book' | 'movie' | 'tv_season';

/** One row of GET /admin/wanted/items. A season stands for its wanted episodes, or a league's events. */
export interface WantedEntry {
	kind: WantedEntryKind;
	id: string;
	title: string;
	art_url: string | null;
	want_status: string;
	/** The library already holds it, so the want is for a better copy. */
	has_file: boolean;
	updated_at: string;
	year?: number | null;
	author?: string | null;
	series?: string | null;
	show_id?: string;
	content_category?: 'tv' | 'sport';
	season_title?: string | null;
	season_identifier?: string;
	is_special?: boolean;
	episodes?: number;
	season_episodes?: number;
}

/** The most rows the server returns at once. */
const WANTED_PAGE = 1000;

/** Every wanted row: the page counts and filters the whole list itself. */
export async function listWantedItems(): Promise<WantedEntry[]> {
	const page = (offset: number): Promise<{ items: WantedEntry[]; total: number }> =>
		request(`/api/v1/admin/wanted/items${buildQueryString({ limit: WANTED_PAGE, offset })}`);
	const first = await page(0);
	const offsets = Array.from(
		{ length: Math.max(0, Math.ceil(first.total / WANTED_PAGE) - 1) },
		(_, i) => (i + 1) * WANTED_PAGE
	);
	const rest = await Promise.all(offsets.map(page));
	// A row added between the calls pushes another onto the next page too.
	const rows = [first, ...rest].flatMap((p) => p.items);
	return [...new Map(rows.map((r) => [`${r.kind}:${r.id}`, r])).values()];
}

export type WantedBulkAction = 'search' | 'unwant' | 'cancel';

export interface WantedBulkResponse {
	done: number;
	skipped: number;
	failed: number;
	results: {
		kind: WantedEntryKind;
		id: string;
		outcome: 'done' | 'skipped' | 'failed';
		error?: string;
	}[];
}

/** The most items the server takes in one go. */
const BULK_LIMIT = 500;

export async function bulkWanted(
	action: WantedBulkAction,
	items: { kind: WantedEntryKind; id: string }[]
): Promise<WantedBulkResponse> {
	const all: WantedBulkResponse = { done: 0, skipped: 0, failed: 0, results: [] };
	for (let i = 0; i < items.length; i += BULK_LIMIT) {
		const res = await request<WantedBulkResponse>('/api/v1/admin/wanted/bulk', {
			method: 'POST',
			body: JSON.stringify({ action, items: items.slice(i, i + BULK_LIMIT) })
		});
		all.done += res.done;
		all.skipped += res.skipped;
		all.failed += res.failed;
		all.results.push(...res.results);
	}
	return all;
}

/**
 * Search releases for a book via Kobload.
 * Without query: uses metadata/identifiers (smart search).
 * With query: free text search override.
 */

export async function searchBookReleases(
	bookId: string,
	query?: string,
	scope?: string
): Promise<LibrarySearchResponse> {
	const params = new URLSearchParams();
	if (query && query.trim()) {
		params.set('q', query.trim());
	}
	if (scope) {
		params.set('scope', scope);
	}
	const suffix = params.toString();
	return request(`/api/v1/admin/books/${bookId}/releases${suffix ? `?${suffix}` : ''}`);
}

/**
 * Queue a specific release for download for a book.
 */

export async function queueBookRelease(
	bookId: string,
	release: Record<string, unknown>,
	source: string
): Promise<void> {
	await request(`/api/v1/admin/books/${bookId}/queue`, {
		method: 'POST',
		body: JSON.stringify({ source, release })
	});
}

export async function deleteWanted(id: string): Promise<void> {
	await request(`/api/v1/admin/wanted/${id}`, {
		method: 'DELETE'
	});
}

// Wanted status and actions

export async function getWantedStatus(id: string): Promise<WantedStatusResponse> {
	return request(`/api/v1/admin/wanted/${id}/status`);
}

export async function searchWantedNow(id: string): Promise<void> {
	await request(`/api/v1/admin/wanted/${id}/search-now`, {
		method: 'POST'
	});
}

export async function grabHeldMatch(id: string): Promise<void> {
	await request(`/api/v1/admin/wanted/${id}/grab-held`, {
		method: 'POST'
	});
}

// Get URL for downloading a proxy log blob

export type KobloadQualityProfile = {
	id: string;
	name: string;
	media_kind: string;
	is_default: boolean;
	min_resolution: string | null;
	max_resolution: string | null;
	preferred_resolution: string | null;
};

export async function getKobloadQualityProfiles(): Promise<KobloadQualityProfile[]> {
	return request('/api/v1/admin/kobload/quality-profiles');
}

// Kobload connection testing

export type TestConnectionResult = {
	success: boolean;
	message: string;
};

export async function testKobloadConnection(config?: {
	kobload_base_url?: string;
	kobload_api_key?: string;
}): Promise<TestConnectionResult> {
	return request('/api/v1/admin/test-kobload', {
		method: 'POST',
		body: config ? JSON.stringify(config) : undefined
	});
}

// Dev Snapshot (Dev Mode Only)

export interface LibrarySearchParams {
	q: string;
	book_id?: string;
	/** "any" drops the book category filter; omit to scope the search to books. */
	scope?: string;
}

/**
 * Search for releases via Kobload (independent of wanted system)
 */

export async function searchLibraryReleases(
	params: LibrarySearchParams
): Promise<LibrarySearchResponse> {
	const searchParams = new URLSearchParams();
	searchParams.set('q', params.q);
	if (params.book_id) {
		searchParams.set('book_id', params.book_id);
	}
	if (params.scope) {
		searchParams.set('scope', params.scope);
	}
	return request(`/api/v1/library/search/releases?${searchParams.toString()}`);
}

/**
 * Download a release to an existing book or create a new one
 */

export async function downloadToLibrary(
	payload: DownloadToLibraryRequest
): Promise<DownloadToLibraryResponse> {
	return request('/api/v1/library/search/download', {
		method: 'POST',
		body: JSON.stringify(payload)
	});
}

/**
 * Get all files for a book with provenance information
 */

export async function rejectDownload(
	mediaType: 'book' | 'movie' | 'tv_episode' | 'tv_season',
	entityId: string,
	reason?: string
): Promise<void> {
	return request(`/api/v1/admin/library/${mediaType}/${entityId}/reject-download`, {
		method: 'POST',
		body: JSON.stringify({ reason: reason ?? null })
	});
}

/**
 * Replace a bad file: delete it, record the rejection, and re-want.
 * 'audiobook' takes the book id and any of its tracks, and replaces every track.
 * POST /api/v1/admin/library/{media_type}/{entity_id}/replace
 */

export async function replaceFile(
	mediaType: 'book' | 'audiobook' | 'movie' | 'tv_episode',
	entityId: string,
	fileId: string,
	reason?: string
): Promise<void> {
	return request(`/api/v1/admin/library/${mediaType}/${entityId}/replace`, {
		method: 'POST',
		body: JSON.stringify({ file_id: fileId, reason: reason ?? null })
	});
}

/**
 * Delete a specific movie file
 * DELETE /api/v1/admin/movies/:id/files/:file_id
 */

export interface DownloadsQueryParams {
	limit?: number;
	cursor?: string;
	status?: string;
}

export interface DownloadMediaInfo {
	id: string;
	title: string;
	cover_url: string | null;
	author: string | null;
	author_id: string | null;
	series: string | null;
	series_id: string | null;
	series_index: number | null;
	subtitle: string | null;
}

// Enriched download: all kobload fields flattened, plus optional media info

export type EnrichedDownload = KobloadDownloadListItem & {
	media: DownloadMediaInfo | null;
};

export interface EnrichedDownloadsResponse {
	items: EnrichedDownload[];
	next_cursor: string | null;
}

/**
 * Get current downloads from Kobload with media enrichment
 */

export async function getDownloads(
	params: DownloadsQueryParams = {}
): Promise<EnrichedDownloadsResponse> {
	const qs = new URLSearchParams();
	if (params.limit) qs.set('limit', String(params.limit));
	if (params.cursor) qs.set('cursor', params.cursor);
	if (params.status) qs.set('status', params.status);
	const query = qs.toString();
	return request(`/api/v1/admin/downloads${query ? `?${query}` : ''}`);
}

/**
 * Cancel a download
 */

export async function cancelDownload(downloadId: string): Promise<void> {
	return request(`/api/v1/admin/downloads/${downloadId}/cancel`, {
		method: 'POST'
	});
}

/**
 * Retry downloading a book (triggers new search)
 */

export async function retryDownload(
	downloadId: string
): Promise<{ message: string; book_id: string }> {
	return request(`/api/v1/admin/downloads/${downloadId}/retry`, {
		method: 'POST'
	});
}

/**
 * Retry the ingest callback for a completed download
 */

/** Drops the download from Kobload's list without cancelling anything. */
export async function removeDownload(downloadId: string): Promise<void> {
	return request(`/api/v1/admin/downloads/${downloadId}`, { method: 'DELETE' });
}

export async function retryCallback(downloadId: string): Promise<{ message: string }> {
	return request(`/api/v1/admin/downloads/${downloadId}/retry-callback`, {
		method: 'POST'
	});
}

/**
 * Get the URL for downloading a book file for the web reader.
 */
