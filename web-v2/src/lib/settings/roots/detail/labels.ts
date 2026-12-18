import type { MediaRoot, MediaRootFileLite, MediaRootStats } from '#lib/api/types.js';
import type { MediaRootFileSearchResult } from '#lib/api/media-roots.js';
import { formatBytes } from '#lib/media/format.js';
import type { Tone } from '@koblibs/ui';

export type MatchStatus = MediaRootFileLite['match_status'];
export type RootMediaType = MediaRoot['media_type'];

export const STATUS_LABEL: Record<MatchStatus, string> = {
	added: 'In library',
	identified: 'Identified',
	review: 'Ready to add',
	ambiguous: 'Several matches',
	unmatched: 'No match',
	pending: 'Waiting',
	ignored: 'Ignored'
};

export const STATUS_TONE: Record<MatchStatus, Tone> = {
	added: 'ok',
	identified: 'ok',
	review: 'want',
	ambiguous: 'bad',
	unmatched: 'bad',
	pending: 'busy',
	ignored: 'quiet'
};

/** Filter chips in the order they read best: what needs work first. */
export const STATUS_FILTERS: MatchStatus[] = [
	'review',
	'ambiguous',
	'unmatched',
	'pending',
	'added',
	'identified',
	'ignored'
];

export function statusLabel(s: string): string {
	return STATUS_LABEL[s as MatchStatus] ?? s;
}

export function statusTone(s: string): Tone {
	return STATUS_TONE[s as MatchStatus] ?? 'quiet';
}

/** Files that still need a person: resolvable from the match dialog. */
export function needsMatch(s: string): boolean {
	return (
		s === 'unmatched' ||
		s === 'ambiguous' ||
		s === 'review' ||
		s === 'pending' ||
		s === 'identified'
	);
}

export const TYPE_LABEL: Record<RootMediaType, string> = {
	tv: 'TV shows',
	movie: 'Movies',
	book: 'Books',
	audiobook: 'Audiobooks',
	sport: 'Sports'
};

export function isBookType(t: RootMediaType): boolean {
	return t === 'book' || t === 'audiobook';
}

/** What a provider search looks for, as a noun for placeholders. */
export function searchNoun(t: RootMediaType): string {
	return t === 'tv' ? 'TV shows' : t === 'sport' ? 'leagues' : isBookType(t) ? 'books' : 'movies';
}

export type RootState = 'disabled' | 'unavailable' | 'error' | 'scanning' | 'idle';

export function rootState(r: Pick<MediaRoot, 'enabled' | 'scan_status' | 'scan_error'>): RootState {
	if (!r.enabled) return 'disabled';
	if (r.scan_error?.startsWith('Directory not found:')) return 'unavailable';
	if (r.scan_status === 'error' || r.scan_error) return 'error';
	if (r.scan_status === 'scanning') return 'scanning';
	return 'idle';
}

export const ROOT_STATE_PILL: Record<RootState, { label: string; tone: Tone } | null> = {
	disabled: { label: 'Turned off', tone: 'quiet' },
	unavailable: { label: 'Folder not reachable', tone: 'bad' },
	error: { label: 'Last scan failed', tone: 'bad' },
	scanning: { label: 'Scanning', tone: 'busy' },
	idle: null
};

export interface StatItem {
	status: MatchStatus;
	label: string;
	count: number;
	tone: Tone;
}

export function statItems(stats: MediaRootStats | undefined): StatItem[] {
	if (!stats) return [];
	return STATUS_FILTERS.map((s) => ({
		status: s,
		label: STATUS_LABEL[s],
		count: stats[s] ?? 0,
		tone: STATUS_TONE[s]
	})).filter((i) => i.count > 0);
}

/** Path below the media folder, so rows don't repeat the root on every line. */
export function relativePath(path: string, root: string): string {
	const base = root.endsWith('/') ? root : root + '/';
	return path.startsWith(base) ? path.slice(base.length) : path;
}

export function parentDir(rel: string): string {
	const i = rel.lastIndexOf('/');
	return i < 0 ? '' : rel.slice(0, i);
}

function str(v: unknown): string | undefined {
	return typeof v === 'string' && v.trim() ? v : typeof v === 'number' ? String(v) : undefined;
}

