import * as api from '#lib/api/index.js';
import type { MetadataResult } from '#lib/api/index.js';
import type { Book } from '#lib/api/types.js';
import { joinMeta } from '#lib/media/format.js';
import { membershipsOf } from '#lib/books/memberships.js';
import { bookCover } from '#lib/books/tiles.js';
import { editPayload, type EditForm } from '#lib/books/manage/edit.js';
import { formFor, patchFrom, type DetailsForm } from '#lib/audiobook/details.js';
import type { Candidate, DetailField, Match, TitleAdapter } from './adapter.js';
import type { FieldSpec } from './sources.js';
import { bookExtras, bookLinks, bookValues, resultLine } from './book.js';

const LABEL: Record<string, string> = {
	hardcover: 'Hardcover',
	openlibrary: 'Open Library',
	googlebooks: 'Google Books',
	audible: 'Audible',
	goodreads: 'Goodreads',
	audnexus: 'Audible'
};
const label = (p: string) => LABEL[p] ?? p.charAt(0).toUpperCase() + p.slice(1);

function toMatch(r: MetadataResult, byTitle: boolean): Match {
	return {
		provider: r.provider,
		label: label(r.provider),
		title: r.title,
		meta: resultLine(r),
		art: r.cover_url,
		byTitle,
		values: bookValues(r),
		images: { cover: r.cover_url ? [r.cover_url] : [] },
		raw: r
	};
}

const keyOf = (r: MetadataResult, i: number) => r.external_id ?? `${r.provider}:${i}`;

export function bookAdapter(book: Book, audio: boolean): TitleAdapter {
	const cover = bookCover(book);
	const ids = book.identifiers ?? {};
	const author = book.authors[0]?.name;
	const main = membershipsOf(book).length > 1 ? 'Main series' : 'Series';
	const number = membershipsOf(book).length > 1 ? 'Number in main series' : 'Number in series';
	let seen = new Map<string, MetadataResult>();

	const form: Record<string, unknown> = audio
		? { ...formFor(book), cover }
		: ({
				title: book.title,
				authors: book.authors.map((a) => a.name).join(', '),
				series: book.series_name ?? '',
				seriesIndex: book.series_index == null ? '' : String(book.series_index),
				publisher: book.publisher ?? '',
				pubdate: book.pubdate?.slice(0, 10) ?? '',
				language: book.language ?? '',
				genres: (book.genres ?? []).join(', '),
				description: book.description ?? '',
				cover
			} satisfies EditForm & { cover: string | null });

	const fields: DetailField[] = [
		{ key: 'title', label: 'Title', input: 'text', wide: true, required: true },
		{ key: 'series', label: main, input: 'text' },
		{ key: 'seriesIndex', label: number, input: 'number' },
		{ key: 'publisher', label: 'Publisher', input: 'text' },
		{ key: 'pubdate', label: 'Published', input: 'date' },
		...(audio
			? []
			: [{ key: 'language', label: 'Language', input: 'text', placeholder: 'en' } as DetailField]),
		{ key: 'genres', label: 'Genres', input: 'chips', wide: true },
		{ key: 'description', label: 'Description', input: 'textarea', wide: true },
		...(audio
			? [{ key: 'abridged', label: 'Abridged edition', input: 'check', wide: true } as DetailField]
			: [])
	];

	const compare: FieldSpec[] = [
		{ key: 'title', label: 'Title', kind: 'text' },
		{ key: 'authors', label: 'Authors', kind: 'list' },
		{ key: 'series', label: main, kind: 'text' },
		{ key: 'seriesIndex', label: number, kind: 'text' },
		{ key: 'publisher', label: 'Publisher', kind: 'text' },
		{ key: 'pubdate', label: 'Published', kind: 'text' },
		...(audio ? [] : [{ key: 'language', label: 'Language', kind: 'text' } as FieldSpec]),
		{ key: 'description', label: 'Description', kind: 'long' },
		{ key: 'genres', label: 'Genres', kind: 'list', combine: true },
		{ key: 'cover', label: audio ? 'Cover' : 'Book cover', kind: 'art' }
	];

	async function search(q: string, opts: { provider?: string; author?: string }) {
		const results = await api.searchBooks(q, opts);
		seen = new Map([
			...seen,
			...results.map((r, i) => [`${r.provider}|${keyOf(r, i)}`, r] as const)
		]);
		return results.map((r, i) => ({ r, key: keyOf(r, i) }));
	}

	return {
		noun: audio ? 'audiobook' : 'book',
		title: book.title,
		sub: joinMeta(
			audio ? 'Audiobook' : 'Book',
			book.authors.map((a) => a.name).join(', '),
			book.pubdate?.slice(0, 4)
		),
		posterRatio: audio ? '1 / 1' : '2 / 3',
		poster: cover,
		form,
		fields,
		peopleFields: [
			{
				key: 'authors',
				label: 'Written by',
				input: 'chips',
				wide: true,
				placeholder: 'Add an author'
			},
			...(audio
				? [{ key: 'narrator', label: 'Read by', input: 'text', wide: true } as DetailField]
				: [])
		],
		compare,
		art: [
			{
				key: 'cover',
				label: 'Cover',
				ratio: audio ? '1 / 1' : '2 / 3',
				current: cover,
				upload: (f) => api.uploadBookCover(book.id, f)
			}
		],
		linked: Object.keys(ids)
			.filter((k) => k in LABEL)
			.map(label),
		genres: async () =>
			(await api.getBookGenres()).map((g) => ({
				name: g.name,
				sub: `${g.book_count} in your library`
			})),
		find: async () => {
			const hits = await search(book.title, { author });
			const byProvider = new Map<string, Match>();
			for (const { r } of hits) {
				const linkedHere = !!r.external_id && ids[r.provider] === r.external_id;
				const had = byProvider.get(r.provider);
				if (!had || (linkedHere && had.byTitle))
					byProvider.set(r.provider, toMatch(r, !linkedHere));
			}
			const matches = [...byProvider.values()];
			return { matches, failed: [], missing: [], asked: matches.length };
		},
		candidates: async (provider, q): Promise<Candidate[]> =>
			(await search(q, { provider }))
				.slice(0, 8)
				.map(({ r, key }) => ({ id: key, title: r.title, meta: resultLine(r), art: r.cover_url })),
		pick: async (provider, id) => {
			const r = seen.get(`${provider}|${id}`);
			if (!r) throw new Error('That match is gone. Search again.');
			return toMatch(r, ids[provider] !== r.external_id);
		},
		save: async ({ form, original, linked, reviewed }) => {
			const raw = linked.map((m) => m.raw as MetadataResult);
			const extras = bookExtras(form as unknown as { authors: string; series: string }, raw, book);
			const identifiers = bookLinks(ids, raw, reviewed);
			if (audio) {
				const patch = patchFrom(form as unknown as DetailsForm);
				if (typeof patch === 'string') throw new Error(patch);
				await api.updateAudiobookDetails(book.id, patch);
				const more = { ...extras, ...(identifiers ? { identifiers } : {}) };
				if (Object.keys(more).length) await api.updateBook(book.id, more);
			} else {
				if (!String(form.title ?? '').trim()) throw new Error('A book needs a title.');
				const body = {
					...(editPayload(form as unknown as EditForm, book) ?? {}),
					...extras,
					...(identifiers ? { identifiers } : {})
				};
				if (Object.keys(body).length) await api.updateBook(book.id, body);
			}
			if (form.cover && form.cover !== original.cover)
				await api.setCoverFromUrl(book.id, String(form.cover));
		}
	};
}
