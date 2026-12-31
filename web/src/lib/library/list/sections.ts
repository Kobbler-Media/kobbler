import type { Extra } from './query.js';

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
