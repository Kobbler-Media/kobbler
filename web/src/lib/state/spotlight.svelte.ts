import { loadArt, type Art } from '#lib/home/art.js';
import type { Tile } from '#lib/media/tile.js';

/** How long the pointer rests on a card before the page follows it. */
export const REST_MS = 150;
/** How long the text waits for a slow picture before it changes without it. */
export const PATIENCE_MS = 1200;

/** The title behind the home page's hero. Text and picture change together once the picture is
 *  decoded, and only the latest request wins, so skimming a row never queues up fades. */
export class Spotlight {
	tile = $state.raw<Tile | null>(null);
	art = $state.raw<Art | null>(null);
	#timer: ReturnType<typeof setTimeout> | undefined;
	#turn = 0;
	#wanted: string | undefined;
	#load: (t: Tile) => Promise<Art>;

	constructor(load: (t: Tile) => Promise<Art> = loadArt) {
		this.#load = load;
	}

	/** Pointer or focus landed on a card. */
	request(tile: Tile) {
		clearTimeout(this.#timer);
		if (tile.key === this.#wanted) return;
		this.#timer = setTimeout(() => void this.#change(tile, PATIENCE_MS), REST_MS);
	}

	/** Text now, picture when it is ready. */
	show(tile: Tile) {
		clearTimeout(this.#timer);
		void this.#change(tile, 0);
	}

	clear() {
		clearTimeout(this.#timer);
		this.#turn++;
		this.#wanted = undefined;
		this.tile = null;
		this.art = null;
	}

	async #change(tile: Tile, patience: number) {
		const turn = ++this.#turn;
		this.#wanted = tile.key;
		const loading = this.#load(tile);
		if (patience) await Promise.race([loading, new Promise((r) => setTimeout(r, patience))]);
		if (turn !== this.#turn) return;
		this.tile = tile;
		const art = await loading;
		if (turn === this.#turn) this.art = art;
	}
}

export const spotlight = new Spotlight();
