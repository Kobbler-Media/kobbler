// People · Person filmography · People CRUD · Cast/Crew Management
// Ported from the old web's src/lib/api/client.ts.

import { ApiError, apiFetch, buildQueryString, request } from './client.js';
import type { PaginatedResponse, PersonDetail, PersonFilmographyCredit } from './types.js';

export async function getPerson(id: string): Promise<PersonDetail> {
  return request(`/api/v1/admin/people/${id}`);
}

// Person filmography

export async function getPersonFilmography(
  personId: string
): Promise<{ credits: PersonFilmographyCredit[] }> {
  return request(`/api/v1/admin/people/${personId}/filmography`);
}

export async function wantPersonCredit(
  personId: string,
  providerId: string,
  mediaType: string,
  title?: string,
  year?: number
): Promise<{ id: string; media_type: string }> {
  return request(`/api/v1/admin/people/${personId}/filmography/want`, {
    method: 'POST',
    body: JSON.stringify({ provider_id: providerId, media_type: mediaType, title, year })
  });
}

export async function dismissPersonCredit(
  personId: string,
  providerId: string,
  mediaType: string
): Promise<void> {
  await request(`/api/v1/admin/people/${personId}/filmography/dismiss`, {
    method: 'POST',
    body: JSON.stringify({ provider_id: providerId, media_type: mediaType })
  });
}

export async function undismissPersonCredit(
  personId: string,
  providerId: string,
  mediaType: string
): Promise<void> {
  await request(`/api/v1/admin/people/${personId}/filmography/dismiss`, {
    method: 'DELETE',
    body: JSON.stringify({ provider_id: providerId, media_type: mediaType })
  });
}

export async function setPersonAutoWant(personId: string, autoWantMode: string): Promise<void> {
  await request(`/api/v1/admin/people/${personId}/auto-want`, {
    method: 'PUT',
    body: JSON.stringify({ auto_want_mode: autoWantMode })
  });
}

export async function refreshPersonMetadata(personId: string): Promise<void> {
  await request(`/api/v1/admin/people/${personId}/refresh`, {
    method: 'POST'
  });
}

// TV Shows

export async function createPerson(data: {
  name: string;
  sort_name?: string;
  identifiers?: Record<string, unknown>;
  image_url?: string;
  bio?: string;
  birth_date?: string;
  death_date?: string;
}): Promise<{ id: string }> {
  return request('/api/v1/admin/people', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

export async function updatePerson(id: string, data: Record<string, unknown>): Promise<void> {
  return request(`/api/v1/admin/people/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}

export async function deletePerson(id: string): Promise<void> {
  return request(`/api/v1/admin/people/${id}`, { method: 'DELETE' });
}

export async function uploadPersonImage(id: string, file: File): Promise<void> {
  const response = await apiFetch(`/api/v1/admin/people/${id}/image`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: await file.arrayBuffer()
  });
  if (!response.ok) {
    throw new ApiError(response.status, (await response.text().catch(() => '')) || 'Upload failed');
  }
}


export interface PersonListItem {
  id: string;
  name: string;
  sort_name: string | null;
  image_url: string | null;
}

export interface ListPeopleOptions {
  q?: string;
  limit?: number;
  cursor?: string;
  direction?: 'forward' | 'backward';
  search_offset?: number;
}

export async function listPeople(
  opts: ListPeopleOptions = {}
): Promise<PaginatedResponse<PersonListItem>> {
  const params: Record<string, string | number> = {};
  if (opts.q) params.q = opts.q;
  if (opts.limit) params.limit = opts.limit;
  if (opts.cursor) params.cursor = opts.cursor;
  if (opts.direction) params.direction = opts.direction;
  if (opts.search_offset !== undefined) params.search_offset = opts.search_offset;
  return request(`/api/v1/admin/people${buildQueryString(params)}`);
}

// Cast/Crew Management

export interface CastInput {
  person_id: string;
  character_name?: string | null;
  cast_order?: number | null;
}

export interface CrewInput {
  person_id: string;
  department: string;
  job: string;
}

export async function replaceMovieCast(movieId: string, cast: CastInput[]): Promise<void> {
  return request(`/api/v1/admin/movies/${movieId}/cast`, {
    method: 'PUT',
    body: JSON.stringify(cast)
  });
}

export async function replaceMovieCrew(movieId: string, crew: CrewInput[]): Promise<void> {
  return request(`/api/v1/admin/movies/${movieId}/crew`, {
    method: 'PUT',
    body: JSON.stringify(crew)
  });
}

export async function replaceTvShowCast(showId: string, cast: CastInput[]): Promise<void> {
  return request(`/api/v1/admin/tv/shows/${showId}/cast`, {
    method: 'PUT',
    body: JSON.stringify(cast)
  });
}

export interface CreditsImport {
  /** The provider the credits came from; people are matched again by its ids. */
  provider: string;
  /** combine keeps everyone already credited and adds the rest. */
  mode: 'replace' | 'combine';
  cast: import('./types.js').ProviderCastMember[];
  crew: import('./types.js').ProviderCrewMember[];
}

export async function importCredits(kind: 'movie' | 'tv', id: string, body: CreditsImport): Promise<{ cast: number; crew: number }> {
  const base = kind === 'movie' ? '/api/v1/admin/movies' : '/api/v1/admin/tv/shows';
  return request(`${base}/${id}/credits/import`, { method: 'POST', body: JSON.stringify(body) });
}

export async function replaceTvShowCrew(showId: string, crew: CrewInput[]): Promise<void> {
  return request(`/api/v1/admin/tv/shows/${showId}/crew`, {
    method: 'PUT',
    body: JSON.stringify(crew)
  });
}

// Episode Still Image
