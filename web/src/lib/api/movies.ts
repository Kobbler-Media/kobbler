// Library Search and Download · Video Metadata Providers · Movies
// Ported from the old web's src/lib/api/client.ts.

import type { TitleNarrowing } from './search.js';
import { ApiError, apiFetch, buildQueryString, dedup, request } from './client.js';
import type {
	BulkDeleteResult,
	LibraryKind,
	LibrarySearchResponse,
	ListFacets,
	Movie,
	MovieFile,
	MovieSearchResult,
	MovieWatchState,
	PaginatedResponse,
	SkipSegment,
	SkipSegmentEdit
} from './types.js';
import { playbackClient } from './playback-identity.js';
import type { GenreCount } from './tv.js';

export async function deleteMovieFile(movieId: string, fileId: string): Promise<void> {
	await request(`/api/v1/admin/movies/${movieId}/files/${fileId}`, {
		method: 'DELETE'
	});
}

/** Replaces each type in `edit.types` with the spans given for it; none marks that type as nothing to skip. */
export async function setMovieFileSkipSegments(
	fileId: string,
	edit: SkipSegmentEdit
): Promise<{ segments: SkipSegment[] }> {
	return request(`/api/v1/admin/movies/files/${fileId}/skip-segments`, {
		method: 'PUT',
		body: JSON.stringify(edit)
	});
}

export async function moveMovieFile(
	movieId: string,
	fileId: string,
	targetMovieId: string
): Promise<void> {
	await request(`/api/v1/admin/movies/${movieId}/files/${fileId}/move`, {
		method: 'POST',
		body: JSON.stringify({ target_movie_id: targetMovieId })
	});
}

/**
 * Delete a specific TV episode file
 * DELETE /api/v1/admin/tv/episodes/:id/files/:file_id
 */

export async function searchMovies(
	query: string,
	options?: { year?: number; provider?: string } & TitleNarrowing
): Promise<MovieSearchResult[]> {
	const params: Record<string, string | number | undefined> = { q: query, ...options };
	const resp = await request<{ results: MovieSearchResult[] }>(
		`/api/v1/admin/video-metadata/search/movies${buildQueryString(params)}`
	);
	return resp.results;
}

export async function getMovies(options?: {
	search?: string;
	is_in_library?: boolean;
	wanted?: boolean;
	genre?: string;
	cursor?: string;
	direction?: string;
	around?: string;
	around_before?: number;
	sort?: string;
	limit?: number;
}): Promise<PaginatedResponse<Movie>> {
	return request(`/api/v1/admin/movies${buildQueryString(options ?? {})}`);
}

export async function getMovie(id: string): Promise<Movie> {
	return request(`/api/v1/admin/movies/${id}`);
}

export async function createMovie(data: {
	title: string;
	year?: number | null;
	description?: string | null;
	poster_url?: string | null;
	backdrop_url?: string | null;
	identifiers?: Record<string, unknown>;
	genres?: string[];
	rating?: number | null;
	rating_count?: number | null;
	content_rating?: string | null;
	runtime?: number | null;
	media_root_id?: string | null;
}): Promise<{ id: string }> {
	return request('/api/v1/admin/movies', {
		method: 'POST',
		body: JSON.stringify(data)
	});
}

export async function getMovieGenres(): Promise<GenreCount[]> {
	return (await request<{ genres: GenreCount[] }>('/api/v1/admin/movies/genres')).genres;
}

export async function updateMovie(id: string, data: Record<string, unknown>): Promise<void> {
	return request(`/api/v1/admin/movies/${id}`, {
		method: 'PATCH',
		body: JSON.stringify(data)
	});
}

export async function bulkDeleteTitles(
	kind: LibraryKind,
	ids: string[],
	deleteFiles: boolean
): Promise<BulkDeleteResult> {
	return request('/api/v1/admin/library/bulk-delete', {
		method: 'POST',
		body: JSON.stringify({ kind, ids, delete_files: deleteFiles })
	});
}

export async function deleteMovie(id: string): Promise<void> {
	return request(`/api/v1/admin/movies/${id}`, { method: 'DELETE' });
}

export async function wantMovie(id: string): Promise<void> {
	return request(`/api/v1/admin/movies/${id}/want`, { method: 'POST' });
}

export async function unwantMovie(id: string): Promise<void> {
	return request(`/api/v1/admin/movies/${id}/want`, { method: 'DELETE' });
}

