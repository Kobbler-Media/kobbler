import { link, route } from '#lib/shell/link.js';

/** The API hands out v1 web paths in `link` fields; map them onto v2 routes. */
export function appLink(apiLink: string): string {
	const [path, query] = apiLink.split('?');
	const seg = path.split('/').filter(Boolean);
	const q = query ? `?${query}` : '';
	const id = seg.at(-1) ?? '';
	const r = (() => {
		switch (seg[0]) {
			case 'movies':
				return seg[1] ? route('/movies/[id]', { id: seg[1] }) : link('/movies');
			case 'tv':
				if (seg[1] === 'episodes') return route('/tv/episodes/[id]', { id });
				if (seg[1] === 'seasons') return route('/tv/seasons/[id]', { id });
				return seg[1] ? route('/tv/[id]', { id: seg[1] }) : link('/tv');
			case 'sports':
				if (seg[1] === 'events') return route('/sports/events/[id]', { id });
				if (seg[1] === 'seasons') return route('/sports/seasons/[id]', { id });
				return seg[1] ? route('/sports/[id]', { id: seg[1] }) : link('/sports');
			case 'library':
				if (seg[1] === 'books' && seg[2]) return route('/books/[id]', { id: seg[2] });
				return link('/books');
			case 'people':
				return seg[1] ? route('/people/[id]', { id: seg[1] }) : link('/');
			case 'authors':
				return seg[1] ? route('/authors/[id]', { id: seg[1] }) : link('/books');
			case 'series':
				return seg[1] ? route('/series/[id]', { id: seg[1] }) : link('/books');
			default:
				return link('/');
		}
	})();
	return r + q;
}
