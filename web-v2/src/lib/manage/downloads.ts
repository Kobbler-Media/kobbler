import type { EnrichedDownload } from '#lib/api/wanted.js';
import type { KobloadDownloadEvent } from '#lib/api/types.js';
import type { Tone } from '@koblibs/ui';
import { formatBytes } from '#lib/media/format.js';
import { entityHref } from './entity.js';
import { until } from './time.js';

export type Section = 'active' | 'completed' | 'failed';

export const ACTIVE_STATUSES = ['pending', 'queued', 'searching', 'downloading', 'processing'];
const ACTIVE = new Set(ACTIVE_STATUSES);
const DONE = new Set(['completed', 'imported', 'needs_review']);
const FAILED = new Set(['failed', 'error']);

export function section(d: Pick<EnrichedDownload, 'status' | 'callback_error'>): Section | null {
	if (ACTIVE.has(d.status)) return 'active';
	// A download that finished but could not be handed to the library is a
	// failure the user has to act on, so it counts and lists with the failures.
	if (d.status === 'completed' && d.callback_error) return 'failed';
	if (DONE.has(d.status)) return 'completed';
	if (FAILED.has(d.status)) return 'failed';
	return null;
}

/** Tab counts come from the same split the tabs list, so they always agree. */
export function split(list: EnrichedDownload[]): Record<Section, EnrichedDownload[]> {
	const out: Record<Section, EnrichedDownload[]> = { active: [], completed: [], failed: [] };
	for (const d of list) {
		const s = section(d);
		if (s) out[s].push(d);
	}
	return out;
}

export const canCancel = (d: EnrichedDownload) => ACTIVE.has(d.status) && d.status !== 'processing';
export const canRetry = (d: EnrichedDownload) => FAILED.has(d.status);
export const ingestFailed = (d: EnrichedDownload) => d.status === 'completed' && !!d.callback_error;

export function statusPill(d: EnrichedDownload): { label: string; tone: Tone } {
	if (ingestFailed(d)) return { label: 'Import failed', tone: 'bad' };
	switch (d.status) {
		case 'downloading':
			return {
				label: d.progress != null ? `Downloading ${Math.round(d.progress)}%` : 'Downloading',
				tone: 'busy'
			};
		case 'searching':
			return { label: 'Searching', tone: 'want' };
		case 'queued':
		case 'pending':
			return { label: 'Queued', tone: 'quiet' };
		case 'processing':
			return { label: 'Importing', tone: 'busy' };
		case 'needs_review':
			return { label: 'Waiting in ingest', tone: 'want' };
		case 'completed':
		case 'imported':
			return { label: 'In your library', tone: 'ok' };
		default:
			return { label: 'Failed', tone: 'bad' };
	}
}

/** A download's metadata with Kobload's original_metadata folded in. */
export function downloadMeta(d: EnrichedDownload): Record<string, unknown> {
	const m = (d.metadata ?? {}) as Record<string, unknown>;
	const orig = (m.original_metadata ?? {}) as Record<string, unknown>;
	return { ...orig, ...m };
}

/** The library entity a download is for, as the reject endpoint names it. */
export function rejectTarget(
	d: EnrichedDownload
): { type: 'book' | 'movie' | 'tv_episode' | 'tv_season'; id: string } | null {
	const m = downloadMeta(d);
	const pick = (k: string) => (typeof m[k] === 'string' ? (m[k] as string) : null);
	const book = pick('book_id');
	if (book) return { type: 'book', id: book };
	const movie = pick('movie_id');
	if (movie) return { type: 'movie', id: movie };
	const ep = pick('episode_id');
	if (ep) return { type: 'tv_episode', id: ep };
	const season = pick('season_id');
	if (season) return { type: 'tv_season', id: season };
	return null;
}

/** Enriched media for TV downloads carries the show id whatever the grain. */
export function mediaHref(d: EnrichedDownload): string | null {
	if (!d.media) return null;
	const m = downloadMeta(d);
	if (m.book_id) return entityHref('book', d.media.id);
	if (m.movie_id) return entityHref('movie', d.media.id);
	if (m.episode_id || m.season_id || m.show_id) return entityHref('tv_show', d.media.id);
	return entityHref('book', d.media.id);
}

export function progressLine(d: EnrichedDownload, now = Date.now()): string {
	const size =
		d.client_progress?.total_size ?? (d.release_payload as { size?: number } | null)?.size ?? null;
	const parts: string[] = [];
	if (d.progress != null && size)
		parts.push(`${formatBytes((d.progress / 100) * size)} of ${formatBytes(size)}`);
	else if (size) parts.push(formatBytes(size));
	if (d.client_progress?.download_rate)
		parts.push(`${formatBytes(d.client_progress.download_rate)}/s`);
	const eta = until(d.client_progress?.eta_time, now);
	if (eta) parts.push(`${eta} left`);
	return parts.join(' · ');
}

/** Folds SSE events into the list. Snapshots carry no media enrichment, so
 *  media already fetched is kept by id. */
export function applyEvent(list: EnrichedDownload[], e: KobloadDownloadEvent): EnrichedDownload[] {
	const media = new Map(list.map((d) => [d.id, d.media]));
	if (e.kind === 'kobload_download_snapshot') {
		return e.downloads.map((d) => ({ ...d, media: media.get(d.id) ?? null }));
	}
	const next = { ...e.download, media: media.get(e.download.id) ?? null };
	const i = list.findIndex((d) => d.id === next.id);
	if (i === -1) return [next, ...list];
	return [...list.slice(0, i), next, ...list.slice(i + 1)];
}

/** Adds rows not already listed, keeping the order they came in. */
export function mergeDownloads(
	list: EnrichedDownload[],
	more: EnrichedDownload[]
): EnrichedDownload[] {
	const have = new Set(list.map((d) => d.id));
	return [...list, ...more.filter((d) => !have.has(d.id))];
}
