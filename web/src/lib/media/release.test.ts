import { describe, expect, it } from 'vitest';
import { releaseLine } from './release.js';

const now = new Date(2026, 11, 31, 9);

describe('releaseLine', () => {
	it.each([
		['digital is best', { theatrical: '2026-10-01', digital: '2026-12-31' }, null, 'Digital'],
		['disc without digital', { physical: '2026-11-01' }, null, 'On disc'],
		['showing', { theatrical: '2026-12-12' }, null, 'In cinemas'],
		[
			'showing, with a day for home',
			{ theatrical: '2026-12-12T00:00:00Z', digital: '2027-02-14' },
			null,
			'In cinemas · Digital 14 Feb 2027'
		],
		['long past its run', { theatrical: '2020-01-01' }, null, 'Released'],
		[
			'the first of what is to come',
			{ theatrical: '2027-03-05', digital: '2027-05-01' },
			null,
			'In cinemas 5 Mar 2027'
		],
		['a plain date behind us', null, '2024-05-01', 'Released'],
		['a plain date ahead', undefined, '2027-01-09', 'Out 9 Jan 2027'],
		['nothing known', null, null, null]
	])('%s', (_, dates, released, want) => expect(releaseLine(dates, released, now)).toBe(want));
});
