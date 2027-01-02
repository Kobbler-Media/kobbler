import { errorText } from '@koblibs/ui';
import {
	searchAllTranscripts,
	searchSettings,
	searchWall,
	unifiedSearch,
	type SettingHit,
	type UnifiedSearchResponse,
	type WallEntry
} from '#lib/api/index.js';
import { findTitles, type FindKind, type Found } from './find.js';
import type { TitleNarrowing } from '#lib/api/search.js';
import { appendPage, hasMore, scoped, toItem, type ResultItem } from './results.js';
import { scopeDef, type LibraryScope, type Scope } from './scopes.js';
import { suggestTitles, type Suggestion } from './suggest.js';
import { asWanted, wantFound } from './want.js';
import { onWall } from './wall.js';

const ALL_LIMIT = 8;
/** Of each kind. Few searches find more of one; the ones that do can ask for the rest. */
const WALL_LIMIT = 40;
const WALL_MOST = 200;
/** What "All" lists besides the wall. */
const ROW_TYPES = (['live', 'settings'] as const).flatMap((s) => scopeDef(s).types ?? []);
const SETTINGS_LIMIT = 20;
// Audiobooks are picked out of the book hits here, so they need a bigger net.
const pageSize = (scope: Scope) => (scope === 'audiobooks' ? 100 : 20);
const KINDS_OF: Partial<Record<Scope, FindKind[]>> = {
	all: ['movie', 'tv', 'book'],
	movies: ['movie'],
	tv: ['tv'],
	books: ['book'],
	audiobooks: ['book']
};

export interface Request {
	q: string;
	scope: Scope;
	/** Providers are closed to kids profiles. */
	canFind: boolean;
	kinds: FindKind[];
	provider?: string;
	narrow: TitleNarrowing;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One source's late answer, shown under everything that was there before it. */
export interface Late {
	kinds: FindKind[];
	found: Found;
}

const NO_HITS: UnifiedSearchResponse = { top_hits: [], remaining: [] };

/** The requests behind the palette. The server's own answers come first; the providers are asked after them. */
export class PaletteSearch {
	wall = $state.raw<WallEntry[]>([]);
	/** The wall stopped at its limit, and has not been asked for more. */
	wallCut = $state(false);
	library = $state.raw<UnifiedSearchResponse | null>(null);
	late = $state.raw<Late[]>([]);
	settings = $state.raw<SettingHit[]>([]);
	passages = $state.raw<ResultItem[]>([]);
	found = $state.raw<Found | null>(null);
	suggestions = $state.raw<Suggestion[]>([]);
	searching = $state(false);
	finding = $state(false);
	failed = $state(false);
	loadingMore = $state(false);
	/** Keys of the rows being added, and why the last one that failed did. */
	adding = $state.raw<string[]>([]);
	addError = $state('');
	/** Titles added since the palette opened, as they are now. */
	added = $state.raw<Record<string, ResultItem>>({});
	#pages = 1;
	#narrow: TitleNarrowing = {};
	#turn = 0;
	#asked = '';
	#walled = '';

	/** Runs after a pause in typing; the returned function drops it when something newer comes. */
	schedule(r: Request): () => void {
		const turn = ++this.#turn;
		const live = () => turn === this.#turn;
		const asked = [r.q, r.scope, r.kinds, r.provider, ...Object.entries(r.narrow)].join('|');
		if (asked !== this.#asked) {
			this.#asked = asked;
			this.found = null;
			this.late = [];
			this.passages = [];
		}
		this.failed = this.loadingMore = false;
		this.addError = '';
		this.searching = this.finding = false;
		if (!r.q || r.scope === 'ask') {
			this.library = null;
			this.wall = [];
			this.#walled = '';
			this.settings = [];
			this.suggestions = [];
			return () => {};
		}
		const find = r.scope === 'find';
		if (find) this.finding = true;
		else this.searching = true;
		const t = setTimeout(
			() => {
				void this.#suggest(r, live);
				void (find ? this.#find(r, live) : this.#search(r, live));
			},
			find ? 300 : 120
		);
		return () => {
			clearTimeout(t);
			this.#turn++;
		};
	}

	async #search(r: Request, live: () => boolean) {
		const { q, scope } = r;
		const narrowed = Object.keys(r.narrow).length > 0;
		this.#narrow = r.narrow;
		if (scope === 'books' || scope === 'audiobooks') void this.#readInside(q, live);
		const all = scope === 'all';
		const walled = onWall(scope) ? [q, ...Object.entries(r.narrow)].join('|') : this.#walled;
		try {
			const [wall, library, settings] = await Promise.all([
				walled === this.#walled ? null : searchWall(q, WALL_LIMIT, r.narrow),
				// Only films and shows have what it is narrowed by, and those are on the wall.
				onWall(scope) && (!all || narrowed)
					? NO_HITS
					: unifiedSearch(
							q,
							all ? ALL_LIMIT : pageSize(scope),
							all ? ROW_TYPES : scopeDef(scope).types,
							0,
							r.narrow
						),
				// Settings have their own index; a failure there leaves the rest.
				(all && !narrowed) || scope === 'settings'
					? searchSettings(q, all ? ALL_LIMIT : SETTINGS_LIMIT).catch((): SettingHit[] => [])
					: []
			]);
			if (!live()) return;
			if (wall) this.#hang(wall, WALL_LIMIT);
			this.#walled = walled;
			this.library = library;
			this.#pages = 1;
			this.settings = settings;
		} catch {
			if (live()) this.failed = true;
		} finally {
			if (live()) this.searching = false;
		}
		if (!live() || this.failed) return;
		if (scope === 'audiobooks' && !scoped(this.library, scope).length) await this.more(q, scope);
		const kinds = KINDS_OF[scope]?.filter((k) => r.kinds.includes(k));
		if (!live() || !r.canFind || !kinds?.length || q.length < 3 || this.late.length) return;
		this.finding = true;
		await sleep(350);
		if (!live()) return;
		// Apart, so a slow book provider doesn't hold up the films.
		const groups = [kinds.filter((k) => k !== 'book'), kinds.filter((k) => k === 'book')];
		await Promise.all(
			groups.map(async (group) => {
				if (!group.length) return;
				const found = await findTitles(q, group, undefined, r.narrow);
				if (live()) this.late = [...this.late, { kinds: group, found }];
			})
		);
		if (live()) this.finding = false;
	}