export async function searchMovieReleases(
	movieId: string,
	query?: string,
	scope?: string
): Promise<LibrarySearchResponse> {
	const search = new URLSearchParams();
	if (query) search.set('q', query);
	if (scope) search.set('scope', scope);
	const params = search.toString() ? `?${search.toString()}` : '';
	return request(`/api/v1/admin/movies/${movieId}/releases${params}`);
}

export async function queueMovieRelease(
	movieId: string,
	release: Record<string, unknown>,
	source: string
): Promise<void> {
	return request(`/api/v1/admin/movies/${movieId}/queue`, {
		method: 'POST',
		body: JSON.stringify({ release, source })
	});
}

export async function getMovieFiles(id: string): Promise<MovieFile[]> {
	return dedup(`movieFiles:${id}`, () => request(`/api/v1/admin/movies/${id}/files`));
}

export type MovieExtra = {
	file_id: string;
	disc_playlist: number;
	kind: 'extra' | 'deleted_scene' | 'trailer';
	name: string | null;
	duration_seconds: number;
};

export async function getMovieExtras(id: string): Promise<MovieExtra[]> {
	return request(`/api/v1/admin/movies/${id}/extras`);
}

export async function refreshMovieMetadata(id: string): Promise<void> {
	return request(`/api/v1/admin/movies/${id}/refresh-metadata`, { method: 'POST' });
}

export async function getMovieWatchState(id: string): Promise<MovieWatchState | null> {
	return dedup(`movieWatchState:${id}`, () => request(`/api/v1/admin/movies/${id}/watch-state`));
}

export async function updateMovieWatchState(
	id: string,
	data: {
		/** Absent keeps what is stored. */
		watched?: boolean;
		watched_at?: string | null;
		position_seconds?: number | null;
		/** Absent keeps what is stored; null clears it. */
		rating?: number | null;
	}
): Promise<{ id: string }> {
	return request(`/api/v1/admin/movies/${id}/watch-state`, {
		method: 'PUT',
		body: JSON.stringify(data)
	});
}

export async function updateMoviePosition(
	id: string,
	positionSeconds: number
): Promise<{ id: string; watched: boolean | null }> {
	return request(`/api/v1/admin/movies/${id}/watch-state/position`, {
		method: 'PATCH',
		body: JSON.stringify({ position_seconds: positionSeconds, ...playbackClient() })
	});
}

export async function uploadMoviePoster(id: string, file: File): Promise<void> {
	const response = await apiFetch(`/api/v1/admin/movies/${id}/poster`, {
		method: 'POST',
		credentials: 'include',
		body: file
	});
	if (!response.ok) {
		const text = await response.text().catch(() => 'Upload failed');
		throw new ApiError(response.status, text);
	}
}

export async function uploadMovieBackdrop(id: string, file: File): Promise<void> {
	const response = await apiFetch(`/api/v1/admin/movies/${id}/backdrop`, {
		method: 'POST',
		credentials: 'include',
		body: file
	});
	if (!response.ok) {
		const text = await response.text().catch(() => 'Upload failed');
		throw new ApiError(response.status, text);
	}
}

export async function uploadMovieLogo(id: string, file: File): Promise<void> {
	const response = await apiFetch(`/api/v1/admin/movies/${id}/logo`, {
		method: 'POST',
		credentials: 'include',
		body: file
	});
	if (!response.ok) {
		const text = await response.text().catch(() => 'Upload failed');
		throw new ApiError(response.status, text);
	}
}

export interface MovieListFilters {
	is_in_library?: boolean;
	wanted?: boolean;
	genre?: string;
	search?: string;
}

/** The genres in a list, with how many of its films have each. */
export async function getMovieFacets(filters: MovieListFilters): Promise<ListFacets> {
	return request(`/api/v1/admin/movies/facets${buildQueryString({ ...filters })}`);
}

export async function getMovieFirstByLetter(
	letter: string,
	filters: MovieListFilters = {}
): Promise<{ id: string; title: string } | null> {
	try {
		return await request(
			`/api/v1/admin/movies/first-by-letter${buildQueryString({ letter, ...filters })}`
		);
	} catch (e) {
		if (e instanceof ApiError && e.status === 404) return null;
		throw e;
	}
}

export async function getMovieAvailableLetters(filters: MovieListFilters = {}): Promise<string[]> {
	const resp = await request<{ letters: string[] }>(
		`/api/v1/admin/movies/available-letters${buildQueryString({ ...filters })}`
	);
	return resp.letters;
}

// People
