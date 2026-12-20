import { CATALOG, type FieldDef, type GroupDef, type SectionDef } from './fields.js';

/** The admin Settings groups, in the order they are shown. The profile's
 *  entries in the catalogue exist for search only. */
export const GROUPS: GroupDef[] = CATALOG.groups.filter((g) => g.admin_only);

export const PROFILE = CATALOG.groups.find((g) => g.id === 'profile')!;

export interface FindTarget {
	group: GroupDef;
	/** Missing when the whole group matched. */
	section?: SectionDef;
	field?: FieldDef;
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
	const places = GROUPS.flatMap((group) => group.sections.map((section) => ({ group, section })));
	const fields = places.flatMap((p) => (p.section.fields ?? []).map((field) => ({ ...p, field })));
	const named = (name: string, aliases: string[] = []) =>
		[name, ...aliases].some((t) => norm(t) === q);
	const group = GROUPS.find((g) => g.id === key || named(g.label, g.aliases));
	return (
		fields.find((t) => t.field.key === key) ??
		fields.find((t) => norm(t.field.label) === q) ??
		places.find((t) => t.section.id === key || named(t.section.title, t.section.aliases)) ??
		(group && { group })
	);
}
