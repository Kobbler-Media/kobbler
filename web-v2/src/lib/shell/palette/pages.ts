import { v1Place, type Access, type Place } from '#lib/shell/legacy.js';

export type { Access };

export const MEMBER: Access = { canManage: false, isAdmin: false, isKids: false };

function allowed(gate: Place['gate'], a: Access): boolean {
	if (gate === 'all') return true;
	if (a.isKids) return false;
	return gate === 'member' || (gate === 'manage' ? a.canManage : a.isAdmin);
}

/** Where a search page hit opens, or null when this profile can't open it here. The search index
 *  lists web v1's pages. */
export function pageHref(hit: string, access: Access): string | null {
	const [path, query] = hit.split('?');
	const place = v1Place(path);
	return place && allowed(place.gate, access)
		? place.href(new URLSearchParams(query), access)
		: null;
}
