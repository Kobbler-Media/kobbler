import type { Tile } from '#lib/media/tile.js';

/** The item behind the home page's fixed art layer. Hover/focus requests are
 *  debounced so skimming a row doesn't strobe; the last item sticks when the
 *  pointer leaves. */
class Spotlight {
	tile = $state<Tile | null>(null);
	tint = $state<string | undefined>(undefined);
	#timer: ReturnType<typeof setTimeout> | undefined;

	request(tile: Tile, delay = 150) {
		clearTimeout(this.#timer);
		if (tile.key === this.tile?.key) return;
		this.#timer = setTimeout(() => {
			for (const src of [tile.backdrop, tile.logo]) if (src) new Image().src = src;
			this.tile = tile;
		}, delay);
	}

	set(tile: Tile | null) {
		clearTimeout(this.#timer);
		this.tile = tile;
	}
}

export const spotlight = new Spotlight();
