// Audiobook API · Audiobook Chapter Management · Transcription & Text Search · Read-Along · Audiobook Bookmarks
// Ported from the old web's src/lib/api/client.ts.

import { ApiError, apiFetch, buildQueryString, request } from './client.js';
import type { Book, PaginatedResponse, PlaybackLoudness, TranscriptBacklog, UnifiedChapter } from './types.js';
import type { TtsStatus } from './voices.js';

export function getAudioStreamUrl(bookId: string, fileId: string): string {
  return `/api/v1/admin/books/${bookId}/audio/${fileId}?container=mp4`;
}

/** A file's waveform as the server stores it (see audiobook/peaks.ts), or
 *  null when it has none yet. */
export async function getAudioPeaks(bookId: string, fileId: string): Promise<ArrayBuffer | null> {
  const res = await apiFetch(`/api/v1/admin/books/${bookId}/audio/${fileId}/peaks`);
  if (res.status === 404) return null;
  if (!res.ok) throw new ApiError(res.status, 'Could not load the waveform');
  return await res.arrayBuffer();
}

export interface AudioPosition {
  file_id: string;
  position_seconds: number;
  progress_percent: number;
}

/** The listener's saved place, or null before they first press play. */

export async function getAudioPosition(bookId: string): Promise<AudioPosition | null> {
  const p: Partial<Record<keyof AudioPosition, unknown>> = await request(
    `/api/v1/admin/books/${bookId}/audio-position`
  );
  return typeof p?.file_id === 'string' && typeof p.position_seconds === 'number'
    ? (p as AudioPosition)
    : null;
}

/** `keepalive` lets the save outlive the page, for pagehide and tab close. */

export async function saveAudioPosition(
  bookId: string,
  data: AudioPosition,
  keepalive = false
): Promise<void> {
  await request(`/api/v1/admin/books/${bookId}/audio-position`, {
    method: 'PUT',
    body: JSON.stringify(data),
    keepalive
  });
}

export interface AudioTrackFile extends PlaybackLoudness {
  id: string;
  file_index: number;
  format: string;
  file_name: string;
  file_size: number;
  duration_seconds: number | null;
  available: boolean;
  release_title: string | null;
  intro_end_seconds?: number | null;
  outro_start_seconds?: number | null;
  order_manual: boolean;
}

export async function listAudioFiles(bookId: string): Promise<AudioTrackFile[]> {
  return request(`/api/v1/admin/books/${bookId}/audio-files`);
}

export async function setAudioFileOrder(bookId: string, fileIds: string[]): Promise<void> {
  await request(`/api/v1/admin/books/${bookId}/audio-files/order`, {
    method: 'PUT',
    body: JSON.stringify({ file_ids: fileIds })
  });
}

export interface AudiobookDetailsPatch {
  title: string;
  authors: { name: string }[];
  narrator: string;
  is_abridged: boolean;
  series_name: string | null;
  series_index: number | null;
  publisher: string;
  pubdate: string;
  genres: string[];
  description: string;
}

/** The book PATCH with the audiobook fields (narrator, abridged) the shared
 *  updateBook wrapper doesn't carry. */