	#hang(wall: WallEntry[], limit: number) {
		const counts = new Map<string, number>();
		for (const e of wall) {
			const kind = e.from === 'library' ? e.hit.type : e.item.media_type;
			counts.set(kind, (counts.get(kind) ?? 0) + 1);
		}
		this.wall = wall;
		this.wallCut = limit < WALL_MOST && [...counts.values()].some((n) => n >= limit);
	}

	/** The same wall with more of each kind, which may slot in anywhere: only ever asked for. */
	async moreWall(q: string) {
		const turn = this.#turn;
		this.loadingMore = true;
		try {
			const wall = await searchWall(q, WALL_MOST, this.#narrow);
			if (turn === this.#turn) this.#hang(wall, WALL_MOST);
		} catch {
			if (turn === this.#turn) this.failed = true;
		} finally {
			if (turn === this.#turn) this.loadingMore = false;
		}
	}

	async #readInside(q: string, live: () => boolean) {
		// Lines inside books are extra: without them the titles still stand.
		const hits = await searchAllTranscripts(q).catch(() => []);
		if (live())
			this.passages = hits
				.map((h) => toItem({ type: 'transcript', ...h }))
				.filter((i): i is ResultItem => !!i);
	}

	async #suggest(r: Request, live: () => boolean) {
		const titles = await suggestTitles(r.q, r.kinds);
		if (live()) this.suggestions = titles;
	}

	async #find(r: Request, live: () => boolean) {
		this.finding = true;
		const found = await findTitles(r.q, r.kinds, r.provider, r.narrow);
		if (!live()) return;
		this.found = found;
		this.finding = false;
	}

	/** The next page. One without a row for this scope isn't worth stopping at. */
	async more(q: string, scope: LibraryScope) {
		const turn = this.#turn;
		const size = pageSize(scope);
		const before = scoped(this.library, scope).length;
		this.loadingMore = true;
		try {
			while (this.library && hasMore(this.library, scope)) {
				const page = await unifiedSearch(
					q,
					size,
					scopeDef(scope).types,
					this.#pages * size,
					this.#narrow
				);
				if (turn !== this.#turn) return;
				this.#pages++;
				this.library = appendPage(this.library, page);
				if (scoped(this.library, scope).length > before) break;
			}
		} catch {
			if (turn === this.#turn) this.failed = true;
		} finally {
			if (turn === this.#turn) this.loadingMore = false;
		}
	}

	async want(item: ResultItem) {
		if (!item.want || this.adding.includes(item.key)) return;
		this.adding = [...this.adding, item.key];
		this.addError = '';
		try {
			const done = asWanted(item, await wantFound(item.want));
			const mark = (f: Found): Found => ({
				...f,
				groups: f.groups.map((g) => ({
					...g,
					items: g.items.map((i) => (i.key === item.key ? done : i))
				}))
			});
			if (this.found) this.found = mark(this.found);
			this.late = this.late.map((l) => ({ ...l, found: mark(l.found) }));
			this.added = { ...this.added, [item.key]: done };
		} catch (e) {
			this.addError = errorText(e, `Could not add ${item.title}`);
		} finally {
			this.adding = this.adding.filter((k) => k !== item.key);
		}
	}
}
