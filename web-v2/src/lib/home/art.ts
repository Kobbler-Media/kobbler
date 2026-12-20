import { tintOf } from '#lib/media/tint.js';
import type { Tile } from '#lib/media/tile.js';

/** A picture ready to paint: decoded, with the page tint taken from it. */
export interface Art {
	img: HTMLImageElement | null;
	tint?: string;
	/** A poster standing in for a backdrop: blown up and cropped, so it only hints. */
	faint?: boolean;
}

async function decoded(src: string): Promise<HTMLImageElement> {
	const img = new Image();
	img.alt = '';
	// Painted in the frame it is inserted, so a crossfade never starts on an empty layer.
	img.decoding = 'sync';
	img.fetchPriority = 'high';
	img.src = src;
	await img.decode();
	return img;
}

/** The tile's backdrop, else its poster, else nothing. Waits for the logo too, so the hero's
 *  text can swap in the same frame as the picture. */
export async function loadArt(tile: Tile): Promise<Art> {
	const logo = tile.logo ? decoded(tile.logo).catch(() => null) : null;
	let art: Art = { img: null };
	for (const src of [tile.backdrop, tile.poster]) {
		if (!src) continue;
		try {
			const img = await decoded(src);
			art = { img, tint: tintOf(img), faint: src !== tile.backdrop };
			break;
		} catch {
			continue;
		}
	}
	await logo;
	return art;
}
