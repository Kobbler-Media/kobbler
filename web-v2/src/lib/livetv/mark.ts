export interface Mark {
	text: string;
	tag: string | null;
	hue: number;
}

const PREFIX = /^\s*(?:\[?[A-Z]{2,3}\]?\s*[:|]|[A-Z]{2}\s+[-–]\s)\s*/;
const QUALITY = /\s*[[(]?\b(4K|UHD|FHD|HD|SD|HEVC|1080p|720p)\b[\])]?\s*$/i;

/** What stands in for a missing logo: the channel's own name set as a wordmark, without the
 *  country prefix and quality suffix IPTV sources wrap around it. */
export function channelMark(name: string): Mark {
	let text = name.replace(PREFIX, '').trim();
	let tag: string | null = null;
	for (let m = QUALITY.exec(text); m && m.index > 0; m = QUALITY.exec(text)) {
		tag = m[1].toUpperCase();
		text = text.slice(0, m.index).trim();
	}
	text ||= name.trim();
	// Hashed on the first word, so a broadcaster's channels share a colour.
	let h = 0;
	for (const c of text.split(' ')[0].toLowerCase()) h = (h * 31 + c.charCodeAt(0)) % 360;
	return { text, tag, hue: h };
}

/** Font size and line count that fit a wordmark in a tile, judged by average letter width. */
export function fitMark(
	text: string,
	width: number,
	height: number
): { size: number; lines: number } {
	const longest = Math.max(...text.split(/\s+/).map((w) => w.length));
	let best = { size: 0, lines: 1 };
	for (let lines = 1; lines <= 3; lines++) {
		const perLine = Math.max(longest, Math.ceil(text.length / lines));
		const size = Math.min(width / (perLine * 0.62), height / (lines * 1.12), height * 0.36);
		if (size > best.size + 0.5) best = { size, lines };
	}
	return { size: Math.max(10, Math.round(best.size * 10) / 10), lines: best.lines };
}
