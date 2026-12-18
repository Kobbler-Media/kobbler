import type {
	EnrichedDownload,
	WantedBulkAction,
	WantedBulkResponse,
	WantedEntry,
	WantedEntryKind
} from '#lib/api/wanted.js';
import { joinMeta } from '#lib/media/format.js';
import { downloadMeta, progressLine, section } from './downloads.js';
import { entityHref } from './entity.js';

export type KindFilter = 'all' | 'movie' | 'show' | 'book';
export type WantedState = 'notfound' | 'downloading' | 'upgrade';
export type StateFilter = 'all' | WantedState;

export const KINDS: { id: KindFilter; label: string }[] = [
	{ id: 'all', label: 'Everything' },
	{ id: 'movie', label: 'Movies' },
	{ id: 'show', label: 'Shows' },
	{ id: 'book', label: 'Books' }
];

export const STATES: { id: StateFilter; label: string }[] = [
	{ id: 'all', label: 'Any status' },
	{ id: 'notfound', label: 'Not found' },
	{ id: 'downloading', label: 'Downloading' },
	{ id: 'upgrade', label: 'Upgrading' }
];

const KIND_OF: Record<KindFilter, WantedEntryKind | null> = {
	all: null,
	movie: 'movie',
	show: 'tv_season',
	book: 'book'
};

export interface WantedDownload {
	pct: number | null;
	fetched: number;
	size: number;
	line: string;
}

