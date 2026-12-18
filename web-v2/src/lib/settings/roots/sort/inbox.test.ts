import { describe, expect, it } from 'vitest';
import type { InboxItem } from '#lib/api/media-roots.js';
import {
	audioFolders,
	better,
	entries,
	episodeLabel,
	filterCounts,
	folderStatus,
	markDuplicates,
	placeNote,
	showGroups,
	toRow
} from './inbox.js';
import { inOrder, tap } from './selection.js';

const ROOT = '/media/tv';
let n = 0;
function item(name: string, over: Partial<InboxItem> = {}): InboxItem {
	return {
		id: `f${++n}`,
		file_path: `${ROOT}/${name}`,
		file_name: name.split('/').pop()!,
		file_size: 1_000_000_000,
		match_status: 'review',
		interpretation: {},
		candidate: null,
		candidate_count: 0,
		available: true,
		...over
	};
}
const sev = {
	provider: 'tmdb',
	provider_id: '95396',
	title: 'Severance',
	year: 2022,
	poster_url: 'sev.jpg',
	confidence: 0.97
};
const ep = (name: string, season: number, e: number[], over: Partial<InboxItem> = {}) =>
	item(name, {
		candidate: sev,
		candidate_count: 1,
		interpretation: { season, episodes: e, raw: { resolution: '1080p' } },
		...over
	});

describe('toRow', () => {
	it.each([
		['unmatched', item('a.mkv', { match_status: 'unmatched' }), 'none', null],
		['still matching', item('b.mkv', { match_status: 'pending' }), 'busy', null],
		[
			'ambiguous',
			item('c.mkv', { match_status: 'ambiguous', candidate: sev, candidate_count: 3 }),
			'check',
			'likely'
		],
		['confident', ep('d.mkv', 2, [1]), 'ready', 'sure'],
		['shaky', ep('e.mkv', 2, [6], { candidate: { ...sev, confidence: 0.6 } }), 'check', 'likely'],
		[
			'placed by hand',
			ep('f.mkv', 2, [7], { interpretation: { season: 2, episodes: [7], placed_by_user: true } }),
			'ready',
			'you'
		]
	])('%s', (_, it_, kind, confidence) => {
		const r = toRow(it_, ROOT);
		expect(r.kind).toBe(kind);
		expect(r.confidence).toBe(confidence);
	});

	it('reads quality, size and folder', () => {
		const r = toRow(ep('Severance S02/e1.mkv', 2, [1]), ROOT);
		expect(r.folder).toBe('Severance S02');
		expect(r.quality).toContain('1080p');
		expect(r.titleKey).toBe('tmdb:95396');
	});
});

describe('duplicates', () => {
	const rows = markDuplicates(
		[
			ep('a.mkv', 2, [4], {
				file_size: 7e9,
				interpretation: { season: 2, episodes: [4], raw: { resolution: '2160p' } }
			}),
			ep('b.mkv', 2, [4]),
			ep('c.mkv', 2, [5])
		].map((i) => toRow(i, ROOT))
	);

	it('marks two files for one episode', () => {
		expect(rows.map((r) => r.kind)).toEqual(['dupe', 'dupe', 'ready']);
	});

	it('folds them into one entry and prefers the bigger picture', () => {
		const e = entries(rows);
		expect(e.map((x) => x.type)).toEqual(['dupe', 'file']);
		const d = e[0];
		if (d.type !== 'dupe') throw new Error('expected dupe');
		expect(better(d.rows).item.file_name).toBe('a.mkv');
	});

	it('counts filters, hiding empty ones', () => {
		expect(filterCounts(rows).map((f) => [f.id, f.count])).toEqual([
			['all', 3],
			['dupe', 2],
			['ready', 1]
		]);
	});
});

describe('showGroups', () => {
	it('puts unplaced folders first, episodes in order', () => {
		const rows = [
			ep('S/e3.mkv', 2, [3]),
			item('DISC_2/t00.mkv', { match_status: 'unmatched' }),
			ep('S/e1.mkv', 2, [1])
		].map((i) => toRow(i, ROOT));
		const g = showGroups(rows);
		expect(g.map((x) => [x.title, x.unplaced])).toEqual([
			['DISC_2', true],
			['Severance', false]
		]);
		expect(g[1].rows.map((r) => r.episodes[0])).toEqual([1, 3]);
		expect(g[1].seasons).toEqual([2]);
		expect(g[1].art).toBe('sev.jpg');
	});
});

describe('labels', () => {
	it.each([
		[[1], 2, 'E1'],
		[[1, 2], 3, 'E1+2'],
		[[], 1, '?'],
		[[3], 0, 'Special 3']
	])('%j in season %i', (e, s, want) => {
		expect(episodeLabel(toRow(ep('x.mkv', s, e), ROOT))).toBe(want);
	});

	it.each([
		[7, 4, 10, 'Episodes 7 to 10', false],
		[9, 4, 10, 'The season has 10 episodes. This runs past the end.', true],
		[3, 1, null, 'Episode 3', false]
	])('placeNote %i+%i of %s', (start, count, len, text, over) => {
		expect(placeNote(start, count, len)).toEqual({ text, over });
	});
});

describe('audioFolders', () => {
	const book = (title: string) => ({
		provider: 'hardcover',
		provider_id: title,
		title,
		authors: ['Terry Pratchett'],
		cover_url: `${title}.jpg`,
		confidence: 0.95
	});
	const rows = [
		item('Pratchett/Mort 02.mp3', { candidate: book('Mort') }),
		item('Pratchett/Mort 10.mp3', { candidate: book('Mort') }),
		item('Pratchett/Mort 01.mp3', { candidate: book('Mort') }),
		item('Pratchett/Small Gods 01.mp3', { candidate: book('Small Gods') }),
		item('New Folder/Track01.mp3', { match_status: 'unmatched' })
	].map((i) => toRow(i, ROOT));

	it('groups by folder, then book, files in natural order', () => {
		const f = audioFolders(rows);
		expect(f.map((x) => x.label)).toEqual(['New Folder', 'Pratchett']);
		const p = f[1];
		expect(p.books.map((b) => b.title)).toEqual(['Mort', 'Small Gods']);
		expect(p.books[0].rows.map((r) => r.item.file_name)).toEqual([
			'Mort 01.mp3',
			'Mort 02.mp3',
			'Mort 10.mp3'
		]);
		expect(p.books[0].authors).toBe('Terry Pratchett');
	});

	it('says what each folder needs', () => {
		const f = audioFolders(rows);
		expect(folderStatus(f[0]).label).toBe("Couldn't tell");
		expect(folderStatus(f[1]).label).toBe('Check the split');
	});
});

describe('selection', () => {
	const order = ['a', 'b', 'c', 'd', 'e'];
	it('toggles one', () => {
		expect(tap([], 'b', order, null, false)).toEqual({ sel: ['b'], anchor: 'b' });
		expect(tap(['b'], 'b', order, 'b', false).sel).toEqual([]);
	});
	it('selects a run from the anchor either way', () => {
		expect(tap(['b'], 'd', order, 'b', true).sel).toEqual(['b', 'c', 'd']);
		expect(tap(['d'], 'b', order, 'd', true).sel.sort()).toEqual(['b', 'c', 'd']);
	});
	it('keeps screen order for numbering', () => {
		expect(inOrder(['d', 'a', 'c'], order)).toEqual(['a', 'c', 'd']);
	});
});
