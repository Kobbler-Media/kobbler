import type { RootMediaType } from '../detail/labels.js';
import { nameShape, normTitle } from './guess.js';
import { episodeTag, type SortRow } from './inbox.js';

export type SortView = 'folders' | 'titles' | 'problems';

/** Files whose matched or read titles agree. */
export interface Cluster {
	key: string;
	title: string;
	year: number | null;
	rows: SortRow[];
}

export interface Group {
	id: string;
	kind: 'folder' | 'title' | 'names' | 'problem' | 'dupe';
	label: string;
	/** Full folder path below the media folder, for folders. */
	path: string | null;
	children: Group[];
	/** Files directly in this group. */
	files: SortRow[];
	/** Files here and in every group below. */
	all: SortRow[];
	size: number;
	/** One title covers every file, and no group above already says so. */
	cluster: Cluster | null;
}

export type Line =
	| { type: 'group'; id: string; level: number; group: Group; open: boolean }
	| { type: 'file'; id: string; level: number; row: SortRow };

const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;
const byPath = (a: SortRow, b: SortRow) => natural(a.item.file_path, b.item.file_path);
const byEpisode = (a: SortRow, b: SortRow) =>
	(a.season ?? 999) - (b.season ?? 999) ||
	(a.episodes[0] ?? 999) - (b.episodes[0] ?? 999) ||
	byPath(a, b);

const sum = (rows: SortRow[]) => rows.reduce((n, r) => n + (r.item.file_size ?? 0), 0);

