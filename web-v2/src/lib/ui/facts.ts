export interface FactLink {
	text: string;
	href: string;
}

export interface Fact {
	label: string;
	value: string | FactLink[];
}

/** One line of facts, some of which may lead somewhere. */
export type FactLine = string | (string | FactLink[] | null | undefined | false)[];

export function factParts(line: FactLine | undefined): (string | FactLink[])[] {
	return [line].flat(1).filter((p) => !!p && p.length > 0) as (string | FactLink[])[];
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
