import { errorText } from '@koblibs/ui';
import {
	searchAllTranscripts,
	searchSettings,
	unifiedSearch,
	type SettingHit,
	type UnifiedSearchResponse
} from '#lib/api/index.js';
import { findTitles, wantsMore, type FindKind, type Found } from './find.js';
import type { TitleNarrowing } from '#lib/api/search.js';
import { appendPage, hasMore, scoped, sections, toItem, type ResultItem } from './results.js';
import { scopeDef, type LibraryScope, type Scope } from './scopes.js';
import { suggestTitles, type Suggestion } from './suggest.js';
import { asWanted, wantFound } from './want.js';

const ALL_LIMIT = 8;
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

/** The requests behind the palette. Library hits come first; the providers are asked after them. */
export class PaletteSearch {
	library = $state.raw<UnifiedSearchResponse | null>(null);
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
	#pages = 1;
	#narrow: TitleNarrowing = {};
	#turn = 0;
	#asked = '';

	/** Runs after a pause in typing; the returned function drops it when something newer comes. */
	schedule(r: Request): () => void {
		const turn = ++this.#turn;
		const live = () => turn === this.#turn;
		const asked = [r.q, r.scope, r.kinds, r.provider, ...Object.entries(r.narrow)].join('|');
		if (asked !== this.#asked) {
			this.#asked = asked;
			this.found = null;
			this.suggestions = [];
			this.passages = [];
		}
		this.failed = this.loadingMore = false;
		this.addError = '';
		this.searching = this.finding = false;
		if (!r.q || r.scope === 'ask') {
			this.library = null;
			this.settings = [];
			return () => {};
		}
		const find = r.scope === 'find';
		if (find) this.finding = true;
		else this.searching = true;
		const t = setTimeout(
			() => void (find ? this.#find(r, live) : this.#search(r, live)),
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
		try {
			const [library, settings] = await Promise.all([
				unifiedSearch(
					q,
					scope === 'all' ? ALL_LIMIT : pageSize(scope),
					scopeDef(scope).types,
					0,
					r.narrow
				),
				// Settings have their own index; a failure there leaves the rest.
				(scope === 'all' && !narrowed) || scope === 'settings'
					? searchSettings(q, scope === 'all' ? ALL_LIMIT : SETTINGS_LIMIT).catch(
							(): SettingHit[] => []
						)
					: []
			]);
			if (!live()) return;
			this.library = library;
			this.#pages = 1;
			this.settings = settings;
		} catch {
			if (live()) this.failed = true;
		} finally {
			if (live()) this.searching = false;
		}
		if (!live()) return;
		if (scope === 'audiobooks' && !scoped(this.library, scope).length) await this.more(q, scope);
		const kinds = KINDS_OF[scope]?.filter((k) => !narrowed || k !== 'book');
		if (!live() || !r.canFind || !kinds || q.length < 3 || this.found) return;
		if (!wantsMore(sections(this.library, { q }), q)) return;
		await sleep(350);
		if (live()) await this.#find({ ...r, kinds }, live);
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
		void this.#suggest(r, live);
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
			if (this.found)
				this.found = {
					...this.found,
					groups: this.found.groups.map((g) => ({
						...g,
						items: g.items.map((i) => (i.key === item.key ? done : i))
					}))
				};
		} catch (e) {
			this.addError = errorText(e, `Could not add ${item.title}`);
		} finally {
			this.adding = this.adding.filter((k) => k !== item.key);
		}
	}
}