export async function updateAudiobookDetails(bookId: string, patch: AudiobookDetailsPatch): Promise<void> {
  await request(`/api/v1/library/books/${bookId}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export async function listAudiobooks(options: {
  cursor?: string;
  limit?: number;
  search?: string;
  sort?: 'title' | 'created_at';
}): Promise<PaginatedResponse<Book>> {
  return request(
    `/api/v1/library/books${buildQueryString({ ...options, format: 'audiobook', in_library: true })}`
  );
}

// Audiobook Chapter Management


/** Get unified chapter timeline for a book (all files, with global timestamps). */

export async function getBookChapters(bookId: string): Promise<UnifiedChapter[]> {
  return await request(`/api/v1/admin/books/${bookId}/chapters`);
}

/** Bulk replace all chapters for a single audio file. */

export async function replaceFileChapters(
  bookId: string,
  fileId: string,
  chapters: Array<{
    chapter_index: number;
    title: string | null;
    start_seconds: number;
    end_seconds: number;
  }>
): Promise<void> {
  await request(`/api/v1/admin/books/${bookId}/audio/${fileId}/chapters`, {
    method: 'PUT',
    body: JSON.stringify(chapters)
  });
}

/** Auto-generate one chapter per file for multi-file audiobooks. */

export async function generateChapters(
  bookId: string,
  force = false
): Promise<{ generated: number }> {
  const query = force ? '?force=true' : '';
  return await request(`/api/v1/admin/books/${bookId}/generate-chapters${query}`, {
    method: 'POST'
  });
}

/** Enqueue audiobook probe job (ffprobe + chapter extraction). */

export async function probeAudioFiles(bookId: string): Promise<void> {
  await request(`/api/v1/admin/books/${bookId}/probe-audio`, {
    method: 'POST'
  });
}

/** Fetch chapters from Audnexus by ASIN. */

export async function fetchAudnexusChapters(
  bookId: string,
  asin: string
): Promise<UnifiedChapter[]> {
  return await request(`/api/v1/admin/books/${bookId}/fetch-chapters`, {
    method: 'POST',
    body: JSON.stringify({ asin })
  });
}

// Transcription & Text Search

export interface TranscriptSegment {
  id: string;
  file_id: string;
  segment_index: number;
  start_seconds: number;
  end_seconds: number;
  text: string;
  chapter_title?: string;
}

export interface TranscriptSearchResult {
  id: string;
  book_id: string;
  source_type: 'audio' | 'ebook';
  file_id: string;
  segment_index: number;
  start_seconds?: number;
  cfi?: string;
  text: string;
  book_title: string;
  chapter_title?: string;
}

export interface SyncPositionResult {
  cfi?: string;
  file_id?: string;
  seconds?: number;
  text_snippet: string;
  confidence: number;
}

/** Enqueue audiobook transcription job. */

export async function transcribeAudiobook(bookId: string): Promise<void> {
  await request(`/api/v1/admin/books/${bookId}/transcribe`, {
    method: 'POST'
  });
}

/** Enqueue ebook text extraction job. */

export async function extractEbookText(bookId: string): Promise<void> {
  await request(`/api/v1/admin/books/${bookId}/extract-text`, {
    method: 'POST'
  });
}

export async function getTranscriptBacklog(): Promise<TranscriptBacklog> {
  return await request('/api/v1/admin/books/transcript-backlog');
}

/** Re-transcribe every missing or outdated transcript, a day of audio per batch. */

export async function startTranscriptRefresh(): Promise<{ job_id: string }> {
  return await request('/api/v1/admin/books/bulk-transcribe', {
    method: 'POST'
  });
}

/** Bulk chapter detection for all books with transcripts. */

export async function bulkChapterDetect(): Promise<{ queued: number }> {
  return await request('/api/v1/admin/books/bulk-chapter-detect', {
    method: 'POST'
  });
}

/** Bulk chapter re-detection for books with detected chapters. */

export async function bulkRedetectChapters(): Promise<{ queued: number }> {
  return await request('/api/v1/admin/books/bulk-redetect-chapters', {
    method: 'POST'
  });
}

/** Detect chapters for a single book (silence analysis). */

export async function detectChapters(bookId: string): Promise<void> {
  return await request(`/api/v1/admin/books/${bookId}/detect-chapters`, {
    method: 'POST'
  });
}

/** Detect text-cue chapters from transcript for a single book. */

export async function detectTextChapters(bookId: string): Promise<void> {
  return await request(`/api/v1/admin/books/${bookId}/detect-text-chapters`, {
    method: 'POST'
  });
}

/** Bulk ebook text extraction for all books with ebook files but no segments. */

export async function bulkEbookExtract(): Promise<{ queued: number }> {
  return await request('/api/v1/admin/books/bulk-ebook-extract', {
    method: 'POST'
  });
}

/**
 * Check every converted ebook for damage an older conversion left behind, and
 * re-make the broken ones. Pass `dryRun` to report without rewriting anything.
 * Runs as a job; the result lists what it found.
 */

export async function repairEbooks(dryRun = false): Promise<{ job_id: string; dry_run: boolean }> {
  return await request(`/api/v1/admin/books/repair-ebooks?dry_run=${dryRun}`, {
    method: 'POST'
  });
}

export async function repairAudiobookChapters(
  dryRun = false
): Promise<{ job_id: string; dry_run: boolean }> {
  return await request(`/api/v1/admin/books/repair-audiobook-chapters?dry_run=${dryRun}`, {
    method: 'POST'
  });
}

/**
 * Run the KEPUB catch-up now rather than waiting for its schedule. `outstanding`
 * is how many synced books were missing a KEPUB when asked. The Kobo prefers
 * KEPUB, so those books re-download — and full-page images come back scaled to
 * the screen rather than sitting at their own pixel size.
 */

export async function kepubifySynced(): Promise<{ job_id: string; outstanding: number }> {
  return await request('/api/v1/admin/books/kepubify-synced', {
    method: 'POST'
  });
}

/** Check if a book has transcript segments. */

export async function hasTranscript(bookId: string): Promise<{
  has_audio_transcript: boolean;
  has_ebook_segments: boolean;
  transcript_mode: string;
  full_cast_available: boolean;
}> {
  return await request(`/api/v1/admin/books/${bookId}/transcript/status`);
}

/** Get all transcript segments for a book. */


/** Search transcript segments for a book (hybrid keyword + semantic). */

export async function searchTranscript(
  bookId: string,
  query: string
): Promise<TranscriptSearchResult[]> {
  const q = encodeURIComponent(query);
  return await request(`/api/v1/admin/books/${bookId}/transcript/search?q=${q}`);
}

/** Search transcripts across all books. */

export async function searchAllTranscripts(query: string): Promise<TranscriptSearchResult[]> {
  const q = encodeURIComponent(query);
  return await request(`/api/v1/admin/search/transcripts?q=${q}`);
}

// TTS

export interface ReadAlongSyncPoint {
  audio_file_id: string;
  audio_seconds: number;
  ebook_file_id: string;
  ebook_cfi: string;
  /** Where the point falls in the app's reader pack. */
  position: { chapter: number; block: number; offset: number } | null;
  confidence: number;
}

export interface ReadAlongTranscriptSegment {
  id: string;
  file_id: string;
  segment_index: number;
  start_seconds: number;
  end_seconds: number;
  text: string;
}

export interface ReadAlongData {
  sync_points: ReadAlongSyncPoint[];
  transcript_segments: ReadAlongTranscriptSegment[];
  audio_file_ids: string[];
  has_ebook_segments: boolean;
}

/** Get TTS engine status and available voices. */

export async function getTtsStatus(): Promise<TtsStatus> {
  return await request('/api/v1/admin/tts/status');
}

/** Get read-along data (sync points + transcript) for a book. */

export async function getReadAlongData(bookId: string): Promise<ReadAlongData> {
  return await request(`/api/v1/admin/books/${bookId}/read-along-data`);
}

/** Get transcript segments for a book (read-along format). */

export async function getTranscriptSegments(bookId: string): Promise<ReadAlongTranscriptSegment[]> {
  return await request(`/api/v1/admin/books/${bookId}/transcript/segments`);
}

// Audiobook Bookmarks

export interface AudiobookBookmark {
  id: string;
  audiobook_file_id: string | null;
  position_seconds: number;
  note: string | null;
  created_at: string;
}

/** List all bookmarks for a book. */

export async function listBookmarks(bookId: string): Promise<AudiobookBookmark[]> {
  return request(`/api/v1/admin/books/${bookId}/bookmarks`);
}

/** Create a bookmark at a position in a book. */

export async function createBookmark(
  bookId: string,
  data: {
    file_id?: string;
    position_seconds: number;
    note?: string;
  }
): Promise<{ id: string }> {
  return request(`/api/v1/admin/books/${bookId}/bookmarks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
}

/** Delete a bookmark. */

export async function deleteBookmark(bookId: string, bookmarkId: string): Promise<void> {
  await request(`/api/v1/admin/books/${bookId}/bookmarks/${bookmarkId}`, {
    method: 'DELETE'
  });
}

// Voice Presets