function mostCommon<T>(values: T[]): T {
	const n = new Map<T, number>();
	for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
	return [...n.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** Titles that agree, split by year only when the names give more than one. */
export function clusters(rows: SortRow[]): Cluster[] {
	const titles = new Map<string, SortRow[]>();
	for (const r of rows) {
		if (!r.title) continue;
		const k = normTitle(r.title);
		const list = titles.get(k);
		if (list) list.push(r);
		else titles.set(k, [r]);
	}
	const out: Cluster[] = [];
	for (const [k, rs] of titles) {
		const years = new Map<number | null, SortRow[]>();
		for (const r of rs) years.set(r.year, [...(years.get(r.year) ?? []), r]);
		const known = [...years.keys()].filter((y) => y != null);
		if (known.length <= 1)
			out.push({
				key: k,
				title: mostCommon(rs.map((r) => r.title!)),
				year: known[0] ?? null,
				rows: rs
			});
		else
			for (const [y, ys] of years)
				out.push({
					key: `${k}|${y ?? ''}`,
					title: mostCommon(ys.map((r) => r.title!)),
					year: y,
					rows: ys
				});
	}
	return out;
}

function group(
	g: Pick<Group, 'id' | 'kind' | 'label'> &
		Partial<Pick<Group, 'path' | 'children' | 'files' | 'cluster'>>
): Group {
	const files = g.files ?? [];
	const children = g.children ?? [];
	const all = [...children.flatMap((c) => c.all), ...files];
	return { path: null, cluster: null, ...g, files, children, all, size: sum(all) };
}

interface Dir {
	dirs: Map<string, Dir>;
	files: SortRow[];
}

export function folderGroups(rows: SortRow[]): { groups: Group[]; loose: SortRow[] } {
	const root: Dir = { dirs: new Map(), files: [] };
	for (const r of [...rows].sort(byPath)) {
		let d = root;
		for (const part of r.folder ? r.folder.split('/') : []) {
			let next = d.dirs.get(part);
			if (!next) d.dirs.set(part, (next = { dirs: new Map(), files: [] }));
			d = next;
		}
		d.files.push(r);
	}
	const clusterOf = new Map<string, Cluster>();
	for (const c of clusters(rows)) for (const r of c.rows) clusterOf.set(r.id, c);

	const build = (name: string, parent: string, d: Dir): Group => {
		let label = name;
		let path = parent ? `${parent}/${name}` : name;
		// A folder holding nothing but one folder is joined with it.
		while (!d.files.length && d.dirs.size === 1) {
			const [[n, only]] = d.dirs;
			label += `/${n}`;
			path += `/${n}`;
			d = only;
		}
		return group({
			id: `d:${path}`,
			kind: 'folder',
			label,
			path,
			children: [...d.dirs].sort((a, b) => natural(a[0], b[0])).map(([n, c]) => build(n, path, c)),
			files: d.files
		});
	};
	const name = (g: Group): Group => {
		const c = clusterOf.get(g.all[0].id);
		if (c && g.all.every((r) => clusterOf.get(r.id) === c))
			return { ...g, cluster: { ...c, rows: g.all } };
		return { ...g, children: g.children.map(name) };
	};
	return {
		groups: [...root.dirs]
			.sort((a, b) => natural(a[0], b[0]))
			.map(([n, d]) => name(build(n, '', d))),
		loose: root.files
	};
}

const SHAPE_LABEL = {
	random: 'Random names',
	camera: 'Camera and phone recordings'
} as const;

/** Files with no title, put together when their names only differ in the numbers. */
export function nameGroups(rows: SortRow[]): Group[] {
	const shapes = new Map<string, SortRow[]>();
	for (const r of rows) {
		const n = r.guess.nameless;
		const k = n === 'random' || n === 'camera' ? n : nameShape(r.item.file_name);
		const list = shapes.get(k);
		if (list) list.push(r);
		else shapes.set(k, [r]);
	}
	const named = [...shapes].filter(([, rs]) => rs.length > 1);
	const single = [...shapes].filter(([, rs]) => rs.length === 1).flatMap(([, rs]) => rs);
	const out = named
		.sort((a, b) => b[1].length - a[1].length)
		.map(([k, rs]) => {
			rs.sort(byPath);
			return group({
				id: `n:${k}`,
				kind: 'names',
				label:
					k in SHAPE_LABEL
						? SHAPE_LABEL[k as keyof typeof SHAPE_LABEL]
						: `Named like ${rs[0].item.file_name}`,
				files: rs
			});
		});
	if (single.length)
		out.push(
			group({ id: 'n:', kind: 'names', label: 'No title in the name', files: single.sort(byPath) })
		);
	return out;
}

/** Biggest groups first, then the files whose names say nothing. */
export function titleGroups(rows: SortRow[]): Group[] {
	const titled = clusters(rows)
		.sort((a, b) => b.rows.length - a.rows.length || natural(a.title, b.title))
		.map((c) =>
			group({
				id: `t:${c.key}`,
				kind: 'title',
				label: c.year ? `${c.title} (${c.year})` : c.title,
				files: [...c.rows].sort(byEpisode),
				cluster: c
			})
		);
	return [...titled, ...nameGroups(rows.filter((r) => !r.title))];
}

export function problemGroups(rows: SortRow[], type: RootMediaType): Group[] {
	const dupes = new Map<string, SortRow[]>();
	for (const r of rows) if (r.dupe) dupes.set(r.dupe, [...(dupes.get(r.dupe) ?? []), r]);
	const doubles = [...dupes]
		.filter(([, rs]) => rs.length > 1)
		.map(([k, rs]) => {
			const r = rs[0];
			const label = r.title
				? [r.title, type === 'tv' ? episodeTag(r) : r.year && `(${r.year})`]
						.filter(Boolean)
						.join(' ')
				: r.item.file_name;
			return group({ id: `x:${k}`, kind: 'dupe', label, files: rs.sort(byPath) });
		})
		.sort((a, b) => natural(a.label, b.label));
	const flat = (id: string, label: string, pick: (r: SortRow) => boolean) =>
		group({ id: `p:${id}`, kind: 'problem', label, files: rows.filter(pick).sort(byPath) });
	return [
		group({
			id: 'p:nameless',
			kind: 'problem',
			label: "Couldn't place: no title in the name",
			children: nameGroups(rows.filter((r) => r.kind === 'none' && !r.title))
		}),
		flat('nomatch', "Couldn't place: a title, but no match", (r) => r.kind === 'none' && !!r.title),
		flat('check', 'Unsure', (r) => r.kind === 'check'),
		group({
			id: 'p:dupe',
			kind: 'problem',
			label: type === 'tv' ? 'Two files, one episode' : 'Duplicates',
			children: doubles
		}),
		flat('missing', 'Not on disk at the last scan', (r) => !r.item.available),
		flat('ready', 'Ready to add', (r) => r.kind === 'ready'),
		flat('busy', 'Still matching', (r) => r.kind === 'busy'),
		flat('added', 'In library', (r) => r.kind === 'added'),
		flat('ignored', 'Ignored', (r) => r.kind === 'ignored')
	].filter((g) => g.all.length);
}

const OPEN_BUDGET = 60;

/** Opens what fits on a screen or two, outermost first, so a small tidy library shows its
 *  files at once and a big one its folders. Without `files`, only groups of groups open: an
 *  overview to pick from. */
export function defaultOpen(groups: Group[], files: boolean): Set<string> {
	const open = new Set<string>();
	let left = OPEN_BUDGET - groups.length;
	let queue = groups;
	while (queue.length) {
		const next: Group[] = [];
		for (const g of queue) {
			const adds = g.children.length + g.files.length;
			if ((adds > left || (!files && g.files.length)) && groups.length > 1) continue;
			left -= adds;
			open.add(g.id);
			next.push(...g.children);
		}
		queue = next;
	}
	return open;
}

export function flatten(groups: Group[], loose: SortRow[], open: ReadonlySet<string>): Line[] {
	const out: Line[] = [];
	const walk = (g: Group, level: number) => {
		const isOpen = open.has(g.id);
		out.push({ type: 'group', id: g.id, level, group: g, open: isOpen });
		if (!isOpen) return;
		for (const c of g.children) walk(c, level + 1);
		// A duplicate can sit in two problem groups, so its line is named after both.
		for (const r of g.files)
			out.push({ type: 'file', id: `${g.id}/${r.id}`, level: level + 1, row: r });
	};
	for (const g of groups) walk(g, 0);
	for (const r of loose) out.push({ type: 'file', id: `/${r.id}`, level: 0, row: r });
	return out;
}

/** Every word of the search is somewhere in the path or the title. */
export function matches(r: SortRow, words: string[]): boolean {
	if (!words.length) return true;
	const hay = `${r.folder}/${r.item.file_name} ${r.title ?? ''}`.toLowerCase();
	return words.every((w) => hay.includes(w));
}

/** A folder holding so many files that folders say little about them. */
export function biggestPile(rows: SortRow[]): { folder: string; count: number } | null {
	const n = new Map<string, number>();
	for (const r of rows) n.set(r.folder, (n.get(r.folder) ?? 0) + 1);
	const [top] = [...n].sort((a, b) => b[1] - a[1]);
	return top && top[1] >= 40 ? { folder: top[0], count: top[1] } : null;
}
