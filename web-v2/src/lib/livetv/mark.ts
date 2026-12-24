export interface Mark {
	text: string;
	tag: string | null;
	hue: number;
}

const PREFIX =
	/^\s*(?:\[?(?:[A-Z]{2}(?:-[A-Z0-9+]+)?\]?\s*|[A-Z]{3}\]?|4[Kk])[:|]|[A-Z]{2}\s+[-–]\s)\s*/;
const QUALITY = /[\s/]*[[(]?\b(4K|UHD|FHD|HD|SD|HEVC|1080p|720p)\b[\])]?\s*$/i;

/** Small raised letters and dots providers hang on the end: ᴴᴰ, ᴿᴬᵂ, ⱽᴵᴾ, ◉. */
const RAISED = /\s*([\u1d2c-\u1d6a\u2c7d]+|◉)\s*$/;

/** What stands in for a missing logo: the channel's own name set as a wordmark, without the
 *  country prefix and quality suffix IPTV sources wrap around it. */
export function channelMark(name: string): Mark {
	let text = name.replace(PREFIX, '').trim();
	let tag: string | null = null;
	for (let m = RAISED.exec(text); m && m.index > 0; m = RAISED.exec(text)) {
		tag = QUALITY.exec(m[1].normalize('NFKC'))?.[1] ?? tag;
		text = text.slice(0, m.index);
	}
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

/** A channel's name for a line of text. IPTV names lose their wrapping, as in the channel lists. */
export function shownName(c: { source: 'tuner' | 'iptv'; name: string }): string {
	return c.source === 'iptv' ? channelMark(c.name).text : c.name;
}

/** An event stream is named after its match, which the sheet already says: what is left is the slot
 *  it plays in, last of many parts or first of two. */
export function streamName(name: string): string {
	const parts = name.split(' | ');
	if (parts.length > 3) return parts[parts.length - 1];
	return /^[A-Z]{2} \(.+\)$/.test(parts[0]) ? parts[0] : name;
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