export interface WantedRow {
	key: string;
	kind: WantedEntryKind;
	id: string;
	title: string;
	sub: string;
	art: string | null;
	wantStatus: string;
	state: WantedState;
	href: string | null;
	updated: string;
	download: WantedDownload | null;
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

const BUSY = new Set(['downloading', 'ingesting']);

function seasonSub(e: WantedEntry): string {
	const name = e.is_special ? 'Specials' : `Season ${e.season_identifier}`;
	const n = e.episodes ?? 0;
	const all = e.season_episodes ?? n;
	return `${name} · ${n < all ? `${n} of ${all} episodes` : plural(n, 'episode')}`;
}

export function toRow(e: WantedEntry): WantedRow {
	return {
		key: `${e.kind}:${e.id}`,
		kind: e.kind,
		id: e.id,
		title: e.title,
		sub:
			e.kind === 'movie'
				? joinMeta('Movie', e.year)
				: e.kind === 'book'
					? joinMeta('Book', e.author, e.series)
					: seasonSub(e),
		art: e.art_url,
		wantStatus: e.want_status,
		state: BUSY.has(e.want_status) ? 'downloading' : e.has_file ? 'upgrade' : 'notfound',
		href: entityHref(e.kind, e.id),
		updated: e.updated_at,
		download: null
	};
}

const ID_FIELDS: Record<WantedEntryKind, string> = {
	book: 'book_id',
	movie: 'movie_id',
	tv_season: 'season_id'
};

/** Running downloads, summed per wanted row: a season can be fetching several episodes at once. */
export function withDownloads(
	rows: WantedRow[],
	list: EnrichedDownload[],
	now = Date.now()
): WantedRow[] {
	const running = list.filter((d) => section(d) === 'active');
	return rows.map((r) => {
		const mine = running.filter((d) => downloadMeta(d)[ID_FIELDS[r.kind]] === r.id);
		if (!mine.length) return r;
		let fetched = 0;
		let size = 0;
		for (const d of mine) {
			const s =
				d.client_progress?.total_size ?? (d.release_payload as { size?: number } | null)?.size ?? 0;
			size += s;
			fetched += ((d.progress ?? 0) / 100) * s;
		}
		const pct = size ? Math.round((fetched / size) * 1000) / 10 : null;
		const line = mine.length === 1 ? progressLine(mine[0], now) : plural(mine.length, 'download');
		return { ...r, state: 'downloading', download: { pct, fetched, size, line } };
	});
}

export function statusLabel(r: WantedRow): string {
	if (r.download?.pct != null) return `Downloading ${Math.round(r.download.pct)}%`;
	if (r.wantStatus === 'ingesting') return 'Importing';
	if (r.state === 'downloading') return 'Downloading';
	if (r.state === 'upgrade') return 'Looking for better quality';
	if (r.wantStatus === 'searching') return 'Searching now';
	if (r.wantStatus === 'search_failed') return 'Nothing found yet';
	return 'Not found yet';
}

function matches(r: WantedRow, kind: KindFilter, q: string): boolean {
	const k = KIND_OF[kind];
	if (k && r.kind !== k) return false;
	return !q || r.title.toLowerCase().includes(q) || r.sub.toLowerCase().includes(q);
}

export function filterRows(
	rows: WantedRow[],
	kind: KindFilter,
	state: StateFilter,
	q: string
): WantedRow[] {
	const needle = q.trim().toLowerCase();
	return rows.filter((r) => matches(r, kind, needle) && (state === 'all' || r.state === state));
}

export function stateCounts(
	rows: WantedRow[],
	kind: KindFilter,
	q: string
): Record<StateFilter, number> {
	const out: Record<StateFilter, number> = { all: 0, notfound: 0, downloading: 0, upgrade: 0 };
	for (const r of filterRows(rows, kind, 'all', q)) {
		out.all++;
		out[r.state]++;
	}
	return out;
}

export function kindCounts(rows: WantedRow[]): Record<KindFilter, number> {
	const out: Record<KindFilter, number> = { all: rows.length, movie: 0, show: 0, book: 0 };
	for (const r of rows) out[r.kind === 'tv_season' ? 'show' : r.kind]++;
	return out;
}

const NOUN: Record<WantedEntryKind, string> = { movie: 'movie', book: 'book', tv_season: 'season' };

/** "2 movies, 1 book · none downloading" */
export function breakdown(rows: WantedRow[]): string {
	const kinds = (['movie', 'tv_season', 'book'] as const)
		.map(
			(k) =>
				rows.filter((r) => r.kind === k).length &&
				plural(rows.filter((r) => r.kind === k).length, NOUN[k])
		)
		.filter(Boolean)
		.join(', ');
	const busy = rows.filter((r) => r.state === 'downloading').length;
	return `${kinds} · ${busy ? `${plural(busy, 'download')} running` : 'none downloading'}`;
}

const KIND_WORDS: Record<KindFilter, [string, string]> = {
	all: ['item', 'items'],
	movie: ['movie', 'movies'],
	show: ['show', 'shows'],
	book: ['book', 'books']
};
const STATE_WORD: Record<StateFilter, string> = {
	all: '',
	notfound: 'not found',
	downloading: 'downloading',
	upgrade: 'upgrading'
};

/** The "select everything this filter shows" banner. */
export function banner(
	picked: number,
	shown: number,
	kind: KindFilter,
	state: StateFilter,
	allPicked: boolean
) {
	const st = STATE_WORD[state];
	const [one, many] = KIND_WORDS[kind];
	const what = [st, shown === 1 ? one : many].filter(Boolean).join(' ');
	if (allPicked) {
		return {
			text: shown === 1 ? `The 1 ${what} is selected.` : `All ${shown} ${what} are selected.`,
			action: 'Clear selection'
		};
	}
	return {
		text: `${picked} selected. There ${shown === 1 ? 'is' : 'are'} ${shown} ${what} in this view.`,
		action: `Select all ${shown}${st ? ` ${st}` : ''}`
	};
}

export function cancelSummary(rows: WantedRow[]): { count: number; fetched: number } {
	const busy = rows.filter((r) => r.state === 'downloading');
	return { count: busy.length, fetched: busy.reduce((a, r) => a + (r.download?.fetched ?? 0), 0) };
}

const DONE: Record<WantedBulkAction, (n: number) => string> = {
	search: (n) => `Searching for ${plural(n, 'item')} now. Results land here as they come in.`,
	unwant: (n) => `Stopped looking for ${plural(n, 'item')}.`,
	cancel: (n) => `Cancelled ${plural(n, 'download')}.`
};
const NONE: Record<WantedBulkAction, string> = {
	search: 'Could not search for',
	unwant: 'Could not stop looking for',
	cancel: 'Could not cancel'
};
const SKIPPED: Record<WantedBulkAction, string> = {
	search: 'were already gone',
	unwant: 'were already gone',
	cancel: 'had nothing downloading'
};

/** What a bulk action actually did, as one toast. */
export function bulkToast(
	action: WantedBulkAction,
	res: WantedBulkResponse
): { message: string; bad: boolean } {
	const why = res.results.find((r) => r.outcome === 'failed')?.error;
	if (!res.done && res.failed) {
		return {
			message: `${NONE[action]} ${plural(res.failed, action === 'cancel' ? 'download' : 'item')}${why ? `: ${why}` : ''}`,
			bad: true
		};
	}
	const parts = [DONE[action](res.done)];
	if (res.skipped)
		parts.push(
			`${res.skipped} ${res.skipped === 1 ? SKIPPED[action].replace('were', 'was') : SKIPPED[action]}.`
		);
	if (res.failed) parts.push(`${res.failed} did not work${why ? `: ${why}` : '.'}`);
	return { message: parts.join(' '), bad: false };
}
