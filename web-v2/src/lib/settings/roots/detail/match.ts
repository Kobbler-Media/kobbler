import type { MatchCandidate } from '#lib/api/types.js';

/** One pickable provider result, whatever search produced it. */
export interface Pick {
	key: string;
	provider: string;
	provider_id: string;
	title: string;
	year: number | null;
	art: string | null;
	sub: string;
	/** 0..1 from the matcher, only for stored candidates. */
	confidence: number | null;
}

const PROVIDER_LABEL: Record<string, string> = {
	tmdb: 'TMDB',
	tvdb: 'TVDB',
	hardcover: 'Hardcover',
	googlebooks: 'Google Books',
	google_books: 'Google Books',
	openlibrary: 'Open Library',
	open_library: 'Open Library',
	thesportsdb: 'TheSportsDB',
	audible: 'Audible',
	sidecar: 'File details',
	library: 'Your library'
};

export function providerLabel(p: string): string {
	return PROVIDER_LABEL[p.toLowerCase()] ?? p;
}

function yearOf(v: unknown): number | null {
	if (typeof v === 'number' && Number.isFinite(v)) return v;
	if (typeof v === 'string') {
		const n = parseInt(v.slice(0, 4), 10);
		return Number.isFinite(n) ? n : null;
	}
	return null;
}

function join(...parts: (string | number | null | undefined | false)[]): string {
	return parts.filter((p) => p !== null && p !== undefined && p !== false && p !== '').join(' · ');
}

export function pickFromCandidate(c: MatchCandidate, i: number): Pick {
	return {
		key: `c:${c.provider}:${c.provider_id}:${i}`,
		provider: c.provider,
		provider_id: String(c.provider_id ?? ''),
		title: c.title,
		year: yearOf(c.year),
		art: c.poster_url ?? c.cover_url ?? null,
		sub: join(c.authors?.join(', '), yearOf(c.year), providerLabel(c.provider)),
		confidence: typeof c.confidence === 'number' ? c.confidence : null
	};
}

export interface BulkOutcome {
	/** Added to the library. */
	resolved: number;
	/** Identified but left for review (the folder doesn't add on its own). */
	reviewed: number;
	failed: number;
}

/** bulk-resolve / bulk-manual-resolve / match-to-library jobs report these counts. */
export function bulkOutcome(result: Record<string, unknown> | null | undefined): BulkOutcome {
	const n = (v: unknown) => (typeof v === 'number' ? v : 0);
	return {
		resolved: n(result?.resolved),
		reviewed: n(result?.reviewed),
		failed: n(result?.failed)
	};
}

export function bulkMessage(o: BulkOutcome): string {
	const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;
	const parts: string[] = [];
	if (o.resolved) parts.push(`Added ${files(o.resolved)} to the library`);
	if (o.reviewed) parts.push(`${parts.length ? 'identified' : 'Identified'} ${files(o.reviewed)}`);
	if (o.failed)
		parts.push(
			`${parts.length ? '' : 'Could not match '}${files(o.failed)}${parts.length ? ' failed' : ''}`
		);
	return parts.length ? parts.join(', ') + '.' : 'Nothing changed.';
}

/** A row in a pick list. */
export interface PickItem {
	key: string;
	title: string;
	sub: string;
	art: string | null;
	badge?: string;
}

export function pickItem(p: Pick): PickItem {
	return {
		key: p.key,
		title: p.title,
		sub: p.sub,
		art: p.art,
		badge: p.confidence != null ? `${Math.round(p.confidence * 100)}% sure` : undefined
	};
}