/** The title the scanner read from a file, for the row's second line. */
export function interpretedTitle(
	interp: Record<string, unknown> | null | undefined
): string | undefined {
	if (!interp) return undefined;
	const name =
		str(interp.show_name) ??
		str(interp.movie_title) ??
		str(interp.series_name) ??
		str(interp.title);
	if (!name) return undefined;
	const pad = (n: unknown) => String(n).padStart(2, '0');
	if (interp.season != null && interp.episode != null)
		return `${name} S${pad(interp.season)}E${pad(interp.episode)}`;
	if (
		interp.episodes &&
		Array.isArray(interp.episodes) &&
		interp.season != null &&
		interp.episodes.length
	) {
		return `${name} S${pad(interp.season)}E${pad(interp.episodes[0])}`;
	}
	const year = str(interp.movie_year) ?? str(interp.show_year) ?? str(interp.year);
	return year ? `${name} (${year})` : name;
}

export interface FileRow {
	id: string;
	name: string;
	path: string;
	status: MatchStatus;
	title?: string;
	size: number | null;
	available: boolean;
}

export function rowFromLite(f: MediaRootFileLite): FileRow {
	return {
		id: f.id,
		name: f.file_name,
		path: f.file_path,
		status: f.match_status,
		title: interpretedTitle(f.interpretation),
		size: f.file_size,
		available: f.available
	};
}

export function rowFromSearch(r: MediaRootFileSearchResult): FileRow {
	const title =
		r.show_name ??
		r.movie_title ??
		(r.book_title && r.book_title !== r.series_name ? r.book_title : null) ??
		r.series_name ??
		undefined;
	return {
		id: r.id,
		name: r.file_name,
		path: r.file_path,
		status: r.match_status as MatchStatus,
		title,
		size: null,
		available: true
	};
}

/** Search box text the match dialog starts with, from what the scanner read. */
export function suggestedQuery(
	t: RootMediaType,
	interp: Record<string, unknown> | null | undefined
): string {
	if (!interp) return '';
	if (isBookType(t)) {
		const title = str(interp.title) ?? '';
		const author = Array.isArray(interp.authors) ? str(interp.authors[0]) : undefined;
		return [title, author].filter(Boolean).join(' ');
	}
	if (t === 'tv' || t === 'sport') {
		const name = str(interp.show_name) ?? '';
		const year = str(interp.show_year) ?? str(interp.year);
		return [name, name ? year : undefined].filter(Boolean).join(' ');
	}
	const title = str(interp.movie_title) ?? str(interp.title) ?? '';
	const year = str(interp.movie_year) ?? str(interp.year);
	return [title, title ? year : undefined].filter(Boolean).join(' ');
}

export function plural(n: number, one: string, many = one + 's'): string {
	return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

/** Starting values for "add a new title" from what the scanner read: title and
 *  year for video, title and first author for books. */
export function createDefaults(
	t: RootMediaType,
	interp: Record<string, unknown> | null | undefined
): { title: string; extra: string } {
	const i = interp ?? {};
	if (isBookType(t))
		return {
			title: str(i.title) ?? '',
			extra: (Array.isArray(i.authors) ? str(i.authors[0]) : undefined) ?? ''
		};
	if (t === 'tv' || t === 'sport')
		return { title: str(i.show_name) ?? '', extra: str(i.show_year) ?? str(i.year) ?? '' };
	return {
		title: str(i.movie_title) ?? str(i.title) ?? '',
		extra: str(i.movie_year) ?? str(i.year) ?? ''
	};
}

/** Second line of a file row: what it was read as, its folder (unless that
 *  just repeats the title), size, and whether it is missing. */
export function rowSub(row: FileRow, rootPath: string): string {
	const dir = parentDir(relativePath(row.path, rootPath));
	const leaf = dir.slice(dir.lastIndexOf('/') + 1);
	const sameAsTitle = !!row.title && (leaf === row.title || row.title.startsWith(leaf + ' S'));
	return [
		row.title,
		sameAsTitle ? '' : dir,
		row.size != null ? formatBytes(row.size) : '',
		row.available ? '' : 'missing on disk'
	]
		.filter(Boolean)
		.join(' · ');
}
