import { describe, expect, it } from 'vitest';
import { factGroups, facts, longDate, type FactLine } from './facts.js';

describe('facts', () => {
	it('leaves out what has no value', () => {
		const link = { text: 'A', href: '/a' };
		expect(
			facts(['Network', 'HBO'], ['Status', undefined], ['Genres', ''], ['By', []], ['With', [link]])
		).toEqual([
			{ label: 'Network', value: 'HBO' },
			{ label: 'With', value: [link] }
		]);
	});
});

describe('factGroups', () => {
	const link = { text: 'Drama', href: '/movies?genre=Drama' };
	it.each([
		['2016 · PG', [{ plain: ['2016 · PG'] }]],
		['', []],
		[undefined, []],
		[['2016', [link], '4K'], [{ plain: ['2016', [link], '4K'] }]],
		[
			['2016', { chip: 'PG' }, { clock: '1h 40m' }, [link], 'HBO'],
			[{ plain: ['2016'] }, { chip: 'PG' }, { clock: '1h 40m' }, { plain: [[link], 'HBO'] }]
		],
		[['2016', { chip: null }, { clock: '' }, 'HBO'], [{ plain: ['2016', 'HBO'] }]],
		[['', [], null, undefined, false], []]
	] as [FactLine | undefined, unknown][])('%j', (line, want) =>
		expect(factGroups(line)).toEqual(want)
	);
});

describe('longDate', () => {
	it.each([
		['2016-03-12', '12 March 2016'],
		['2016-03-12T00:00:00Z', '12 March 2016'],
		[null, null]
	])('%s', (iso, want) => expect(longDate(iso)).toBe(want));
});
