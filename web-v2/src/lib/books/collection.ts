import * as api from '#lib/api/index.js';
import type { AuthorSummary, SeriesSummary } from '#lib/api/types.js';
import { AUTHOR_MODES, SERIES_MODES } from './want.js';

export type Kind = 'author' | 'series';

/** One table so the author and series pages share their Manage tab. */
export const OPS = {
	author: {
		noun: 'author',
		wantTitle: "Want this author's books",
		modes: AUTHOR_MODES,
		defaultMode: 'none',
		setWant: (id: string, mode: string) => api.setAuthorAutoWant(id, mode),
		wantAll: async (id: string) => (await api.wantAllPendingForAuthor(id)).wanted_count,
		unwantAll: async (id: string) => (await api.unwantAllForAuthor(id)).unwanted_count,
		refresh: (id: string) => api.refreshAuthorMetadata(id),
		merge: (id: string, target: string) => api.mergeAuthors(id, target),
		remove: (id: string) => api.deleteAuthor(id),
		search: async (q: string) =>
			(await api.getAuthors({ search: q, limit: 20, include_no_books: true })).items as (
				AuthorSummary | SeriesSummary
			)[]
	},
	series: {
		noun: 'series',
		wantTitle: 'Want this series',
		modes: SERIES_MODES,
		defaultMode: 'inherit',
		setWant: (id: string, mode: string) => api.setSeriesAutoWant(id, mode),
		wantAll: async (id: string) => (await api.wantAllPendingForSeries(id)).wanted_count,
		unwantAll: async (id: string) => (await api.unwantAllForSeries(id)).unwanted_count,
		refresh: (id: string) => api.refreshSeriesMetadata(id),
		merge: (id: string, target: string) => api.mergeSeries(id, target),
		remove: (id: string) => api.deleteSeries(id),
		search: async (q: string) =>
			(await api.getSeries({ search: q, limit: 20, include_no_books: true })).items as (
				AuthorSummary | SeriesSummary
			)[]
	}
} as const;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
