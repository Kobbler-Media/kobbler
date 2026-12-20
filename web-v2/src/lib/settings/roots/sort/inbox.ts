import type { InboxCandidate, InboxItem, ManualCandidate } from '#lib/api/media-roots.js';
import type { MediaRootFileLite } from '#lib/api/types.js';
import { formatBytes, joinMeta } from '#lib/media/format.js';
import { parentDir, relativePath, type RootMediaType } from '../detail/labels.js';
import { guessFile, normTitle, type Guess } from './guess.js';

/** What a file needs from a person; `added` and `ignored` need nothing. */
export type SortKind = 'none' | 'check' | 'ready' | 'busy' | 'added' | 'ignored';
export type Confidence = 'sure' | 'likely' | 'you' | null;

export interface SortRow {
	id: string;
	item: InboxItem;
	kind: SortKind;
	confidence: Confidence;
	/** provider:provider_id of the title it matched, or null. */
	titleKey: string | null;
	guess: Guess;
	/** The match's title, else the one read from its name or folders. */
	title: string | null;
	year: number | null;
	season: number | null;
	episodes: number[];
	/** Relative folder inside the media folder, '' for its top level. */
	folder: string;
	quality: string;
	why: string;
	/** Files sharing this key are the same episode, film or copy. */
	dupe: string | null;
}

const SURE = 0.85;

