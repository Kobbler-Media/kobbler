import type { InboxCandidate, InboxItem, ManualCandidate } from '#lib/api/media-roots.js';
import { formatBytes, joinMeta } from '#lib/media/format.js';
import { parentDir, relativePath } from '../detail/labels.js';

/** What a file needs from a person. */
export type SortKind = 'none' | 'check' | 'dupe' | 'ready' | 'busy';
export type Confidence = 'sure' | 'likely' | 'you' | null;

export interface SortRow {
	id: string;
	item: InboxItem;
	kind: SortKind;
	confidence: Confidence;
	/** provider:provider_id of the title it matched, or null. */
	titleKey: string | null;
	season: number | null;
	episodes: number[];
	/** Relative folder inside the media folder, '' for its top level. */
	folder: string;
	quality: string;
	why: string;
}

const SURE = 0.85;

function num(v: unknown): number | null {
	return typeof v === 'number' && Number.isFinite(v)
		? v
		: typeof v === 'string' && /^\d+$/.test(v)
			? Number(v)
			: null;
}

export function titleKey(c: InboxCandidate | null): string | null {
	return c && c.provider && c.provider_id !== '' && c.provider_id != null
		? `${c.provider}:${c.provider_id}`
		: null;
}

function resolution(interp: Record<string, unknown> | null): string {
	const raw = (interp?.raw ?? {}) as Record<string, unknown>;
	const r = raw.resolution ?? raw.screen_size ?? raw.quality;
	return typeof r === 'string' ? r.replace(/^2160p$/i, '4K') : '';
}

export function toRow(item: InboxItem, rootPath: string): SortRow {
	const interp = item.interpretation ?? {};
	const c = item.candidate;
	const placed = interp.placed_by_user === true || c?.resolved === true;
	const conf = typeof c?.confidence === 'number' ? c.confidence : null;
	let kind: SortKind;
	let confidence: Confidence = null;
	let why: string;
	if (item.match_status === 'pending' || item.match_status === 'identified') {
		kind = 'busy';
		why = 'Still being matched';
	} else if (!c || item.match_status === 'unmatched') {
		kind = 'none';
		why = 'Nothing in the name says what this is';
	} else if (item.match_status === 'ambiguous') {
		kind = 'check';
		confidence = 'likely';
		why =
			item.candidate_count > 1
				? `${item.candidate_count} titles could fit. Pick one.`
				: 'Not sure this is the right title';
	} else if (placed) {
		kind = 'ready';
		confidence = 'you';
		why = 'You placed this one';
	} else if (conf == null || conf >= SURE) {
		kind = 'ready';
		confidence = 'sure';
		why =
			interp.season != null
				? 'Season and episode are in the name'
				: 'Title and year are in the name';
	} else {
		kind = 'check';
		confidence = 'likely';
		why = `A likely match, ${Math.round(conf * 100)}% sure`;
	}
	const episodes = Array.isArray(interp.episodes)
		? interp.episodes.map(num).filter((n): n is number => n != null)
		: [];
	return {
		id: item.id,
		item,
		kind,
		confidence,
		titleKey: titleKey(c),
		season: num(interp.season),
		episodes,
		folder: parentDir(relativePath(item.file_path, rootPath)),
		quality: joinMeta(
			resolution(interp),
			item.file_size != null ? formatBytes(item.file_size) : ''
		),
		why
	};
}

/** Two waiting files for the same episode of the same show: both become 'dupe'. */
export function markDuplicates(rows: SortRow[]): SortRow[] {
	const seen = new Map<string, number>();
	const key = (r: SortRow) =>
		r.titleKey && r.season != null && r.episodes.length && r.kind !== 'none' && r.kind !== 'busy'
			? `${r.titleKey}|${r.season}|${r.episodes[0]}`
			: null;
	for (const r of rows) {
		const k = key(r);
		if (k) seen.set(k, (seen.get(k) ?? 0) + 1);
	}
	return rows.map((r) => {
		const k = key(r);
		return k && (seen.get(k) ?? 0) > 1 ? { ...r, kind: 'dupe' } : r;
	});
}

export const FILTERS: { id: SortKind | 'all'; label: string }[] = [
	{ id: 'all', label: 'Everything' },
	{ id: 'none', label: "Couldn't place" },
	{ id: 'check', label: 'Worth a check' },
	{ id: 'dupe', label: 'Two files, one episode' },
	{ id: 'ready', label: 'Ready' },
	{ id: 'busy', label: 'Still matching' }
];

export function filterCounts(
	rows: SortRow[]
): { id: SortKind | 'all'; label: string; count: number }[] {
	return FILTERS.map((f) => ({
		...f,
		count: f.id === 'all' ? rows.length : rows.filter((r) => r.kind === f.id).length
	})).filter((f) => f.id === 'all' || f.count > 0);
}

export interface ShowGroup {
	key: string;
	title: string;
	year: number | null;
	art: string | null;
	/** No show yet: files grouped by the folder they came from. */
	unplaced: boolean;
	candidate: InboxCandidate | null;
	rows: SortRow[];
	seasons: number[];
}

function byEpisode(a: SortRow, b: SortRow): number {
	return (
		(a.season ?? -1) - (b.season ?? -1) ||
		(a.episodes[0] ?? 0) - (b.episodes[0] ?? 0) ||
		a.item.file_name.localeCompare(b.item.file_name, undefined, { numeric: true })
	);
}

