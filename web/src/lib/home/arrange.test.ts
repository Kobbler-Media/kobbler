import { describe, expect, it } from 'vitest';
import type { HomeRowSetting } from '#lib/api/discover.js';
import { keepRow, sameRows, toInput } from './arrange.js';

const usual: HomeRowSetting = {
	id: 'trending_tv',
	title: 'Trending TV Shows',
	hidden: true,
	custom: false,
	list: 'trending',
	params: { type: 'tv' }
};
const own: HomeRowSetting = {
	id: 'custom_1',
	title: 'Korean thrillers',
	hidden: false,
	custom: true,
	list: 'popular',
	params: { language: 'ko' }
};

describe('toInput', () => {
	it('says only where a usual row goes, and all of one of your own', () =>
		expect(toInput([usual, own])).toEqual([
			{ id: 'trending_tv', hidden: true },
			{
				id: 'custom_1',
				hidden: false,
				title: 'Korean thrillers',
				list: 'popular',
				params: { language: 'ko' }
			}
		]));
});

describe('keepRow', () => {
	const row = { title: 'Heists', list: 'popular' as const, params: { keywords: '10051' } };
	it('puts a new row first, where it will be seen', () =>
		expect(keepRow([usual, own], row)).toEqual([{ ...row }, ...toInput([usual, own])]));
	it('puts what is in a row of your own in its place', () =>
		expect(keepRow([usual, own], row, 'custom_1')).toEqual([
			{ id: 'trending_tv', hidden: true },
			{ id: 'custom_1', hidden: false, ...row }
		]));
});

it.each([
	['nothing', [usual, own], true],
	['the order', [own, usual], false],
	['a name', [usual, { ...own, title: 'K' }], false],
	['what is hidden', [{ ...usual, hidden: false }, own], false],
	['a row gone', [usual], false]
])('sameRows after changing %s', (_, rows, same) =>
	expect(sameRows([usual, own], rows)).toBe(same)
);
