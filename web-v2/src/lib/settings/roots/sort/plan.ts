import type { EpisodePlacement } from '#lib/api/media-roots.js';
import { better, episodeTag, type SortRow } from './inbox.js';

/** One file's line in the preview before a show is applied. */
export interface PlanRow {
	row: SortRow;
	include: boolean;
	season: number | null;
	episodes: number[];
}

export type PlanIssue = 'season' | 'episode' | 'clash' | 'past' | 'double';

const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;

export function startPlan(rows: SortRow[]): PlanRow[] {
	return rows
		.map((row) => ({ row, include: true, season: row.season, episodes: row.episodes }))
		.sort(
			(a, b) =>
				(a.season ?? 999) - (b.season ?? 999) ||
				(a.episodes[0] ?? 9999) - (b.episodes[0] ?? 9999) ||
				natural(a.row.item.file_path, b.row.item.file_path)
		);
}

/** "3", "3-4" or "3, 4". Anything else is no episode. */
export function parseEpisodes(text: string): number[] {
	const range = /^\s*(\d{1,4})\s*-\s*(\d{1,4})\s*$/.exec(text);
	if (range) {
		const [a, b] = [Number(range[1]), Number(range[2])];
		return a > 0 && b >= a && b - a < 20 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [];
	}
	const list = text.split(/[,\s]+/).filter(Boolean);
	return list.every((x) => /^0*[1-9]\d{0,3}$/.test(x)) ? [...new Set(list.map(Number))] : [];
}

export function episodesText(eps: number[]): string {
	if (eps.length < 2) return eps.join('');
	const run = eps.every((n, i) => i === 0 || n === eps[i - 1] + 1);
	return run ? `${eps[0]}-${eps[eps.length - 1]}` : eps.join(', ');
}

/** What is wrong with each ticked file, by file id. `lengths` is the episode count of each season known so far. */
export function planIssues(
	plan: PlanRow[],
	lengths: ReadonlyMap<number, number>
): Map<string, PlanIssue> {
	const users = new Map<string, number>();
	const on = plan.filter((p) => p.include);
	for (const p of on)
		for (const e of p.episodes) {
			const k = `${p.season}|${e}`;
			users.set(k, (users.get(k) ?? 0) + 1);
		}
	const out = new Map<string, PlanIssue>();
	for (const p of on) {
		const length = p.season != null ? lengths.get(p.season) : undefined;
		if (p.season == null) out.set(p.row.id, 'season');
		else if (!p.episodes.length) out.set(p.row.id, 'episode');
		else if (p.episodes.some((e) => users.get(`${p.season}|${e}`)! > 1)) out.set(p.row.id, 'clash');
		else if (length && p.episodes.some((e) => e > length)) out.set(p.row.id, 'past');
	}
	return out;
}

/** The issues of files going to a show in the library, which takes one episode per file. */
export function linkIssues(plan: PlanRow[]): Map<string, PlanIssue> {
	const out = planIssues(plan, new Map());
	for (const p of plan)
		if (p.include && p.season != null && p.episodes.length > 1) out.set(p.row.id, 'double');
	return out;
}

/** Placed episodes the show does not have, given its episode numbers by season. */
export function newEpisodes(
	plan: PlanRow[],
	known: ReadonlyMap<number, readonly number[]>
): string[] {
	const out = new Set<string>();
	for (const { include, season, episodes } of plan) {
		if (!include || season == null) continue;
		for (const e of episodes)
			if (!known.get(season)?.includes(e)) out.add(episodeTag({ season, episodes: [e] }));
	}
	return [...out];
}

/** Episodes between the first and the last of each season that no ticked file covers. */
export function planGaps(
	plan: PlanRow[],
	lengths: ReadonlyMap<number, number>
): { season: number; missing: number[] }[] {
	const have = new Map<number, Set<number>>();
	for (const p of plan) {
		if (!p.include || p.season == null) continue;
		const s = have.get(p.season) ?? new Set();
		p.episodes.forEach((e) => s.add(e));
		have.set(p.season, s);
	}
	return [...have]
		.filter(([season, eps]) => season > 0 && eps.size)
		.sort((a, b) => a[0] - b[0])
		.map(([season, eps]) => {
			const last = Math.max(lengths.get(season) ?? 0, ...eps);
			const missing = [];
			for (let e = 1; e <= last; e++) if (!eps.has(e)) missing.push(e);
			return { season, missing };
		})
		.filter((g) => g.missing.length);
}

/** "2, 4 to 6" */
export function runs(ns: number[]): string {
	const out: string[] = [];
	for (let i = 0; i < ns.length;) {
		let j = i;
		while (ns[j + 1] === ns[j] + 1) j++;
		out.push(i === j ? `${ns[i]}` : `${ns[i]} to ${ns[j]}`);
		i = j + 1;
	}
	return out.join(', ');
}

/** Numbers the ticked files one after another, in the order shown. */
export function numberInOrder(
	plan: PlanRow[],
	season: number,
	start: number,
	onlyUnnumbered: boolean
): PlanRow[] {
	let n = start;
	return plan.map((p) =>
		!p.include || (onlyUnnumbered && p.season != null && p.episodes.length)
			? p
			: { ...p, season, episodes: [n++] }
	);
}

/** Where two files want the same episode, only the better one stays ticked. */
export function keepBetter(plan: PlanRow[]): PlanRow[] {
	const groups = new Map<string, PlanRow[]>();
	for (const p of plan) {
		if (!p.include || p.season == null || !p.episodes.length) continue;
		const k = `${p.season}|${p.episodes[0]}`;
		groups.set(k, [...(groups.get(k) ?? []), p]);
	}
	const drop = new Set<string>();
	for (const g of groups.values()) {
		if (g.length < 2) continue;
		const best = better(g.map((p) => p.row));
		for (const p of g) if (p.row !== best) drop.add(p.row.id);
	}
	return plan.map((p) => (drop.has(p.row.id) ? { ...p, include: false } : p));
}

/** Null while a ticked file still lacks a season or episode. Two files for one episode are fine: both are kept as versions. */
export function placements(plan: PlanRow[]): EpisodePlacement[] | null {
	const on = plan.filter((p) => p.include);
	if (!on.length || on.some((p) => p.season == null || !p.episodes.length)) return null;
	return on.map((p) => ({ file_id: p.row.id, season: p.season!, episodes: p.episodes }));
}
