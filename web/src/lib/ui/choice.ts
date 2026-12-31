const PAGE = 8;

/** Where a key moves the highlight of a list box, or null when it isn't one that does. */
export function moveTo(key: string, at: number, count: number): number | null {
	const last = count - 1;
	const to: Record<string, number> = {
		ArrowDown: at + 1,
		ArrowUp: at - 1,
		PageDown: at + PAGE,
		PageUp: at - PAGE,
		Home: 0,
		End: last
	};
	return key in to ? Math.max(0, Math.min(last, to[key])) : null;
}

/** The option typed text lands on. The same letter again goes round those that start with it. */
export function typedMatch(labels: string[], typed: string, at: number): number | null {
	const text = typed.toLowerCase();
	const repeated = text.length > 1 && [...text].every((c) => c === text[0]);
	const wanted = repeated ? text[0] : text;
	const from = wanted.length === 1 ? at + 1 : at;
	for (let i = 0; i < labels.length; i++) {
		const j = (from + i) % labels.length;
		if (labels[j].toLowerCase().startsWith(wanted)) return j;
	}
	return null;
}