/** Unplaced folders first (they need the most), then shows by title. */
export function showGroups(rows: SortRow[]): ShowGroup[] {
	const groups = new Map<string, ShowGroup>();
	for (const r of rows) {
		const c = r.item.candidate;
		const key = r.titleKey && r.kind !== 'none' ? r.titleKey : `folder:${r.folder}`;
		let g = groups.get(key);
		if (!g) {
			const unplaced = key.startsWith('folder:');
			g = {
				key,
				title: unplaced
					? r.folder.split('/').pop() || 'Top of the folder'
					: (c?.title ?? 'Unknown'),
				year: unplaced ? null : num(c?.year),
				art: unplaced ? null : (c?.poster_url ?? c?.cover_url ?? null),
				unplaced,
				candidate: unplaced ? null : c,
				rows: [],
				seasons: []
			};
			groups.set(key, g);
		}
		g.rows.push(r);
	}
	return [...groups.values()]
		.map((g) => ({
			...g,
			rows: g.rows.sort(byEpisode),
			seasons: [...new Set(g.rows.map((r) => r.season).filter((s): s is number => s != null))].sort(
				(a, b) => a - b
			)
		}))
		.sort((a, b) => Number(b.unplaced) - Number(a.unplaced) || a.title.localeCompare(b.title));
}

/** Rows a person decides on in one go: every row, with duplicates folded into one entry per episode. */
export type Entry = { type: 'file'; row: SortRow } | { type: 'dupe'; key: string; rows: SortRow[] };

export function entries(rows: SortRow[]): Entry[] {
	const out: Entry[] = [];
	const dupes = new Map<string, SortRow[]>();
	for (const r of rows) {
		if (r.kind !== 'dupe') {
			out.push({ type: 'file', row: r });
			continue;
		}
		const k = `${r.season}|${r.episodes[0]}`;
		const list = dupes.get(k);
		if (list) list.push(r);
		else {
			const fresh = [r];
			dupes.set(k, fresh);
			out.push({ type: 'dupe', key: k, rows: fresh });
		}
	}
	return out;
}

export function episodeLabel(r: SortRow): string {
	if (!r.episodes.length) return r.season === 0 ? 'Special' : '?';
	const [a, ...rest] = r.episodes;
	return rest.length ? `E${a}+${rest[rest.length - 1]}` : r.season === 0 ? `Special ${a}` : `E${a}`;
}

/** The better of two files: bigger picture first, then the bigger file. */
export function better(rows: SortRow[]): SortRow {
	const px = (r: SortRow) => {
		const m = /(\d{3,4})p|4k/i.exec(r.quality);
		return m ? (m[1] ? Number(m[1]) : 2160) : 0;
	};
	return [...rows].sort(
		(a, b) => px(b) - px(a) || (b.item.file_size ?? 0) - (a.item.file_size ?? 0)
	)[0];
}

export interface Range {
	start: number;
	end: number;
}

/** "Episodes 7 to 10", or a warning when the run is longer than the season. */
export function placeNote(
	start: number,
	count: number,
	seasonLength: number | null
): { text: string; over: boolean } {
	const end = start + count - 1;
	if (seasonLength != null && end > seasonLength)
		return { text: `The season has ${seasonLength} episodes. This runs past the end.`, over: true };
	if (count === 1) return { text: `Episode ${start}`, over: false };
	return { text: `Episodes ${start} to ${end}`, over: false };
}

export interface AudioFolder {
	key: string;
	label: string;
	books: AudioBook[];
	files: number;
}

export interface AudioBook {
	key: string;
	title: string;
	authors: string;
	art: string | null;
	candidate: InboxCandidate | null;
	rows: SortRow[];
}

const natural = (a: SortRow, b: SortRow) =>
	a.item.file_name.localeCompare(b.item.file_name, undefined, { numeric: true });

/** Audiobook files by the folder they arrived in, then by the book each file matched. */
export function audioFolders(rows: SortRow[]): AudioFolder[] {
	const folders = new Map<string, SortRow[]>();
	for (const r of rows) folders.set(r.folder, [...(folders.get(r.folder) ?? []), r]);
	return [...folders.entries()]
		.map(([folder, rs]) => {
			const books = new Map<string, AudioBook>();
			for (const r of rs.sort(natural)) {
				const key = r.titleKey ?? 'unknown';
				let b = books.get(key);
				if (!b) {
					const c = r.titleKey ? r.item.candidate : null;
					b = {
						key,
						title: c?.title ?? 'Unknown book',
						authors: (c?.authors ?? []).join(', '),
						art: c?.cover_url ?? c?.poster_url ?? null,
						candidate: c,
						rows: []
					};
					books.set(key, b);
				}
				b.rows.push(r);
			}
			return {
				key: folder,
				label: folder.split('/').pop() || 'Top of the folder',
				books: [...books.values()],
				files: rs.length
			};
		})
		.sort((a, b) => a.label.localeCompare(b.label));
}

/** Ready when every file matched a book with confidence. */
export function folderStatus(f: AudioFolder): { label: string; tone: 'ok' | 'want' | 'bad' } {
	const rows = f.books.flatMap((b) => b.rows);
	if (f.books.some((b) => !b.candidate)) return { label: "Couldn't tell", tone: 'bad' };
	if (f.books.length > 1) return { label: 'Check the split', tone: 'want' };
	if (rows.every((r) => r.kind === 'ready')) return { label: 'Ready', tone: 'ok' };
	return { label: 'Check', tone: 'want' };
}

/** A stored match, sent back as the match for other files. */
export function asManual(c: InboxCandidate): ManualCandidate {
	return {
		provider: c.provider,
		provider_id: String(c.provider_id),
		title: c.title,
		year: c.year ?? null,
		identifiers: c.identifiers ?? undefined,
		authors: c.authors ?? undefined,
		poster_url: c.poster_url ?? undefined,
		cover_url: c.cover_url ?? undefined
	};
}
