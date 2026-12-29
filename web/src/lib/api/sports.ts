// Leagues, seasons and events are shows, seasons and episodes: everything not here goes through tv.ts.

import { ApiError, buildQueryString, request } from './client.js';
import type { ShowListFilters, ShowListOptions } from './tv.js';
import type { PaginatedResponse, TvEpisode, TvSearchResult, TvShow } from './types.js';

export async function getSportsLeagues(
	options: ShowListOptions = {}
): Promise<PaginatedResponse<TvShow>> {
	return request(`/api/v1/admin/sports/leagues${buildQueryString({ ...options })}`);
}

export async function getSportsLeagueFirstByLetter(
	letter: string,
	filters: ShowListFilters = {}
): Promise<{ id: string; title: string } | null> {
	try {
		return await request(
			`/api/v1/admin/sports/leagues/first-by-letter${buildQueryString({ letter, ...filters })}`
		);
	} catch (e) {
		if (e instanceof ApiError && e.status === 404) return null;
		throw e;
	}
}

export async function getSportsLeagueAvailableLetters(
	filters: ShowListFilters = {}
): Promise<string[]> {
	const resp = await request<{ letters: string[] }>(
		`/api/v1/admin/sports/leagues/available-letters${buildQueryString({ ...filters })}`
	);
	return resp.letters;
}

export async function createSportsLeague(data: {
	title: string;
	year?: number | null;
	description?: string | null;
	poster_url?: string | null;
	backdrop_url?: string | null;
	identifiers?: Record<string, unknown>;
	genres?: string[];
	network?: string | null;
	media_root_id?: string | null;
}): Promise<{ id: string }> {
	return request('/api/v1/admin/sports/leagues', {
		method: 'POST',
		body: JSON.stringify(data)
	});
}

export async function updateSportsLeague(id: string, data: Record<string, unknown>): Promise<void> {
	return request(`/api/v1/admin/sports/leagues/${id}`, {
		method: 'PATCH',
		body: JSON.stringify(data)
	});
}

export async function refreshSportsMetadata(id: string): Promise<void> {
	return request(`/api/v1/admin/sports/leagues/${id}/refresh`, { method: 'POST' });
}

export async function getSportsEvent(id: string): Promise<TvEpisode> {
	return request(`/api/v1/admin/sports/events/${id}`);
}

export async function searchSportsLeagues(query: string): Promise<TvSearchResult[]> {
	const params: Record<string, string | undefined> = { q: query };
	const resp = await request<{ results: TvSearchResult[] }>(
		`/api/v1/admin/sports/search${buildQueryString(params)}`
	);
	return resp.results;
}
