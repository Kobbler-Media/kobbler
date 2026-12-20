import { isScope, type Scope } from './palette/scopes.js';

export type ShellLink = { open: 'notifications' } | { open: 'search'; q: string; scope: Scope };

const PARAMS = ['notifications', 'search', 'in'];

/** Search and notifications are layers, not pages, so links to them carry what to open in the query:
 *  `/?search=dune&in=movies`, `/?notifications=1`. `rest` is the address once it is open. */
export function shellLink(
	url: Pick<URL, 'pathname' | 'search'>
): { link: ShellLink; rest: string } | null {
	const p = new URLSearchParams(url.search);
	const search = p.get('search');
	if (search === null && !p.has('notifications')) return null;
	const scope = p.get('in');
	for (const k of PARAMS) p.delete(k);
	const left = p.toString();
	return {
		link:
			search === null
				? { open: 'notifications' }
				: { open: 'search', q: search, scope: isScope(scope) ? scope : 'all' },
		rest: url.pathname + (left && '?' + left)
	};
}
