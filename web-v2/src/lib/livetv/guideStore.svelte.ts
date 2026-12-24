import type { GuideChannel, GuideProgramme, GuideRow, Window } from './guide.js';
import type { Range } from './virtual.js';

const HOUR = 3_600_000;
export const BLOCK = 3 * HOUR;
const CHANNEL_PAGE = 60;
const TILE_ROWS = 20;

export interface GuideFeed {
	channels(offset: number, limit: number): Promise<{ items: GuideChannel[]; total: number }>;
	programmes(ids: string[], from: number, to: number): Promise<GuideRow[]>;
}

export const blockOf = (t: number) => Math.floor(t / BLOCK);

/** A channel's programmes after re-reading one window of time: that window is replaced whole,
 *  so a programme the guide dropped goes too. */
export function replaceWindow(
	old: GuideProgramme[],
	fresh: GuideProgramme[],
	w: Window
): GuideProgramme[] {
	const ids = new Set(fresh.map((p) => p.id));
	return [
		...old.filter((p) => (p.end <= w.from || p.start >= w.to) && !ids.has(p.id)),
		...fresh
	].sort((a, b) => a.start - b.start);
}

/**
 * The guide as a sparse sheet: channels down, time across. Views say which part is on screen
 * with `want`, and only the missing tiles are fetched.
 */
export class GuideStore {
	#version = $state(0);
	#total = $state(0);
	failed = $state(false);
	#feed: GuideFeed;
	#channels: (GuideChannel | undefined)[] = [];
	#programmes = new Map<string, GuideProgramme[]>();
	#pages = new Set<number>();
	/** "tile:block" once asked for; true when it has arrived. */
	#tiles = new Map<string, boolean>();
	#wanted: { rows: Range; time: Window } | null = null;

	constructor(
		feed: GuideFeed,
		seed: { channels: GuideChannel[]; total: number; rows?: GuideRow[]; window?: Window }
	) {
		this.#feed = feed;
		this.#total = seed.total;
		seed.channels.forEach((c, i) => (this.#channels[i] = c));
		for (let p = 0; p * CHANNEL_PAGE < seed.channels.length; p++) this.#pages.add(p);
		if (seed.rows && seed.window) {
			for (const r of seed.rows) this.#programmes.set(r.channel.id, r.programmes);
			for (let t = 0; t * TILE_ROWS < seed.channels.length; t++)
				for (let b = blockOf(seed.window.from); b < blockOf(seed.window.to); b++)
					this.#tiles.set(`${t}:${b}`, true);
		}
	}

	get total() {
		return this.#total;
	}

	channelAt(i: number): GuideChannel | undefined {
		void this.#version;
		return this.#channels[i];
	}

	/** A folded channel is found by the row that stands for it. */
	indexOf(id: string): number {
		return this.#channels.findIndex((c) => c?.id === id || c?.alternates.includes(id));
	}

	programmes(id: string): GuideProgramme[] {
		void this.#version;
		return this.#programmes.get(id) ?? [];
	}

	/** False while the answer is still on its way, so a view can tell "nothing on" from "not yet". */
	ready(i: number, t: number): boolean {
		void this.#version;
		return this.#tiles.get(`${Math.floor(i / TILE_ROWS)}:${blockOf(t)}`) === true;
	}

	/** The unbroken stretch of time around `t` that has arrived for a row, or null. A lane sets cards
	 *  end to end, so it must not join two stretches with unread hours between them. */
	stretch(i: number, t: number): Window | null {
		if (!this.ready(i, t)) return null;
		let from = blockOf(t);
		let to = from + 1;
		while (this.ready(i, (from - 1) * BLOCK)) from--;
		while (this.ready(i, to * BLOCK)) to++;
		return { from: from * BLOCK, to: to * BLOCK };
	}

	want(rows: Range, time: Window) {
		this.#wanted = { rows, time };
		this.fetch(rows, time);
	}

	/** Reads what is missing without making it what a refresh re-reads. */
	fetch(rows: Range, time: Window) {
		for (
			let p = Math.floor(rows.from / CHANNEL_PAGE);
			p * CHANNEL_PAGE < Math.min(rows.to, this.#total);
			p++
		) {
			if (!this.#pages.has(p)) void this.#loadPage(p);
		}
		const b0 = blockOf(time.from);
		const b1 = blockOf(time.to - 1);
		for (
			let t = Math.floor(rows.from / TILE_ROWS);
			t * TILE_ROWS < Math.min(rows.to, this.#total);
			t++
		) {
			if (!this.#channels[t * TILE_ROWS]) continue;
			let first: number | null = null;
			for (let b = b0; b <= b1 + 1; b++) {
				const missing = b <= b1 && !this.#tiles.has(`${t}:${b}`);
				if (missing) first ??= b;
				else if (first != null) {
					void this.#loadTile(t, first, b);
					first = null;
				}
			}
		}
	}

	/** Re-reads what is on screen and forgets the rest; the old programmes stay up meanwhile. */
	refresh() {
		this.#tiles.clear();
		this.failed = false;
		if (this.#wanted) this.want(this.#wanted.rows, this.#wanted.time);
	}

	async #loadPage(p: number) {
		this.#pages.add(p);
		try {
			const r = await this.#feed.channels(p * CHANNEL_PAGE, CHANNEL_PAGE);
			r.items.forEach((c, i) => (this.#channels[p * CHANNEL_PAGE + i] = c));
			this.#total = r.total;
			this.#version++;
			if (this.#wanted) this.want(this.#wanted.rows, this.#wanted.time);
		} catch {
			this.#pages.delete(p);
			this.failed = true;
		}
	}

	async #loadTile(t: number, b0: number, b1: number) {
		const keys = Array.from({ length: b1 - b0 }, (_, i) => `${t}:${b0 + i}`);
		for (const k of keys) this.#tiles.set(k, false);
		const ids = this.#channels
			.slice(t * TILE_ROWS, (t + 1) * TILE_ROWS)
			.flatMap((c) => (c ? [c.id] : []));
		const w = { from: b0 * BLOCK, to: b1 * BLOCK };
		try {
			const rows = await this.#feed.programmes(ids, w.from, w.to);
			for (const r of rows)
				this.#programmes.set(
					r.channel.id,
					replaceWindow(this.#programmes.get(r.channel.id) ?? [], r.programmes, w)
				);
			for (const k of keys) this.#tiles.set(k, true);
			this.#version++;
		} catch {
			for (const k of keys) this.#tiles.delete(k);
			this.failed = true;
		}
	}
}
