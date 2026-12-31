export interface FactLink {
	text: string;
	href: string;
}

export interface Fact {
	label: string;
	value: string | FactLink[];
}

type Plain = string | FactLink[];
/** A fact in an outline, such as a certificate, or a length beside a clock. */
type Marked = { chip: string | null | undefined } | { clock: string | null | undefined };

/** One line of facts, some of which may lead somewhere. */
export type FactLine = string | (Plain | Marked | null | undefined | false)[];

export type FactGroup = { plain: Plain[] } | { chip: string } | { clock: string };

/** The facts that say something. Plain ones side by side are one group, with dots between them;
 *  a chip or an icon already sets a fact apart. */
export function factGroups(line: FactLine | undefined): FactGroup[] {
	const groups: FactGroup[] = [];
	for (const part of [line].flat(1)) {
		if (!part) continue;
		if (typeof part === 'object' && 'chip' in part) {
			if (part.chip) groups.push({ chip: part.chip });
		} else if (typeof part === 'object' && 'clock' in part) {
			if (part.clock) groups.push({ clock: part.clock });
		} else if (part.length) {
			const last = groups.at(-1);
			if (last && 'plain' in last) last.plain.push(part);
			else groups.push({ plain: [part] });
		}
	}
	return groups;
}

/** The facts worth a row: nothing without a value gets a label. */
export function facts(
	...rows: [label: string, value: string | FactLink[] | null | undefined | false][]
): Fact[] {
	return rows.flatMap(([label, value]) => (value && value.length ? [{ label, value }] : []));
}

/** "12 March 2016" from a calendar day, read as that day wherever you are. */
export function longDate(iso: string | null | undefined): string | null {
	if (!iso) return null;
	const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
	return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'long',
		year: 'numeric'
	});
}

/** "14 Feb", with the year when it isn't this one. */
export function shortDate(iso: string, now = new Date()): string {
	const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
	return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'short',
		...(y !== now.getFullYear() && { year: 'numeric' })
	});
}
