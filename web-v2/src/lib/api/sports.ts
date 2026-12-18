// Sports Leagues (reuses TV data model: TvShow, TvSeason, TvEpisode)
// Ported from the old web's src/lib/api/client.ts.

import { ApiError, buildQueryString, request } from './client.js';
import type { LibrarySearchResponse, PaginatedResponse, TvEpisode, TvEpisodeFile, TvSearchResult, TvSeason, TvShow } from './types.js';
import type { UnwantResult } from './tv.js';

export async function getSportsLeagues(options?: {
  search?: string;
  wanting?: boolean;
  cursor?: string;
  direction?: string;
  around?: string;
  around_before?: number;
  sort?: string;
  limit?: number;
}): Promise<PaginatedResponse<TvShow>> {
  return request(`/api/v1/admin/sports/leagues${buildQueryString(options ?? {})}`);
}

export async function getSportsLeagueFirstByLetter(letter: string): Promise<{ id: string; title: string } | null> {
  try {
    return await request(`/api/v1/admin/sports/leagues/first-by-letter${buildQueryString({ letter })}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export async function getSportsLeagueAvailableLetters(): Promise<string[]> {
  const resp = await request<{ letters: string[] }>('/api/v1/admin/sports/leagues/available-letters');
  return resp.letters;
}

export async function getSportsLeague(id: string): Promise<TvShow> {
  return request(`/api/v1/admin/sports/leagues/${id}`);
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

export async function deleteSportsLeague(id: string): Promise<void> {
  return request(`/api/v1/admin/sports/leagues/${id}`, { method: 'DELETE' });
}

export async function setSportsLeagueAutoWant(id: string, autoWantMode: string): Promise<void> {
  return request(`/api/v1/admin/sports/leagues/${id}/auto-want`, {
    method: 'POST',
    body: JSON.stringify({ auto_want_mode: autoWantMode })
  });
}

export async function refreshSportsMetadata(id: string): Promise<void> {
  return request(`/api/v1/admin/sports/leagues/${id}/refresh`, { method: 'POST' });
}

export async function wantAllMissingSports(id: string): Promise<void> {
  return request(`/api/v1/admin/sports/leagues/${id}/want-all-missing`, { method: 'POST' });
}

export async function unwantAllSports(id: string): Promise<UnwantResult> {
  return request(`/api/v1/admin/sports/leagues/${id}/want-all-missing`, { method: 'DELETE' });
}

export async function getSportsLeagueSeasons(
  leagueId: string,
  options?: {
    limit?: number;
    offset?: number;
    sort?: string;
  }
): Promise<{ items: TvSeason[]; total_count: number }> {
  const qs = buildQueryString({
    limit: options?.limit,
    offset: options?.offset,
    sort: options?.sort
  });
  return request(`/api/v1/admin/sports/leagues/${leagueId}/seasons${qs}`);
}

export async function getSportsSeason(id: string): Promise<TvSeason> {
  return request(`/api/v1/admin/sports/seasons/${id}`);
}

export async function createSportsSeason(
  leagueId: string,
  data: {
    season_identifier: string;
    season_sort_order: number;
    title?: string;
    description?: string;
    air_date?: string;
    episode_count?: number;
    is_special?: boolean;
  }
): Promise<{ id: string }> {
  return request(`/api/v1/admin/sports/leagues/${leagueId}/seasons`, {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function updateSportsSeason(id: string, data: Record<string, unknown>): Promise<void> {
  return request(`/api/v1/admin/sports/seasons/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}

export async function wantSportsSeason(id: string): Promise<void> {
  return request(`/api/v1/admin/sports/seasons/${id}/want`, { method: 'POST' });
}

export async function unwantSportsSeason(id: string): Promise<UnwantResult> {
  return request(`/api/v1/admin/sports/seasons/${id}/want`, { method: 'DELETE' });
}

export async function setSportsSeasonAutoWant(id: string, mode: string): Promise<void> {
  return request(`/api/v1/admin/sports/seasons/${id}/auto-want`, {
    method: 'POST',
    body: JSON.stringify({ auto_want_mode: mode })
  });
}

export async function getSportsEvent(id: string): Promise<TvEpisode> {
  return request(`/api/v1/admin/sports/events/${id}`);
}

export async function createSportsEvent(
  seasonId: string,
  data: {
    episode_identifier: string;
    episode_sort_order: number;
    title?: string;
    description?: string;
    air_date?: string;
    runtime?: number;
  }
): Promise<{ id: string }> {
  return request(`/api/v1/admin/sports/seasons/${seasonId}/events`, {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function updateSportsEvent(id: string, data: Record<string, unknown>): Promise<void> {
  return request(`/api/v1/admin/sports/events/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}

export async function deleteSportsEvent(id: string): Promise<void> {
  return request(`/api/v1/admin/sports/events/${id}`, { method: 'DELETE' });
}

export async function wantSportsEvent(id: string): Promise<void> {
  return request(`/api/v1/admin/sports/events/${id}/want`, { method: 'POST' });
}

export async function unwantSportsEvent(id: string): Promise<void> {
  return request(`/api/v1/admin/sports/events/${id}/want`, { method: 'DELETE' });
}

export async function searchSportsEventReleases(
  id: string,
  query?: string,
  scope?: string
): Promise<LibrarySearchResponse> {
  const search = new URLSearchParams();
  if (query) search.set('q', query);
  if (scope) search.set('scope', scope);
  const params = search.toString() ? `?${search.toString()}` : '';
  return request(`/api/v1/admin/sports/events/${id}/releases${params}`);
}

export async function queueSportsEventRelease(
  id: string,
  source: string,
  release: Record<string, unknown>
): Promise<void> {
  return request(`/api/v1/admin/sports/events/${id}/queue`, {
    method: 'POST',
    body: JSON.stringify({ release, source })
  });
}

export async function getSportsEventFiles(id: string): Promise<TvEpisodeFile[]> {
  return request(`/api/v1/admin/sports/events/${id}/files`);
}

export async function moveSportsEventFile(
  eventId: string,
  fileId: string,
  targetEventId: string
): Promise<void> {
  await request(`/api/v1/admin/sports/events/${eventId}/files/${fileId}/move`, {
    method: 'POST',
    body: JSON.stringify({ target_event_id: targetEventId })
  });
}

export async function searchSportsLeagues(query: string): Promise<TvSearchResult[]> {
  const params: Record<string, string | undefined> = { q: query };
  const resp = await request<{ results: TvSearchResult[] }>(
    `/api/v1/admin/sports/search${buildQueryString(params)}`
  );
  return resp.results;
}

// Notifications
