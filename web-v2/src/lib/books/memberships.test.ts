import { describe, expect, it } from 'vitest';
import type { Book, SeriesMembership } from '#lib/api/types.js';
import {
	addRow,
	membershipsOf,
	removeRow,
	rowsOf,
	saveMemberships,
	setPrimary,
	type SeriesRow
} from './memberships.js';

const dune: SeriesMembership = {
	series_id: 's1',
	series_name: 'Dune',
	series_index: 1,
	is_primary: true
};
const omni: SeriesMembership = {
	series_id: 's2',
	series_name: 'Omnibus',
	series_index: null,
	is_primary: false
};
const row = (over: Partial<SeriesRow> = {}): SeriesRow => ({
	id: 's1',
	name: 'Dune',
	index: '1',
	primary: true,
	...over
});

describe('membershipsOf', () => {
	it.each([
		['every series', { series_memberships: [dune, omni] }, [dune, omni]],
		[
			'the single series of an older answer',
			{ series_id: 's1', series_name: 'Dune', series_index: 1 },
			[dune]
		],
		['none', { series_id: null, series_name: null, series_memberships: [] }, []]
	])('%s', (_, book, out) => expect(membershipsOf(book as unknown as Book)).toEqual(out));
});

describe('editing rows', () => {
	const two = rowsOf([dune, omni]);
	it('makes the first series the main one when none is', () => {
		expect(rowsOf([omni, { ...dune, is_primary: false }]).map((r) => r.primary)).toEqual([
			true,
			false
		]);
	});
	it('makes the first series added the main one, and later ones not', () => {
		const one = addRow([], { id: 's1', name: 'Dune' });
		expect(addRow(one, { id: null, name: 'New' }).map((r) => r.primary)).toEqual([true, false]);
	});
	it.each([
		['by id', { id: 's2', name: 'Omnibus' }],
		['by name when it is new', { id: null, name: ' dune ' }]
	])('does not add a series twice, %s', (_, s) => expect(addRow(two, s)).toEqual(two));
	it('keeps two different series that share a name', () => {
		expect(addRow(two, { id: 's9', name: 'Dune' })).toHaveLength(3);
	});
	it('hands the main series on when it is removed', () => {
		expect(removeRow(two, 0)).toEqual([row({ id: 's2', name: 'Omnibus', index: '' })]);
	});
	it('has one main series', () => {
		expect(setPrimary(two, 1).map((r) => r.primary)).toEqual([false, true]);
	});
});

describe('saveMemberships', () => {
	function fake() {
		const sent: unknown[] = [];
		return {
			sent,
			createSeries: async ({ name }: { name: string }) => ({ id: `new-${name}` }),
			updateBook: async (_: string, body: { series_memberships: unknown }) => {
				sent.push(body.series_memberships);
			}
		};
	}
	const entry = (series_id: string, series_index: number | null, is_primary: boolean) => ({
		series_id,
		series_index,
		is_primary
	});
	it.each<[string, SeriesMembership[], SeriesRow[], unknown[]]>([
		['nothing changed', [dune], [row()], []],
		['all removed', [dune], [], [[]]],
		['a first series', [], [row({ index: '2.5' })], [[entry('s1', 2.5, true)]]],
		[
			'a new number in a series it was already in',
			[dune],
			[row({ index: '3' })],
			[[entry('s1', 3, true)]]
		],
		[
			'a series that did not exist',
			[],
			[row(), row({ id: null, name: 'X', index: '', primary: false })],
			[[entry('s1', 1, true), entry('new-X', null, false)]]
		]
	])('%s', async (_, before, rows, sent) => {
		const api = fake();
		await saveMemberships('b', before, rows, api);
		expect(api.sent).toEqual(sent);
	});
	it('refuses a number that is not one before writing anything', async () => {
		const api = fake();
		await expect(saveMemberships('b', [dune], [row({ index: 'two' })], api)).rejects.toThrow(
			/Dune/
		);
		expect(api.sent).toEqual([]);
	});
	it('keeps one entry when a new name turns out to be a series already listed', async () => {
		const api = { ...fake(), createSeries: async () => ({ id: 's1' }) };
		await saveMemberships(
			'b',
			[],
			[row({ primary: false }), row({ id: null, primary: true })],
			api
		);
		expect(api.sent).toEqual([[entry('s1', 1, true)]]);
	});
});
