import type {
	FieldDef as BaseFieldDef,
	GroupDef as BaseGroupDef,
	SectionDef as BaseSectionDef
} from '@koblibs/ui';
import type { SystemConfig, SystemConfigUpdate } from '#lib/api/settings.js';
// The one list of settings: these pages render it and the API indexes it for
// settings search (crates/search/src/settings_catalog.rs). The Docker build and vite.config.ts
// both have to let this app read it from the api directory.
import raw from '../../../../api/settings/catalog.json';

export type ConfigKey = keyof SystemConfigUpdate & keyof SystemConfig;

export type FieldDef = BaseFieldDef<ConfigKey>;
export type SectionDef = BaseSectionDef<ConfigKey>;
export type GroupDef = BaseGroupDef<ConfigKey>;

export const CATALOG = raw as unknown as { groups: GroupDef[] };

const SECTIONS = new Map(CATALOG.groups.flatMap((g) => g.sections.map((s) => [s.id, s] as const)));

/** SectionCard props for a catalogued section: its wording is the same text settings search finds. */
export function section(id: string): {
	id: string;
	title: string;
	help: string;
	advancedOnly: boolean;
} {
	const s = sectionDef(id);
	return { id, title: s.title, help: s.help, advancedOnly: s.advanced ?? false };
}

export function sectionDef(id: string): SectionDef {
	const s = SECTIONS.get(id);
	if (!s) throw new Error(`unknown settings section ${id}`);
	return s;
}

export function configFields(id: string): FieldDef[] {
	const fields = sectionDef(id).fields;
	if (!fields) throw new Error(`settings section ${id} has no config fields`);
	return fields;
}
