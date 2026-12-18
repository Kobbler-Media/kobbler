// Library Stats · Series · Authors · Shelves · Activity · Book Linking · Metadata Merging
// Ported from the old web's src/lib/api/client.ts.

import { buildQueryString, request } from './client.js';
import type { ActivityEvent, Author, AuthorSummary, Book, LibraryStats, PaginatedResponse, SeriesSearchResult, SeriesSummary, ShelfSummary } from './types.js';



export async function getLibraryStats(format?: string): Promise<LibraryStats> {
  const qs = format && format !== 'all' ? `?format=${format}` : '';
  return request(`/api/v1/library/stats${qs}`);
}

// Library

export async function getSeries(
  options: GetSeriesOptions = {}
): Promise<PaginatedResponse<SeriesSummary>> {
  return request(
    `/api/v1/library/series${buildQueryString(options as Record<string, string | number | boolean | undefined | null>)}`
  );
}

export async function getSeriesById(seriesId: string): Promise<SeriesSummary> {
  return request(`/api/v1/library/series/${seriesId}`);
}

export async function getSeriesBooks(seriesId: string, includeNotOwned = false): Promise<Book[]> {
  return request(
    `/api/v1/library/series/${seriesId}/books${buildQueryString({ include_not_owned: includeNotOwned || undefined })}`
  );
}


export async function mergeSeries(sourceId: string, targetId: string): Promise<void> {
  return request('/api/v1/library/series/merge', {
    method: 'POST',
    body: JSON.stringify({ source_id: sourceId, target_id: targetId })
  });
}

export async function deleteSeries(seriesId: string): Promise<void> {
  return request(`/api/v1/library/series/${seriesId}`, {
    method: 'DELETE'
  });
}

export interface SeriesUpdatePayload {
  name?: string;
  identifiers?: Record<string, string>;
  image_url?: string | null;
  description?: string | null;
  total_book_count?: number | null;
  auto_want_mode?: string;
}

