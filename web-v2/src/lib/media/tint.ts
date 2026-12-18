const cache = new Map<string, string>();

/** Average colour of an image, darkened, for the flat page tint behind art.
 *  Same-origin API images only; a tainted canvas just yields no tint. */
export function tintOf(img: HTMLImageElement): string | undefined {
	const key = img.currentSrc || img.src;
	const hit = cache.get(key);
	if (hit) return hit;
	try {
		const c = document.createElement('canvas');
		c.width = c.height = 4;
		const ctx = c.getContext('2d', { willReadFrequently: true });
		if (!ctx) return;
		ctx.drawImage(img, 0, 0, 4, 4);
		const d = ctx.getImageData(0, 0, 4, 4).data;
		let r = 0,
			g = 0,
			b = 0;
		for (let i = 0; i < d.length; i += 4) {
			r += d[i];
			g += d[i + 1];
			b += d[i + 2];
		}
		const n = d.length / 4;
		const tint = mixToBase(r / n, g / n, b / n);
		cache.set(key, tint);
		return tint;
	} catch {
		return;
	}
}

/** Pull the colour toward a dark base so text stays readable on it. */
export function mixToBase(r: number, g: number, b: number, amount = 0.45): string {
	const base = [36, 33, 27];
	const m = (c: number, i: number) => Math.round(c * amount + base[i] * (1 - amount));
	return `rgb(${m(r, 0)} ${m(g, 1)} ${m(b, 2)})`;
}
