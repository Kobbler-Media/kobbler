import { describe, expect, it } from 'vitest';
import { bundleTitle, itemsOf, tidy } from './bundle.js';
import { programme } from './fixtures.js';

const MIN = 60_000;
const T = Date.parse('2026-12-24T07:00:00Z');
const at = (id: string, from: number, to: number) =>
	programme({ id, title: id, start: T + from * MIN, end: T + to * MIN });
const shape = (list: ReturnType<typeof itemsOf>) =>
	list.map((i) => [i.shows.map((s) => s.id).join(''), (i.start - T) / MIN, (i.end - T) / MIN]);

describe('tidy', () => {
	it.each([
		[
			'ends an entry where the next begins',
			[at('a', 0, 35), at('b', 30, 60)],
			[
				['a', 0, 30],
				['b', 30, 60]
			]
		],
		[
			'keeps gaps',
			[at('a', 0, 20), at('b', 40, 60)],
			[
				['a', 0, 20],
				['b', 40, 60]
			]
		],
		[
			'drops entries with no length',
			[at('a', 0, 0), at('b', 0, 30), at('c', 40, 35)],
			[['b', 0, 30]]
		],
		[
			'keeps one of two entries with the same start and title',
			[at('a', 0, 30), { ...at('a', 0, 30), id: 'z' }],
			[['a', 0, 30]]
		],
		[
			'prefers the finer listing when two start together',
			[at('a', 0, 120), at('b', 0, 30), at('c', 30, 120)],
			[
				['b', 0, 30],
				['c', 30, 120]
			]
		]
	] as const)('%s', (_, input, want) => {
		expect(shape(tidy([...input]).map((i) => ({ ...i })))).toEqual(want);
	});
});

describe('itemsOf', () => {
	it.each([
		[
			'joins a run of short shows',
			[at('a', 0, 5), at('b', 5, 15), at('c', 15, 30)],
			[['abc', 0, 30]]
		],
		[
			'leaves a short show alone between long ones',
			[at('a', 0, 30), at('b', 30, 35), at('c', 35, 90)],
			[
				['a', 0, 30],
				['b', 30, 35],
				['c', 35, 90]
			]
		],
		[
			'counts fifteen minutes as short and sixteen as not',
			[at('a', 0, 15), at('b', 15, 30), at('c', 30, 46)],
			[
				['ab', 0, 30],
				['c', 30, 46]
			]
		],
		[
			'breaks a run at a gap',
			[at('a', 0, 10), at('b', 20, 30), at('c', 30, 40)],
			[
				['a', 0, 10],
				['bc', 20, 40]
			]
		],
		[
			'joins one-minute shows',
			Array.from({ length: 5 }, (_, i) => at(String(i), i, i + 1)),
			[['01234', 0, 5]]
		]
	] as const)('%s', (_, input, want) => {
		expect(shape(itemsOf([...input]))).toEqual(want);
	});

	it('starts a new card rather than pass an hour', () => {
		const run = Array.from({ length: 10 }, (_, i) => at(String(i), i * 14, i * 14 + 14));
		const items = itemsOf(run);
		expect(items.map((i) => i.shows.length)).toEqual([4, 4, 2]);
		for (const i of items) expect(i.end - i.start).toBeLessThanOrEqual(60 * MIN);
	});

	it('gives the same items back for the same list', () => {
		const list = [at('a', 0, 5), at('b', 5, 10)];
		expect(itemsOf(list)).toBe(itemsOf(list));
	});
});

describe('bundleTitle', () => {
	it.each([
		[['Bluey'], 'Bluey'],
		[['Bluey', 'Bluey'], 'Bluey'],
		[['Bluey', 'Peppa Pig'], 'Bluey and Peppa Pig'],
		[['Bluey', 'Peppa Pig', 'Bluey', 'Maisy', 'Pingu'], 'Bluey, Peppa Pig and 2 more']
	])('%j', (titles, want) => {
		expect(bundleTitle(titles.map((title) => programme({ title })))).toBe(want);
	});
});