export async function updateSeries(seriesId: string, payload: SeriesUpdatePayload): Promise<void> {
  return request(`/api/v1/library/series/${seriesId}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}


// Authors

export interface GetAuthorsOptions {
  cursor?: string;
  limit?: number;
  search?: string;
  wanting?: boolean;
  include_no_books?: boolean;
  around?: string;
  direction?: 'forward' | 'backward';
  /** Offset for search pagination (0-indexed). When searching, use this instead of cursor. */
  search_offset?: number;
  /** Filter by media format: "ebook" or "audiobook" */
  format?: string;
}

export async function getAuthors(
  options: GetAuthorsOptions = {}
): Promise<PaginatedResponse<AuthorSummary>> {
  return request(
    `/api/v1/library/authors${buildQueryString(options as Record<string, string | number | boolean | undefined | null>)}`
  );
}

export async function getAuthor(authorId: string): Promise<AuthorSummary> {
  return request(`/api/v1/library/authors/${authorId}`);
}


export async function mergeAuthors(sourceId: string, targetId: string): Promise<void> {
  return request('/api/v1/library/authors/merge', {
    method: 'POST',
    body: JSON.stringify({ source_id: sourceId, target_id: targetId })
  });
}

export async function deleteAuthor(authorId: string): Promise<void> {
  return request(`/api/v1/library/authors/${authorId}`, {
    method: 'DELETE'
  });
}

export interface AuthorUpdatePayload {
  name?: string;
  identifiers?: Record<string, string>;
  image_url?: string | null;
  bio?: string | null;
  auto_want_mode?: string;
}

export async function updateAuthor(authorId: string, payload: AuthorUpdatePayload): Promise<void> {
  return request(`/api/v1/library/authors/${authorId}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export async function getAuthorBooks(authorId: string, includeNotOwned = false): Promise<Book[]> {
  return request(
    `/api/v1/library/authors/${authorId}/books${buildQueryString({ include_not_owned: includeNotOwned || undefined })}`
  );
}

export async function setAuthorAutoWant(authorId: string, autoWantMode: string): Promise<void> {
  return request(`/api/v1/library/authors/${authorId}/auto-want`, {
    method: 'PUT',
    body: JSON.stringify({ auto_want_mode: autoWantMode })
  });
}

export async function refreshAuthorMetadata(authorId: string): Promise<{ message: string }> {
  return request(`/api/v1/library/authors/${authorId}/refresh`, {
    method: 'POST'
  });
}


export async function wantBook(bookId: string): Promise<void> {
  return request(`/api/v1/library/books/${bookId}/want`, {
    method: 'POST'
  });
}

export async function skipBook(bookId: string): Promise<void> {
  return request(`/api/v1/library/books/${bookId}/skip`, {
    method: 'POST'
  });
}

export interface AuthorMetadataSearchResult {
  provider: string;
  external_id: string;
  slug: string | null;
  name: string;
  image_url: string | null;
  bio: string | null;
  book_count: number | null;
  confidence: number;
}

export async function searchAuthorMetadata(
  name: string,
  provider?: string
): Promise<{ results: AuthorMetadataSearchResult[] }> {
  return request(`/api/v1/admin/metadata/search-authors${buildQueryString({ name, provider })}`);
}

export async function applyAuthorMetadata(
  authorId: string,
  payload: {
    provider: string;
    provider_id: string;
    provider_slug?: string | null;
    image_url?: string | null;
    bio?: string | null;
  }
): Promise<void> {
  return request(`/api/v1/library/authors/${authorId}/apply-metadata`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function applySeriesMetadata(
  seriesId: string,
  payload: {
    provider: string;
    provider_id: string;
    provider_slug?: string | null;
    image_url?: string | null;
    description?: string | null;
    total_book_count?: number | null;
  }
): Promise<void> {
  return request(`/api/v1/library/series/${seriesId}/apply-metadata`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}


/**
 * Refresh series metadata from Hardcover (triggers series_enrich job).
 * Requires series to have a hardcover ID linked via apply-metadata.
 */

export async function refreshSeriesMetadata(seriesId: string): Promise<{ message: string }> {
  return request(`/api/v1/library/series/${seriesId}/refresh`, {
    method: 'POST'
  });
}

// Shelves

export async function getShelves(
  cursor?: string,
  limit?: number
): Promise<PaginatedResponse<ShelfSummary>> {
  return request(`/api/v1/library/shelves${buildQueryString({ cursor, limit })}`);
}

export async function createShelf(name: string): Promise<{ id: string }> {
  return request('/api/v1/library/shelves', {
    method: 'POST',
    body: JSON.stringify({ name })
  });
}

export async function renameShelf(shelfId: string, name: string): Promise<void> {
  // The backend exposes PATCH /shelves/{id} (api/src/lib.rs); there is no
  // …/{id}/rename route — the old web's client had the same bug, don't copy it.
  return request(`/api/v1/library/shelves/${shelfId}`, {
    method: 'PATCH',
    body: JSON.stringify({ name })
  });
}

export async function deleteShelf(shelfId: string): Promise<void> {
  return request(`/api/v1/library/shelves/${shelfId}`, {
    method: 'DELETE'
  });
}

export async function getShelfItems(shelfId: string): Promise<Book[]> {
  return request(`/api/v1/library/shelves/${shelfId}/items`);
}

export async function addToShelf(shelfId: string, bookIds: string[]): Promise<void> {
  return request(`/api/v1/library/shelves/${shelfId}/items`, {
    method: 'POST',
    body: JSON.stringify({ book_ids: bookIds })
  });
}

export async function removeFromShelf(shelfId: string, bookIds: string[]): Promise<void> {
  return request(`/api/v1/library/shelves/${shelfId}/items`, {
    method: 'DELETE',
    body: JSON.stringify({ book_ids: bookIds })
  });
}

// Activity

export async function getActivity(
  cursor?: string,
  limit?: number
): Promise<PaginatedResponse<ActivityEvent>> {
  return request(`/api/v1/library/activity${buildQueryString({ cursor, limit })}`);
}

// Kobload quality profiles (proxied from Kobload)


export interface AuthorCreatePayload {
  name: string;
  identifiers?: Record<string, string>;
  image_url?: string | null;
  bio?: string | null;
  auto_want_mode?: string;
}

/**
 * Create a new author (low-level)
 */

export async function createAuthor(payload: AuthorCreatePayload): Promise<{ id: string }> {
  return request('/api/v1/library/authors', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}


export interface SearchSeriesResponse {
  results: SeriesSearchResult[];
}

/**
 * Search for series via metadata provider
 */

export async function searchSeries(query: string): Promise<SearchSeriesResponse> {
  return request(`/api/v1/admin/metadata/search-series${buildQueryString({ name: query })}`);
}

// Metadata Merging

/** Author with optional provider ID for enrichment */

export interface AuthorWithId {
  name: string;
  provider_id?: string;
}

export interface MetadataResult {
  provider: string;
  title: string;
  /** Simple author names */
  authors: string[];
  /** Authors with provider IDs (e.g., Hardcover author IDs) */
  authors_with_ids?: AuthorWithId[];
  isbn: string | null;
  description: string | null;
  publisher: string | null;
  publish_date: string | null;
  language: string | null;
  page_count: number | null;
  cover_url: string | null;
  series: string | null;
  /** Hardcover series ID for enrichment */
  series_provider_id: string | null;
  series_index: number | null;
  subjects: string[];
  external_id: string | null;
  confidence: number;
  rating: number | null;
  rating_count: number | null;
  identifiers: Record<string, string> | null;
}

export interface MergeMetadataRequest {
  results: MetadataResult[];
}

export interface MergeMetadataResponse {
  merged: MetadataResult;
}

/**
 * Merge multiple metadata results by priority
 * First result = highest priority
 */

export async function mergeMetadata(results: MetadataResult[]): Promise<MergeMetadataResponse> {
  return request('/api/v1/admin/metadata/merge', {
    method: 'POST',
    body: JSON.stringify({ results })
  });
}

/**
 * Want all pending books for an author (bulk operation)
 */

export async function wantAllPendingForAuthor(authorId: string): Promise<{ wanted_count: number }> {
  return request(`/api/v1/library/authors/${authorId}/want-pending`, {
    method: 'POST'
  });
}

/**
 * Drop every outstanding want on an author's books (bulk operation)
 */

export async function unwantAllForAuthor(authorId: string): Promise<{ unwanted_count: number }> {
  return request(`/api/v1/library/authors/${authorId}/want-pending`, {
    method: 'DELETE'
  });
}

/**
 * Want all pending books for a series (bulk operation)
 */

export async function wantAllPendingForSeries(seriesId: string): Promise<{ wanted_count: number }> {
  return request(`/api/v1/library/series/${seriesId}/want-pending`, {
    method: 'POST'
  });
}

/**
 * Drop every outstanding want on a series' books (bulk operation)
 */

export async function unwantAllForSeries(seriesId: string): Promise<{ unwanted_count: number }> {
  return request(`/api/v1/library/series/${seriesId}/want-pending`, {
    method: 'DELETE'
  });
}

export interface GetSeriesOptions {
  cursor?: string;
  limit?: number;
  search?: string;
  wanting?: boolean;
  include_no_books?: boolean;
  around?: string;
  direction?: 'forward' | 'backward';
  /** Offset for search pagination (0-indexed). When searching, use this instead of cursor. */
  search_offset?: number;
  /** Filter by media format: "ebook" or "audiobook" */
  format?: string;
}

export async function setSeriesAutoWant(seriesId: string, autoWantMode: string): Promise<void> {
  return request(`/api/v1/library/series/${seriesId}/auto-want`, {
    method: 'PUT',
    body: JSON.stringify({ auto_want_mode: autoWantMode })
  });
}

export interface SeriesCreatePayload {
  name: string;
  identifiers?: Record<string, string>;
  image_url?: string | null;
  description?: string | null;
  total_book_count?: number | null;
  auto_want_mode?: string;
}

/**
 * Create a new series (low-level)
 */

export async function createSeries(payload: SeriesCreatePayload): Promise<{ id: string }> {
  return request('/api/v1/library/series', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

// Unified Search (Command Palette) - Federated Search