export function num(v: unknown): number | null {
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

function numbering(season: number | null, episodes: number[]): string {
	const ep = episodes.length
		? `episode ${episodes[0]}${episodes.length > 1 ? ` to ${episodes[episodes.length - 1]}` : ''}`
		: '';
	return [season != null ? `season ${season}` : '', ep].filter(Boolean).join(' ');
}

const NAMELESS = {
	random: 'The name is random letters and numbers, and its folders do not name a title.',
	camera: 'The name looks like a camera or phone recording, and its folders do not name a title.',
	numbered: 'The name is only a number, and its folders do not name a title.',
	plain: 'Nothing in the name or its folders says what this is.'
} as const;

function whyUnplaced(g: Guess): string {
	const n = numbering(g.season, g.episodes);
	if (g.title)
		return `The ${g.from} says "${g.title}"${n ? `, ${n}` : ''}, but the scan found no match for it.`;
	return n
		? `The name says ${n}, but neither it nor its folders name a title.`
		: NAMELESS[g.nameless ?? 'plain'];
}

function judge(item: InboxItem, g: Guess): Pick<SortRow, 'kind' | 'confidence' | 'why'> {
	const interp = item.interpretation ?? {};
	const c = item.candidate;
	const conf = typeof c?.confidence === 'number' ? c.confidence : null;
	if (item.match_status === 'pending' || item.match_status === 'identified')
		return { kind: 'busy', confidence: null, why: 'Still being matched' };
	if (!c || item.match_status === 'unmatched')
		return { kind: 'none', confidence: null, why: whyUnplaced(g) };
	if (item.match_status === 'ambiguous')
		return {
			kind: 'check',
			confidence: 'likely',
			why:
				item.candidate_count > 1
					? `${item.candidate_count} titles could fit. Pick one.`
					: 'Not sure this is the right title'
		};
	if (interp.placed_by_user === true || c.resolved === true)
		return { kind: 'ready', confidence: 'you', why: 'You placed this one' };
	if (conf == null || conf >= SURE)
		return {
			kind: 'ready',
			confidence: 'sure',
			why:
				interp.season != null
					? 'Season and episode are in the name'
					: 'Title and year are in the name'
		};
	return {
		kind: 'check',
		confidence: 'likely',
		why: `A likely match, ${Math.round(conf * 100)}% sure`
	};
}

export function toRow(item: InboxItem, rootPath: string, type: RootMediaType): SortRow {
	const interp = item.interpretation ?? {};
	const rel = relativePath(item.file_path, rootPath);
	const guess = guessFile(rel, type);
	if (!guess.title && (type === 'book' || type === 'audiobook') && typeof interp.title === 'string')
		guess.title = interp.title;
	const verdict = judge(item, guess);
	const raw = (interp.raw ?? {}) as Record<string, unknown>;
	const scanned = raw.resolution ?? raw.screen_size;
	if (!guess.resolution && typeof scanned === 'string')
		guess.resolution = scanned.replace(/^2160p$/i, '4K');
	const matched = verdict.kind === 'none' ? null : item.candidate;
	const read = Array.isArray(interp.episodes)
		? interp.episodes.map(num).filter((n): n is number => n != null)
		: [];
	const trustScan = interp.placed_by_user === true || !guess.episodes.length;
	return {
		id: item.id,
		item,
		...verdict,
		titleKey: titleKey(item.candidate),
		guess,
		title: matched?.title ?? guess.title,
		year: matched ? num(matched.year) : guess.year,
		season: trustScan ? (num(interp.season) ?? guess.season) : (guess.season ?? num(interp.season)),
		episodes: trustScan ? read : guess.episodes,
		folder: parentDir(rel),
		quality: joinMeta(guess.resolution, item.file_size != null ? formatBytes(item.file_size) : ''),
		dupe: null
	};
}

/** A file already dealt with, for the folder page's full list. */
export function toSettledRow(f: MediaRootFileLite, rootPath: string, type: RootMediaType): SortRow {
	const row = toRow(
		{ ...f, match_status: 'unmatched', candidate: null, candidate_count: 0 },
		rootPath,
		type
	);
	return f.match_status === 'added'
		? { ...row, kind: 'added', why: 'In your library' }
		: { ...row, kind: 'ignored', why: 'Ignored: scans leave it alone' };
}

function dupeKey(r: SortRow, type: RootMediaType): string | null {
	if (r.kind === 'busy' || r.kind === 'ignored' || !r.title) return null;
	const t = normTitle(r.title);
	if (type === 'tv')
		return r.season != null && r.episodes.length ? `${t}|${r.season}|${r.episodes[0]}` : null;
	return type === 'movie' && r.guess.from !== 'folder' ? `${t}|${r.year ?? ''}` : null;
}

const COPY_MIN_BYTES = 1_000_000;

/** Same episode or film twice, or two files of exactly the same size. */
export function markDuplicates(rows: SortRow[], type: RootMediaType): SortRow[] {
	const count = new Map<string, number>();
	const keysOf = (r: SortRow) => {
		const size = r.item.file_size ?? 0;
		return [
			dupeKey(r, type),
			size >= COPY_MIN_BYTES && r.kind !== 'ignored' ? `size|${size}` : null
		];
	};
	const keys = rows.map(keysOf);
	for (const ks of keys) for (const k of ks) if (k) count.set(k, (count.get(k) ?? 0) + 1);
	return rows.map((r, i) => {
		const dupe = keys[i].find((k) => k && count.get(k)! > 1) ?? null;
		return dupe === r.dupe ? r : { ...r, dupe };
	});
}

export type SortFilter = SortKind | 'dupe' | 'all';

const FILTERS: { id: SortFilter; label: string }[] = [
	{ id: 'all', label: 'Everything' },
	{ id: 'none', label: "Couldn't place" },
	{ id: 'check', label: 'Unsure' },
	{ id: 'dupe', label: 'Duplicates' },
	{ id: 'ready', label: 'Ready to add' },
	{ id: 'busy', label: 'Still matching' },
	{ id: 'added', label: 'In library' },
	{ id: 'ignored', label: 'Ignored' }
];

export const inFilter = (r: SortRow, f: SortFilter) =>
	f === 'all' || (f === 'dupe' ? r.dupe != null : r.kind === f);

export function filterCounts(rows: SortRow[]): { id: SortFilter; label: string; count: number }[] {
	return FILTERS.map((f) => ({ ...f, count: rows.filter((r) => inFilter(r, f.id)).length })).filter(
		(f) => f.id === 'all' || f.count > 0
	);
}

/** "S1 E3", "S1 E3-E4", "E7" when only the episode is known. */
export function episodeTag(r: Pick<SortRow, 'season' | 'episodes'>): string {
	const s = r.season === 0 ? 'Special' : r.season != null ? `S${r.season}` : '';
	const [a] = r.episodes;
	const b = r.episodes[r.episodes.length - 1];
	const e = a == null ? '' : b !== a ? `E${a}-E${b}` : `E${a}`;
	return [s, e].filter(Boolean).join(' ');
}

const lines = (r: SortRow) =>
	r.guess.resolution === '4K' ? 2160 : Number.parseInt(r.guess.resolution, 10) || 0;

/** The better of some files: bigger picture first, then the bigger file. */
export function better(rows: SortRow[]): SortRow {
	return [...rows].sort(
		(a, b) => lines(b) - lines(a) || (b.item.file_size ?? 0) - (a.item.file_size ?? 0)
	)[0];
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
						title: c?.title ?? 'No book yet',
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
