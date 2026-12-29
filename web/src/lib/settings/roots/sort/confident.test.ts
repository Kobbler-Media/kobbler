import { expect, it } from 'vitest';
import type { IdentifyResult } from '#lib/api/identify.js';
import { confidentResult } from './confident.js';

const r = (title: string, year: number | null) => ({ title, year }) as IdentifyResult;
const FOUND = [r('Scrubs', 2001), r('Scrubs', 2026), r('Scrubs: Interns', 2009)];

it.each([
	['first of the same title', 'scrubs', null, 2001],
	['the year decides', 'Scrubs', 2026, 2026],
	['a year off by one still counts', 'Scrubs', 2002, 2001],
	['a wrong year is no match', 'Scrubs', 1990, undefined],
	['another title is no match', 'Scrub', null, undefined]
])('%s', (_, title, year, want) => {
	expect(confidentResult(FOUND, title, year)?.year).toBe(want);
});
