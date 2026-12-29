/** Location aliases are stored as a map; the editor shows one "From=To" per line. */
export function aliasesText(meta: Record<string, unknown> | null | undefined): string {
	const a = meta?.location_aliases;
	if (!a || typeof a !== 'object') return '';
	return Object.entries(a as Record<string, string>)
		.map(([k, v]) => `${k}=${v}`)
		.join('\n');
}

export function parseAliases(text: string): Record<string, string> | null {
	const out: Record<string, string> = {};
	for (const line of text.split('\n')) {
		const t = line.trim();
		const eq = t.indexOf('=');
		if (eq > 0 && t.slice(eq + 1).trim()) out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
	}
	return Object.keys(out).length ? out : null;
}

/** Merges the search settings into the league's sport_metadata without dropping other keys. */
export function withSearchSettings(
	meta: Record<string, unknown> | null | undefined,
	searchTitle: string,
	aliases: string
): Record<string, unknown> {
	return {
		...(meta ?? {}),
		search_title: searchTitle.trim() || null,
		location_aliases: parseAliases(aliases)
	};
}
