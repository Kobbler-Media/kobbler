import type { TranscriptSearchResult } from '#lib/api/audiobooks.js';
import type { UnifiedSearchResponse } from '#lib/api/search.js';
import type { Access } from '#lib/shell/palette/pages.js';
import { shape, toItem, type ResultItem, type ResultSection } from '#lib/shell/palette/results.js';
import type { AddKind } from './addFlows.js';

/** The API's limit is per index; federation returns up to ten times that across all of them. */
export const SEARCH_STEP = 10;

export interface SearchView {
	top: ResultItem[];
	sections: ResultSection[];
	total: number;
}

// Unified search leaves transcripts out (too noisy beside titles), so passages come from their own endpoint.
export function passageSection(hits: TranscriptSearchResult[]): ResultSection | null {
	const items = hits
		.map((h) => toItem({ type: 'transcript', ...h }))
		.filter((i): i is ResultItem => !!i);
	return items.length ? { key: 'passages', label: 'Passages in your books', items, more: 0 } : null;
}

export function searchView(
	res: UnifiedSearchResponse,
	section: string | null,
	passages: TranscriptSearchResult[] = [],
	access?: Access
): SearchView {
	const shaped = shape(res, 'all', access, Number.POSITIVE_INFINITY);
	const top = shaped.top;
	const lines = passageSection(passages);
	const sections = lines ? [...shaped.sections, lines] : shaped.sections;
	const shown = section ? sections.filter((s) => s.key === section) : sections;
	return {
		top: section ? [] : top,
		sections: section ? mergeTop(shown, top) : shown,
		total: top.length + sections.reduce((n, s) => n + s.items.length, 0)
	};
}

// With one section picked the top tiles are hidden, so their hits go back to the head of that section.
function mergeTop(sections: ResultSection[], top: ResultItem[]): ResultSection[] {
	return sections.map((s) => {
		const own = top.filter((t) => sectionOf(t) === s.key);
		return { ...s, items: [...own, ...s.items] };
	});
}

function sectionOf(i: ResultItem): string {
	const type = i.key.split(':')[0];
	if (type === 'movie' || type === 'tv_show') return 'video';
	if (type === 'book' || type === 'author') return 'books';
	if (type === 'person') return 'people';
	return '';
}

export function mayHaveMore(res: UnifiedSearchResponse, limit: number): boolean {
	return res.top_hits.length + res.remaining.length >= limit * 10;
}

export const ADD_KINDS: { id: 'all' | AddKind; label: string }[] = [
	{ id: 'all', label: 'All' },
	{ id: 'movie', label: 'Movies' },
	{ id: 'tv', label: 'TV shows' },
	{ id: 'book', label: 'Books' }
];

export function addKinds(k: string | null): AddKind[] {
	return k === 'movie' || k === 'tv' || k === 'book' ? [k] : ['tv', 'movie', 'book'];
}
