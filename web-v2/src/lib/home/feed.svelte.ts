import { untrack } from 'svelte';
import { getCalendar, getDiscoverLists, type DiscoverResponse } from '#lib/api/index.js';
import type { CalendarItem } from '#lib/api/types.js';
import { iso, shiftDate } from '#lib/manage/calendar.js';
import { watches } from '#lib/shell/menu.js';
import { auth } from '#lib/state/auth.svelte.js';
import { spotlight } from '#lib/state/spotlight.svelte.js';
import { loadLiveNow, type LiveNow } from './live.js';
import { HiddenTiles } from './hidden.svelte.js';

export interface FeedDeps {
	lists: () => Promise<DiscoverResponse>;
	week: () => Promise<CalendarItem[]>;
	live: () => Promise<LiveNow | null>;
}

const live: FeedDeps = {
	lists: getDiscoverLists,
	week: () => {
		const today = iso(new Date());
		return getCalendar(today, shiftDate(today, 7));
	},
	live: async () =>
		watches(auth.shown)
			? null
			: loadLiveNow({
					tuner: auth.shown.has('livetv') && auth.canManage,
					iptv: auth.shown.has('iptv')
				})
};

/** What Home last showed, kept for the session so coming back draws at once and refreshes behind. */
export class HomeFeed {
	discover = $state.raw<DiscoverResponse | null>(null);
	/** Null until the first answer; Home never waits for it. */
	calendar = $state.raw<CalendarItem[] | null>(null);
	/** What is on television now; asked for once the rest is there. */
	onAir = $state.raw<LiveNow | null>(null);
	hidden = new HiddenTiles();
	#deps: FeedDeps;
	#running: Promise<void> | null = null;
	#age = 0;

	constructor(deps: FeedDeps = live) {
		this.#deps = deps;
	}

	/** Waits only when there is nothing to show yet. */
	async open(): Promise<void> {
		const fresh = this.refresh();
		if (this.discover) fresh.catch(() => {});
		else await fresh;
	}

	refresh(): Promise<void> {
		const run = (this.#running ??= this.#fetch().finally(() => {
			if (this.#running === run) this.#running = null;
		}));
		return run;
	}

	/** The next person to sign in starts from nothing. */
	clear() {
		this.#age++;
		this.#running = null;
		this.discover = null;
		this.calendar = null;
		this.onAir = null;
		this.hidden = new HiddenTiles();
	}

	async #fetch() {
		const age = this.#age;
		void this.#deps
			.week()
			.catch(() => this.calendar ?? [])
			.then((items) => {
				if (age === this.#age) this.calendar = keep(this.calendar, items);
			});
		const lists = await this.#deps.lists();
		if (age !== this.#age) return;
		this.discover = keep(this.discover, lists);
		void this.#deps
			.live()
			.catch(() => this.onAir)
			.then((now) => {
				if (age === this.#age) this.onAir = keep(this.onAir, now);
			});
	}
}

/** The old object when nothing changed, so an idle refresh redraws nothing. */
function keep<T>(old: T, next: T): T {
	return JSON.stringify(old) === JSON.stringify(next) ? old : next;
}

export const home = new HomeFeed();

$effect.root(() => {
	$effect(() => {
		if (auth.status !== 'anon') return;
		home.clear();
		spotlight.clear();
	});
	const menu = $derived(JSON.stringify(auth.menu));
	$effect(() => {
		void menu;
		untrack(() => {
			if (home.discover) home.refresh().catch(() => {});
		});
	});
});
