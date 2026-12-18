import type { WatchProviderInfo } from '#lib/api/discover.js';

export interface Service {
	id: number;
	name: string;
}

export function filterServices(list: WatchProviderInfo[], query: string): WatchProviderInfo[] {
	const q = query.trim().toLowerCase();
	return q ? list.filter((p) => p.provider_name.toLowerCase().includes(q)) : list;
}

/** Keeps saved services the current region's list no longer offers, so
 *  switching country does not silently drop them. */
export function servicesToSave(
	available: WatchProviderInfo[],
	saved: Service[],
	selected: ReadonlySet<number>
): Service[] {
	const out: Service[] = available
		.filter((p) => selected.has(p.provider_id))
		.map((p) => ({ id: p.provider_id, name: p.provider_name }));
	const have = new Set(out.map((s) => s.id));
	for (const s of saved) if (selected.has(s.id) && !have.has(s.id)) out.push(s);
	return out;
}

export function watchError(raw: string): string {
	if (/not enabled|api key not configured/i.test(raw))
		return 'Needs TMDB. Turn on TMDB and add its API key under Metadata providers.';
	return 'The list of services could not be loaded from TMDB.';
}

export function sameSelection(saved: Service[], selected: ReadonlySet<number>): boolean {
	return saved.length === selected.size && saved.every((s) => selected.has(s.id));
}
