import { unset, type Extra } from './query.js';

export interface FilterSection {
	title: string;
	fields: [key: string, extra: Extra][];
}

/** Filters under the headings they name, in the order those first come up. One without a heading is
 *  a section of its own. */
export function filterSections(extras: readonly (readonly [string, Extra])[]): FilterSection[] {
	const sections: FilterSection[] = [];
	for (const [key, extra] of extras) {
		const title = extra.section ?? extra.label;
		const at = sections.find((s) => s.title === title);
		if (at) at.fields.push([key, extra]);
		else sections.push({ title, fields: [[key, extra]] });
	}
	return sections;
}

function saidOf(x: Extra, value: string): string {
	if ('options' in x) return x.options.find((o) => o.id === value)?.label ?? '';
	if (x.kind !== 'ids') return [x.label, value, x.hint].filter(Boolean).join(' ');
	const ids = value.split(',');
	if ('find' in x) return `${ids.length} chosen`;
	return x.from
		.filter((o) => ids.includes(o.id))
		.map((o) => o.label)
		.join(', ');
}

type Fields = FilterSection['fields'];

const setIn = (fields: Fields, values: Record<string, string>) =>
	fields.filter(([key, x]) => values[key] && values[key] !== unset(x));

export const isSet = (fields: Fields, values: Record<string, string>) =>
	setIn(fields, values).length > 0;

/** What a folded section is set to. A choice that stands alone says what it starts on too, as that
 *  need not be "any". */
export function said(fields: Fields, values: Record<string, string>): string {
	const shown = fields.length === 1 ? fields : setIn(fields, values);
	return shown.map(([key, x]) => values[key] && saidOf(x, values[key])).join(', ') || 'Any';
}
