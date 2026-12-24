import { inUse } from '@koblibs/ui';
import { auth } from '#lib/state/auth.svelte.js';
import { CATALOG, type FieldDef, type GroupDef } from './fields.js';

/** The catalogue without what is only about sections this server has turned off. */
export const catalogInUse = (): GroupDef[] => inUse(CATALOG.groups, auth.offered);

/** The admin groups of it, in the order they are shown. */
export const groupsInUse = (): GroupDef[] => catalogInUse().filter((g) => g.admin_only);

export const profileInUse = (id: string): boolean =>
	catalogInUse().some((g) => g.id === 'profile' && g.sections.some((s) => s.id === id));

export const anyOffered = (...ids: string[]): boolean => ids.some((id) => auth.offered.has(id));

export const fieldInUse = (f: FieldDef): boolean => !f.needs || anyOffered(...f.needs);
