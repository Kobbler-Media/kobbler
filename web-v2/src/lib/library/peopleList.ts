import { listPeople, type PersonListItem } from '#lib/api/index.js';
import { route } from '#lib/shell/link.js';
import type { Section } from './list/section.js';

export const people: Section<PersonListItem> = {
	spec: {
		path: '/people',
		noun: ['person', 'people'],
		filters: [{ id: 'all', label: 'All' }],
		sorts: [{ id: 'title', label: 'A to Z' }]
	},
	// A search is paged by position, the plain list by cursor.
	fetch: (s, page) =>
		s.q
			? listPeople({
					q: s.q,
					limit: page.limit,
					search_offset: page.cursor ? page.offset : undefined
				})
			: listPeople({ limit: page.limit, cursor: page.cursor, direction: page.direction }),
	tile: (p) => ({
		key: p.id,
		href: route('/people/[id]', { id: p.id }),
		title: p.name,
		poster: p.image_url
	}),
	seeks: () => false
};
