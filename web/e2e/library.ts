import { readFileSync } from 'node:fs';
import type { APIRequestContext } from '@playwright/test';

type Item = { id: string } & Record<string, unknown>;

/** Finds things in the library to open, whatever happens to be in it. */
export class Library {
	constructor(private request: APIRequestContext) {}

	async get<T>(path: string): Promise<T> {
		const r = await this.request.get('/api/v1' + path);
		if (!r.ok()) throw new Error(`${r.status()} from ${path}`);
		return (await r.json()) as T;
	}

	async list(path: string): Promise<Item[]> {
		const body = await this.get<Item[] | { items?: Item[]; devices?: Item[] }>(path);
		return Array.isArray(body) ? body : (body.items ?? body.devices ?? []);
	}

	async first(path: string): Promise<string | undefined> {
		return (await this.list(path))[0]?.id;
	}

	/** The first season with something in it, and its first episode. */
	async season(of: 'tv' | 'sports'): Promise<{ season: string; episode: string } | undefined> {
		for (const show of await this.list(
			of === 'tv' ? '/admin/tv/shows?limit=10' : '/admin/sports/leagues?limit=10'
		))
			for (const s of (await this.seasons(of, show.id)).slice(0, 5)) {
				const episodes = s.episodes?.length
					? s.episodes
					: (await this.get<Season>(`/admin/${of}/seasons/${s.id}`)).episodes;
				if (episodes?.length) return { season: s.id, episode: episodes[0].id };
			}
	}

	private async seasons(of: 'tv' | 'sports', show: string): Promise<Season[]> {
		return of === 'tv'
			? ((await this.get<{ seasons?: Season[] }>(`/admin/tv/shows/${show}`)).seasons ?? [])
			: ((await this.list(`/admin/sports/leagues/${show}/seasons`)) as Season[]);
	}
}

type Season = Item & { episodes?: Item[] };
type Found = Record<string, string | undefined>[] | Record<string, string | undefined>;

const id = (path: string) => async (l: Library) => ({ id: await l.first(path) });

const settings = JSON.parse(
	readFileSync(new URL('../../api/settings/catalog.json', import.meta.url), 'utf8')
).groups.filter((g: { admin_only: boolean }) => g.admin_only) as {
	id: string;
	sections: { id: string }[];
}[];

/** What to open for each page with an id in its address. A route left out of here fails its check. */
export const PARAMS: Record<string, (l: Library) => Promise<Found> | Found> = {
	'/audiobooks/[id]': id('/library/audiobooks?limit=1'),
	'/audiobooks/[id]/cast': id('/library/audiobooks?limit=1'),
	'/authors/[id]': id('/library/authors?limit=1'),
	'/books/[id]': id('/library/books?limit=1'),
	'/books/[id]/read': id('/library/books?limit=1&format=ebook'),
	'/discover/[mediaType]/[provider]/[providerId]': async (l) => {
		const found = await l
			.get<{ results: { provider: string; external_id: string }[] }>(
				'/admin/video-metadata/search/movies?q=alien'
			)
			.catch(() => ({ results: [] }));
		const hit = found.results[0];
		return { mediaType: 'movie', provider: hit?.provider, providerId: hit?.external_id };
	},
	// Someone with a long list of credits, so whoever runs this is unlikely to have opened them.
	'/discover/person/tmdb/[id]': () => ({ id: '1461' }),
	'/livetv/iptv/[id]': id('/admin/iptv/channels?limit=1'),
	'/manage/sort/[id]': id('/admin/media-roots'),
	'/movies/[id]': id('/admin/movies?limit=1'),
	'/people/[id]': id('/admin/people?limit=1'),
	'/play/[kind]/[id]': async (l) => ({
		kind: 'movie',
		id: (await l.list('/admin/movies?limit=20')).find((m) => m.is_in_library)?.id
	}),
	'/profile/readers/[id]': async (l) => {
		const me = await l.get<{ user_id: string }>('/admin/me');
		return { id: (await l.list('/admin/devices')).find((d) => d.user_id === me.user_id)?.id };
	},
	'/series/[id]': id('/library/series?limit=1'),
	'/settings/[group]': () => settings.map((g) => ({ group: g.id })),
	'/settings/[group]/[topic]': () =>
		settings.flatMap((g) => g.sections.map((s) => ({ group: g.id, topic: s.id }))),
	'/settings/devices/reader/[id]': id('/admin/devices'),
	'/settings/library/roots/[id]': id('/admin/media-roots'),
	'/shelves/[id]': id('/library/shelves'),
	'/sports/[id]': id('/admin/sports/leagues?limit=1'),
	'/sports/events/[id]': async (l) => ({ id: (await l.season('sports'))?.episode }),
	'/sports/seasons/[id]': async (l) => ({ id: (await l.season('sports'))?.season }),
	'/tv/[id]': id('/admin/tv/shows?limit=1'),
	'/tv/episodes/[id]': async (l) => ({ id: (await l.season('tv'))?.episode }),
	'/tv/seasons/[id]': async (l) => ({ id: (await l.season('tv'))?.season })
};

/** Opening these records progress. */
export const PLAYS = ['/play/[kind]/[id]', '/books/[id]/read'];
