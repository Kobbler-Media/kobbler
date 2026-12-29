import { link, type StaticRoute } from '#lib/shell/link.js';
import type { FactLink } from '#lib/ui/facts.js';

/** Each genre as a way into the library list narrowed to it. */
export function genreLinks(
	list: Extract<StaticRoute, '/movies' | '/tv' | '/books' | '/audiobooks'>,
	names: readonly string[] | null | undefined
): FactLink[] {
	return (names ?? []).map((name) => ({ text: name, href: link(list, { genre: name }) }));
}
