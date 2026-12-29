import {
	append,
	EMPTY,
	fromAround,
	fromStart,
	prepend,
	without,
	type ListResponse,
	type Slice
} from './slice.js';

export const PAGE = 100;
const BIG_PAGE = 200;
/** Past this many rows a live update isn't worth fetching the whole list again for. */
const REFRESH_LIMIT = 1000;

export interface PageRequest {
	limit: number;
	cursor?: string;
	direction?: 'forward' | 'backward';
	around?: string;
	around_before?: number;
	/** Rows already held, for lists that page a search by position. */
	offset?: number;
}

export type FetchPage<T> = (r: PageRequest) => Promise<ListResponse<T>>;

/** One library list: the run of rows held so far and how to grow it either way. */
export class EndlessList<T extends { id: string }> {
	slice = $state.raw<Slice<T>>(EMPTY);
	total = $state<number>();
	failed = $state<'after' | 'before' | null>(null);
	/** The grid wraps every change to the slice, to keep what's on screen where it is. */
	commit: (apply: () => void) => void = (apply) => apply();

	#fetch: FetchPage<T>;
	/** Whether the server can page around a title in this order. */
	#seeks: boolean;
	#busy = new Set<'after' | 'before' | 'reset'>();
	#epoch = 0;

	constructor(fetch: FetchPage<T>, seeks: boolean) {
		this.#fetch = fetch;
		this.#seeks = seeks;
	}

	use(fetch: FetchPage<T>, seeks: boolean, slice: Slice<T>, total?: number) {
		this.#epoch++;
		this.#busy.clear();
		this.#fetch = fetch;
		this.#seeks = seeks;
		this.failed = null;
		this.slice = slice;
		this.total = total;
	}

	async #grow(end: 'after' | 'before', limit = PAGE): Promise<boolean> {
		const { next, prev, items } = this.slice;
		const cursor = end === 'after' ? next : prev;
		if (!cursor || this.#busy.has(end) || this.#busy.has('reset')) return false;
		const epoch = this.#epoch;
		this.#busy.add(end);
		this.failed = null;
		try {
			const page = await this.#fetch({
				limit,
				cursor,
				direction: end === 'after' ? 'forward' : 'backward',
				offset: items.length
			});
			if (epoch !== this.#epoch) return false;
			this.commit(() => (this.slice = (end === 'after' ? append : prepend)(this.slice, page)));
			return true;
		} catch {
			if (epoch === this.#epoch) this.failed = end;
			return false;
		} finally {
			if (epoch === this.#epoch) this.#busy.delete(end);
		}
	}

	after = () => this.#grow('after');
	before = () => this.#grow('before');

	/** Swaps in a new run of rows; growing waits until it's there. */
	async #replace(load: () => Promise<() => void>, held: boolean): Promise<void> {
		const epoch = ++this.#epoch;
		this.#busy.clear();
		this.#busy.add('reset');
		try {
			const apply = await load();
			if (epoch !== this.#epoch) return;
			this.failed = null;
			if (held) this.commit(apply);
			else apply();
		} finally {
			if (epoch === this.#epoch) this.#busy.delete('reset');
		}
	}

	home(): Promise<void> {
		return this.#replace(async () => {
			const page = await this.#fetch({ limit: PAGE });
			return () => {
				this.slice = fromStart(page);
				this.total = page.total_count ?? this.total;
			};
		}, false);
	}

	/** Holds the rows around one title, `before` of them above it. */
	around(id: string, before: number): Promise<void> {
		return this.#replace(async () => {
			const page = await this.#fetch({ limit: PAGE, around: id, around_before: before });
			return () => {
				this.slice = fromAround(page);
				this.total = page.total_count ?? this.total;
			};
		}, false);
	}

	remove(ids: ReadonlySet<string>) {
		const had = this.slice.items.length;
		this.commit(() => (this.slice = without(this.slice, ids)));
		if (this.total != null) this.total -= had - this.slice.items.length;
	}

	/** Fetches again what's around `at` (the first title on screen), keeping the place.
	 *  `force` is for this person's own change; a live update deep in a long list is skipped. */
	async refresh(at: string | null, force = false): Promise<void> {
		const { items } = this.slice;
		const index = Math.max(
			0,
			items.findIndex((x) => x.id === at)
		);
		if (this.#seeks && at && (index >= PAGE || this.slice.prev)) {
			const before = BIG_PAGE / 2;
			return this.#replace(async () => {
				const page = await this.#fetch({ limit: BIG_PAGE, around: at, around_before: before });
				return () => {
					this.slice = fromAround(page);
					this.total = page.total_count ?? this.total;
				};
			}, true);
		}
		if (index > REFRESH_LIMIT && !force) return;
		return this.#replace(async () => {
			const need = Math.max(index + PAGE, Math.min(items.length, BIG_PAGE));
			const page = await this.#fetch({ limit: Math.min(need, BIG_PAGE) });
			let s = fromStart(page);
			while (s.next && s.items.length < need)
				s = append(
					s,
					await this.#fetch({
						limit: BIG_PAGE,
						cursor: s.next,
						direction: 'forward',
						offset: s.items.length
					})
				);
			return () => {
				this.slice = s;
				this.total = page.total_count ?? this.total;
			};
		}, true);
	}

	/** Loads whatever is missing at both ends. False when a page failed or the list changed. */
	async all(): Promise<boolean> {
		const epoch = this.#epoch;
		while (this.slice.next || this.slice.prev) {
			const end = this.slice.next ? 'after' : 'before';
			if (this.#busy.has(end)) await new Promise((r) => setTimeout(r, 30));
			else if (!(await this.#grow(end, BIG_PAGE))) return false;
			if (epoch !== this.#epoch) return false;
		}
		return true;
	}
}
