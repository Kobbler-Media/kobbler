import type { StaticRoute } from '#lib/shell/link.js';
import { CATALOG, type FieldDef, type GroupDef, type SectionDef } from './fields.js';

export interface Group extends GroupDef {
	href: StaticRoute;
}

/** The admin Settings groups, in the order they are shown. The profile's
 *  entries in the catalogue exist for search only. */
export const GROUPS: Group[] = CATALOG.groups
	.filter((g) => g.admin_only)
	.map((g) => ({ ...g, href: g.path as StaticRoute }));

export function groupById(id: string): Group {
	const g = GROUPS.find((x) => x.id === id);
	if (!g) throw new Error(`unknown settings group ${id}`);
	return g;
}

export function sectionFields(s: SectionDef): FieldDef[] {
	return s.fields ?? [];
}

export interface FindTarget {
	group: Group;
	/** data-field key or section anchor id to scroll to; empty for the whole group */
	anchor: string;
	/** Needs the Advanced view to be visible. */
	advanced: boolean;
}

const norm = (s: string) =>
	s
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/[^a-z0-9]+/g, ' ')
		.replace(/ settings$/, '')
		.trim();

/** Resolves a `?find=` value: a config key, a field label, a section id,
 *  title or alias, or a v1 page name. Keys and labels win over sections. */
export function findTarget(query: string): FindTarget | undefined {
	const q = norm(query);
	if (!q) return undefined;
	const key = query.trim();
	for (const pass of ['key', 'label', 'section'] as const) {
		for (const group of GROUPS) {
			for (const s of group.sections) {
				if (pass === 'section') {
					if (s.id === key || [s.title, ...(s.aliases ?? [])].some((t) => norm(t) === q)) {
						return { group, anchor: `section-${s.id}`, advanced: s.advanced === true };
					}
					continue;
				}
				for (const f of sectionFields(s)) {
					if (pass === 'key' ? f.key === key : norm(f.label) === q) {
						return { group, anchor: f.key, advanced: f.advanced === true || s.advanced === true };
					}
				}
			}
		}
	}
	const group = GROUPS.find(
		(g) => g.id === key || [g.label, ...(g.aliases ?? [])].some((t) => norm(t) === q)
	);
	return group && { group, anchor: '', advanced: false };
}
