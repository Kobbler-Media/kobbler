// Library · Reading data (status, progress, rating) · Book management · Library Search and Download · Downloads (Kobload proxy) · Video Metadata Providers
// Ported from the old web's src/lib/api/client.ts.

import { ApiError, apiFetch, buildQueryString, dedup, request } from './client.js';
import type { Book, BookFilesResponse, LogReadingTimeRequest, PaginatedResponse, ReadingData, UpdateReadingRequest } from './types.js';
import type { MetadataResult } from './library.js';

export async function getBooks(options?: {
  cursor?: string;
  limit?: number;
  search?: string;
  in_library?: boolean;
  want_status?: string;
  around?: string;
  /** How many books come before `around`; 0 puts it first. */
  around_before?: number;
  /** Offset for search pagination (0-indexed). When searching, use this instead of cursor. */
  search_offset?: number;
  /** Filter to books with no media root (orphaned) */
  orphaned?: boolean;
  /** Entitlement status: 'synced' | 'pending'. */
  filter?: string;
  /** 'title' | 'created_at' | a storage order such as 'size_desc'. */
  sort?: string;
  /** 'ebook' | 'audiobook' */
  format?: string;
}): Promise<PaginatedResponse<Book>> {
  return request(`/api/v1/library/books${buildQueryString(options ?? {})}`);
}

export async function getBook(bookId: string): Promise<Book> {
  return request(`/api/v1/library/books/${bookId}`);
}

/** Move a book's files to a media root directory. */

export async function moveBookToMediaRoot(
  bookId: string,
  mediaRootId: string
): Promise<{ moved_files: number; skipped: number; errors: string[] }> {
  return request(`/api/v1/admin/books/${bookId}/move-to-media-root`, {
    method: 'POST',
    body: JSON.stringify({ media_root_id: mediaRootId })
  });
}

/** Author input with optional external ID for linking */

export interface AuthorInput {
  name: string;
  hardcover_id?: string;
}

