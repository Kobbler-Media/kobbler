import type { SearchBackendStatus } from '#lib/api/ops.js';
import type { MediaScope, VisionHealthSnapshot } from '#lib/api/types.js';

export type Tone = 'ok' | 'warn' | 'err' | 'muted';
export interface StatusLine {
	badge: string;
	text: string;
	tone: Tone;
	/** Raw error from the service, for the Advanced view. */
	detail?: string;
}

export function visionLine(v: VisionHealthSnapshot): StatusLine {
	switch (v.status) {
		case 'healthy':
			return {
				badge: 'Working',
				tone: 'ok',
				text: `${v.ok} of the last ${v.attempted} images were analysed.`
			};
		case 'degraded':
			return {
				badge: 'Unreliable',
				tone: 'warn',
				text: `${v.failed} of the last ${v.attempted} images could not be analysed.`,
				detail: v.last_error ?? undefined
			};
		case 'failing':
			return {
				badge: 'Failing',
				tone: 'err',
				text: 'No recent image analysed. Detection is running on audio only.',
				detail: v.last_error ?? undefined
			};
		case 'idle':
			return {
				badge: 'Idle',
				tone: 'muted',
				text: 'Set up, but nothing has been analysed recently.'
			};
		case 'disabled':
			return {
				badge: 'Off',
				tone: 'muted',
				text: 'Detection uses audio only. Full detection and an embedding service turn this on.'
			};
	}
}

const n = (x: number | null) => (x ?? 0).toLocaleString('en-US');

export function searchLine(s: SearchBackendStatus, semantic: boolean): StatusLine {
	if (!s.connected)
		return {
			badge: 'Not connected',
			tone: 'err',
			text: 'Library search is not available until it reconnects.',
			detail: s.error ?? undefined
		};
	const counts = [
		`${n(s.book_count)} books`,
		`${n(s.author_count)} authors`,
		`${n(s.series_count)} series`,
		`${n(s.genre_count)} genres`
	];
	if (semantic) counts.push(`${n(s.embedded_document_count)} titles with meaning vectors`);
	return { badge: 'Connected', tone: 'ok', text: `Indexed ${counts.join(', ')}.` };
}

export type BackfillScope = 'all' | MediaScope;
export type DetectScope = 'all' | 'movie' | 'episode';

export const BACKFILL_SCOPES: { value: BackfillScope; label: string }[] = [
	{ value: 'all', label: 'All media' },
	{ value: 'movie', label: 'Movies only' },
	{ value: 'episode', label: 'TV only' },
	{ value: 'audiobook', label: 'Audiobooks only' }
];

export const DETECT_SCOPES: { value: DetectScope; label: string }[] = [
	{ value: 'all', label: 'Movies and TV' },
	{ value: 'movie', label: 'Movies only' },
	{ value: 'episode', label: 'TV only' }
];

const SCOPE_NOUN: Record<MediaScope, string> = {
	movie: 'movies',
	episode: 'TV episodes',
	audiobook: 'audiobooks'
};

export function scopeParam<S extends string>(s: S | 'all'): Exclude<S, 'all'> | undefined {
	return s === 'all' ? undefined : (s as Exclude<S, 'all'>);
}

export function scopeTarget(s: BackfillScope | DetectScope): string {
	return s === 'all' ? 'the whole library' : `all ${SCOPE_NOUN[s]}`;
}

export function backfillResult(s: BackfillScope): string {
	return s === 'all'
		? 'Analysis queued for every file that is out of date.'
		: `Analysis queued for ${SCOPE_NOUN[s]} that are out of date.`;
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

export function skipDetectResult(r: {
	queued: number;
	failed: number;
	seasons: number;
	movies: number;
	forced: boolean;
}): string {
	if (r.queued === 0 && r.failed === 0) return 'Everything is up to date. Nothing was queued.';
	const parts: string[] = [];
	if (r.seasons > 0) parts.push(plural(r.seasons, 'season'));
	if (r.movies > 0) parts.push(plural(r.movies, 'movie'));
	let out = `Queued ${plural(r.queued, 'job')}${parts.length ? ` (${parts.join(', ')})` : ''}`;
	if (r.forced) out += ', including up-to-date items';
	out += '.';
	if (r.failed > 0) out += ` ${plural(r.failed, 'job')} could not be queued.`;
	return out;
}

export function testResult(r: {
	success: boolean;
	message: string;
	version: string | null;
}): string {
	if (!r.success) throw new Error(r.message);
	return r.version ? `Connected to Meilisearch ${r.version}.` : r.message;
}
