/** Route id without layout groups: "/(app)/movies/[id]" -> "/movies/[id]". */
export function routePath(routeId: string | null): string {
	return (routeId ?? '/').replace(/\/\([^)]+\)/g, '') || '/';
}

// Pages with no link of their own light the one they are reached from. The sidebar and the phone
// tabs link to different places, so each lists its candidates in order.
const UNDER: [prefix: string, parents: string[]][] = [
	['/authors', ['/books', '/library']],
	['/series', ['/books', '/library']],
	['/shelves', ['/books', '/library']],
	['/discover', ['/']],
	['/movies', ['/library']],
	['/tv', ['/library']],
	['/books', ['/library']],
	['/audiobooks', ['/library']],
	['/sports', ['/library']],
	['/people', ['/library']],
	['/livetv', ['/library']],
	['/watchlist', ['/more']],
	['/calendar', ['/more']],
	['/manage', ['/more']],
	['/settings', ['/more']],
	['/profile', ['/more']]
];

const within = (path: string, prefix: string) =>
	prefix === '/' ? path === '/' : path === prefix || path.startsWith(prefix + '/');

/** The link to light for a page: the longest one it sits under, else the one it is reached from. */
export function activeHref(path: string, hrefs: string[]): string | undefined {
	const direct = hrefs.filter((h) => within(path, h)).sort((a, b) => b.length - a.length)[0];
	if (direct) return direct;
	const parents = UNDER.find(([p]) => within(path, p))?.[1];
	return parents?.find((p) => hrefs.includes(p));
}
