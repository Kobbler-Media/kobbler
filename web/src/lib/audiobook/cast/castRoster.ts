import type { BookCastCharacter } from '#lib/api/types.js';

export type GroupId = 'main' | 'recurring' | 'minor' | 'walkon';
export type Sort = 'lines' | 'name' | 'first';

// A part with its own voice and at least this many lines is one of the leads.
export const MAIN_FROM = 20;

export const GROUPS: { id: GroupId; title: string; note: string }[] = [
	{ id: 'main', title: 'Main', note: 'Each has a voice of their own' },
	{ id: 'recurring', title: 'Recurring', note: 'Smaller parts with a voice of their own' },
	{ id: 'minor', title: 'Minor', note: 'A handful of lines, sharing background voices' },
	{ id: 'walkon', title: 'Walk-ons', note: 'Read by the narrator' }
];

export const SORTS: { id: Sort; label: string }[] = [
	{ id: 'lines', label: 'Most lines first' },
	{ id: 'name', label: 'A to Z' },
	{ id: 'first', label: 'In order of appearance' }
];

/** The group follows from how a part is voiced, so moving a character is changing that. */
export function groupOf(c: BookCastCharacter): GroupId | null {
	if (c.narrator) return null;
	if (c.generic) return 'walkon';
	if (c.pooled) return 'minor';
	return c.line_count >= MAIN_FROM ? 'main' : 'recurring';
}

export function matches(c: BookCastCharacter, query: string): boolean {
	const q = query.trim().toLowerCase();
	return !q || [c.name, ...c.aliases].some((n) => n.toLowerCase().includes(q));
}

const compare: Record<Sort, (a: BookCastCharacter, b: BookCastCharacter) => number> = {
	lines: (a, b) => b.line_count - a.line_count || a.name.localeCompare(b.name),
	name: (a, b) => a.name.localeCompare(b.name),
	first: (a, b) =>
		(a.first_chapter ?? Infinity) - (b.first_chapter ?? Infinity) || b.line_count - a.line_count
};

export interface RosterGroup {
	id: GroupId;
	title: string;
	note: string;
	characters: BookCastCharacter[];
}

export function roster(
	characters: BookCastCharacter[],
	query: string,
	sort: Sort,
	only: GroupId | 'all'
): RosterGroup[] {
	const shown = characters.filter((c) => matches(c, query)).toSorted(compare[sort]);
	return GROUPS.filter((g) => only === 'all' || only === g.id)
		.map((g) => ({ ...g, characters: shown.filter((c) => groupOf(c) === g.id) }))
		.filter((g) => g.characters.length > 0);
}

export function groupCounts(characters: BookCastCharacter[]): Record<GroupId | 'all', number> {
	const out = { all: 0, main: 0, recurring: 0, minor: 0, walkon: 0 };
	for (const c of characters) {
		const g = groupOf(c);
		if (!g) continue;
		out[g]++;
		out.all++;
	}
	return out;
}

const SKIP = new Set([
	'mr',
	'mrs',
	'miss',
	'ms',
	'sir',
	'lady',
	'lord',
	'dr',
	'the',
	'a',
	'an',
	'one',
	'of',
	'at',
	'de',
	'colonel',
	'captain'
]);

export function initials(name: string): string {
	const words = name.split(/\s+/).filter(Boolean);
	const kept = words.filter((w) => !SKIP.has(w.toLowerCase().replace(/\.$/, '')));
	return (kept.length ? kept : words)
		.slice(0, 2)
		.map((w) => w[0].toUpperCase())
		.join('');
}

export function voiceLabel(c: BookCastCharacter): string {
	if (c.generic) return 'Narrator reads them';
	if (c.pooled) return 'Background voices';
	// A designed voice's preset carries the character's own name, so only a picked preset is worth naming.
	const name = c.voices[0]?.preset_name;
	return name && name !== c.name ? `Own voice: ${name}` : 'Own voice';
}

/** Every id from `a` to `b` in list order; just `b` when `a` is not in the list. */
export function rangeBetween(order: string[], a: string, b: string): string[] {
	const i = order.indexOf(a);
	const j = order.indexOf(b);
	if (i < 0 || j < 0) return [b];
	return order.slice(Math.min(i, j), Math.max(i, j) + 1);
}
