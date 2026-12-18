/** A file's waveform from the peaks endpoint: a min/max pair of signed bytes
 *  for every slice of audio, `perSecond` slices a second. */
export interface Peaks {
	perSecond: number;
	/** Bars are drawn against this, so a quiet recording still shows its pauses. */
	loudest: number;
	data: Int8Array;
}

/** Header is [version 1, slices per second], then the pairs. */
export function parsePeaks(buf: ArrayBuffer): Peaks | null {
	const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
	if (head.length < 2 || head[0] !== 1 || head[1] === 0) return null;
	const data = new Int8Array(buf, 2);
	let loudest = 1;
	for (const v of data) loudest = Math.max(loudest, Math.abs(v));
	return { perSecond: head[1], loudest, data };
}

/** Loudness (0 to 1) of `n` bars across `span` seconds from `from`; null
 *  where the window runs off either end of the file. */
export function bars(p: Peaks, from: number, span: number, n: number): (number | null)[] {
	const pairs = Math.floor(p.data.length / 2);
	const step = span / n;
	return Array.from({ length: n }, (_, b) => {
		const i0 = Math.max(0, Math.floor((from + b * step) * p.perSecond));
		const i1 = Math.min(pairs, Math.ceil((from + (b + 1) * step) * p.perSecond));
		if (i1 <= i0) return null;
		let peak = 0;
		for (let i = i0; i < i1; i++)
			peak = Math.max(peak, Math.abs(p.data[i * 2]), Math.abs(p.data[i * 2 + 1]));
		return peak / p.loudest;
	});
}

/** The time under a click `frac` of the way across a window, inside the file
 *  and to a tenth of a second. */
export function timeAt(from: number, span: number, frac: number, duration: number): number {
	const t = from + Math.min(1, Math.max(0, frac)) * span;
	return Math.round(Math.min(duration, Math.max(0, t)) * 10) / 10;
}
