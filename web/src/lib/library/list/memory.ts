import type { Place } from './window.js';
import type { Slice } from './slice.js';

/** What a list looked like when it was left, so going back shows the same titles at the same place. */
export interface Kept<T = unknown> {
	slice: Slice<T>;
	total?: number;
	scrollY: number;
	/** The first title on screen, unless the view was above the grid. */
	place: Place | null;
}

const MAX = 8;
const kept = new Map<string, Kept>();
let wentBack = false;

if (typeof window !== 'undefined')
	// Capturing, so it runs before SvelteKit starts the page's load.
	window.addEventListener(
		'popstate',
		() => {
			wentBack = true;
			setTimeout(() => (wentBack = false), 2000);
		},
		true
	);

export function remember<T>(key: string, k: Kept<T>) {
	kept.delete(key);
	kept.set(key, k);
	if (kept.size > MAX) kept.delete(kept.keys().next().value!);
}

/** The list as it was left, when arriving by Back or from one of its own titles. */
export function recall<T>(key: string, path: string): Kept<T> | undefined {
	const k = kept.get(key) as Kept<T> | undefined;
	return k && (wentBack || location.pathname.startsWith(path + '/')) ? k : undefined;
}

const STORE = 'kobbler.list-place';

/** Survives a reload, where the list itself doesn't. */
export function rememberPlace(key: string, place: Place | null) {
	try {
		if (place) sessionStorage.setItem(STORE, JSON.stringify({ key, place }));
		else sessionStorage.removeItem(STORE);
	} catch {
		return;
	}
}

let first = true;

/** The title a reloaded page was at. Only the first list after a load can ask. */
export function placeBeforeReload(key: string): Place | undefined {
	if (!first) return;
	first = false;
	const [nav] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
	if (nav?.type !== 'reload') return;
	try {
		const s = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as {
			key: string;
			place: Place;
		} | null;
		return s?.key === key ? s.place : undefined;
	} catch {
		return;
	}
}