export async function updateBook(
  bookId: string,
  data: {
    title?: string;
    authors?: AuthorInput[];
    series_id?: string;
    series_name?: string | null;
    series_hardcover_id?: string | null;
    series_index?: number | null;
    language?: string | null;
    publisher?: string | null;
    pubdate?: string | null;
    description?: string | null;
    genres?: string[];
    identifiers?: Record<string, string>;
    series_memberships?: { series_id: string; series_index: number | null; is_primary: boolean }[];
    page_count?: number | null;
    rating?: number | null;
    rating_count?: number | null;
  }
): Promise<void> {
  return request(`/api/v1/library/books/${bookId}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}


export interface BookCreatePayload {
  title: string;
  authors?: AuthorInput[];
  description?: string | null;
  language?: string | null;
  publisher?: string | null;
  pubdate?: string | null;
  /** Series ID (preferred over series_name when selecting from dropdown) */
  series_id?: string;
  series_name?: string | null;
  series_hardcover_id?: string | null;
  series_index?: number | null;
  identifiers?: Record<string, string>;
  genres?: string[];
  page_count?: number | null;
  rating?: number | null;
  rating_count?: number | null;
  cover_url?: string | null;
  /** If true, creates as a wanted book (is_in_library=false, want_status='wanted') */
  want?: boolean;
}

/**
 * Create a new book (wanted or library book without files)
 */

export async function createBook(data: BookCreatePayload): Promise<{ id: string }> {
  return request('/api/v1/library/books', {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

/**
 * Upload a cover file for a book via multipart form
 */

export async function uploadBookCover(bookId: string, file: File): Promise<void> {
  const formData = new FormData();
  formData.append('cover', file);

  const response = await apiFetch(`/api/v1/library/books/${bookId}/cover`, {
    method: 'POST',
    credentials: 'include',
    body: formData
  });

  if (!response.ok) {
    const text = await response.text().catch(() => 'Upload failed');
    throw new ApiError(response.status, text);
  }
}

/**
 * Copy the extracted (from ebook file) cover to the primary cover location.
 */

export async function useExtractedCover(bookId: string): Promise<void> {
  return request(`/api/v1/library/books/${bookId}/cover/use-extracted`, {
    method: 'POST'
  });
}

/**
 * Set a book's cover by having the backend download it from a URL.
 * Avoids CORS issues when the browser can't fetch external CDN images.
 */

export async function getBookGenres(): Promise<{ id: string; name: string; book_count: number }[]> {
  return request('/api/v1/library/genres');
}

export async function setCoverFromUrl(bookId: string, url: string): Promise<void> {
  return request(`/api/v1/library/books/${bookId}/cover-from-url`, {
    method: 'POST',
    body: JSON.stringify({ url })
  });
}

export async function touchBooks(bookIds: string[]): Promise<void> {
  return request('/api/v1/library/books/touch', {
    method: 'POST',
    body: JSON.stringify({ book_ids: bookIds })
  });
}

// Reading data (status, progress, rating)


/**
 * Get reading data for a book (current user's status, progress, rating)
 */

export async function getReadingData(bookId: string): Promise<ReadingData> {
  return request(`/api/v1/admin/books/${bookId}/reading`);
}

/**
 * Update reading data for a book (status, progress, rating)
 */

export async function updateReadingData(bookId: string, data: UpdateReadingRequest): Promise<void> {
  return request(`/api/v1/admin/books/${bookId}/reading`, {
    method: 'PUT',
    body: JSON.stringify(data)
  });
}

/**
 * Log reading time for a book
 */

export async function logReadingTime(bookId: string, data: LogReadingTimeRequest): Promise<void> {
  return request(`/api/v1/admin/books/${bookId}/reading/log-time`, {
    method: 'POST',
    body: JSON.stringify(data)
  });
}

/**
 * Find the first book starting with a given letter (for alphabet bar jump navigation).
 * Returns the book ID and title (for cursor creation) or null if no books found.
 */

export async function getFirstBookByLetter(
  letter: string,
  filter?: string,
  inLibrary?: boolean,
  format?: string
): Promise<{ id: string; title: string } | null> {
  try {
    return await request(
      `/api/v1/library/books/first-by-letter${buildQueryString({
        letter,
        filter,
        in_library: inLibrary,
        format
      })}`
    );
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) {
      return null;
    }
    throw e;
  }
}

/**
 * Get available letters that have at least one book (for alphabet bar).
 * Returns letters sorted A-Z then # (for non-alphabetic).
 */

export async function getAvailableLetters(inLibrary?: boolean, format?: string): Promise<string[]> {
  const resp: { letters: string[] } = await request(
    `/api/v1/library/books/available-letters${buildQueryString({ in_library: inLibrary, format })}`
  );
  return resp.letters;
}

// Series

export async function deleteBook(bookId: string): Promise<void> {
  return request(`/api/v1/library/books/${bookId}`, {
    method: 'DELETE'
  });
}

// List admin devices (different from library devices endpoint)

export async function getBookFiles(bookId: string): Promise<BookFilesResponse> {
  return dedup(`bookFiles:${bookId}`, () => request(`/api/v1/library/books/${bookId}/files`));
}

/**
 * Delete a specific book file
 */

export async function deleteBookFile(bookId: string, fileId: string): Promise<void> {
  await request(`/api/v1/library/books/${bookId}/files/${fileId}`, {
    method: 'DELETE'
  });
}

export async function moveBookFile(
  bookId: string,
  fileId: string,
  targetBookId: string
): Promise<void> {
  await request(`/api/v1/library/books/${bookId}/files/${fileId}/move`, {
    method: 'POST',
    body: JSON.stringify({ target_book_id: targetBookId })
  });
}

/**
 * Reject the active download for an entity and re-open for new matches.
 * POST /api/v1/admin/library/{media_type}/{entity_id}/reject-download
 */

export function getBookFileUrl(bookId: string, format?: string): string {
  const params = format ? `?format=${encodeURIComponent(format)}` : '';
  return `/api/v1/admin/books/${bookId}/file${params}`;
}

/**
 * Get saved reader progress for a book.
 */

export async function getReaderProgress(
  bookId: string
): Promise<{ progress_percent: number | null; cfi: string | null }> {
  return request(`/api/v1/admin/books/${bookId}/reader-progress`);
}

/**
 * Save reader progress for a book.
 */

export async function saveReaderProgress(
  bookId: string,
  data: {
    progress_percent: number;
    cfi?: string;
    minutes_since_last_save?: number;
    closing?: boolean;
  }
): Promise<void> {
  return request(`/api/v1/admin/books/${bookId}/reader-progress`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
}

// Kindle

export async function searchBooks(
  query: string,
  options?: { provider?: string; author?: string }
): Promise<MetadataResult[]> {
  const params: Record<string, string | undefined> = { title: query, ...options };
  const resp = await request<{ results: MetadataResult[] }>(
    `/api/v1/admin/metadata/search${buildQueryString(params)}`
  );
  return resp.results;
}

/**
 * Merge multiple video metadata search results via backend priority merge.
 * Results should be in priority order (first = highest priority).
 */
