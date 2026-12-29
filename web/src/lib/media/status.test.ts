import { describe, expect, it } from 'vitest';
import { isActivelyWanted, isWanting, statusPill } from './status.js';

describe('statusPill', () => {
	it.each([
		[true, 'wanted', 'In your library'],
		[false, 'wanted', 'Wanted'],
		[false, 'searching', 'Wanted · searching'],
		[false, 'downloading', 'Downloading'],
		[false, 'search_failed', 'Wanted · nothing found yet'],
		[false, 'none', null],
		[false, null, null]
	])('%s %s', (lib, want, label) => {
		expect(statusPill(lib, want)?.label ?? null).toBe(label);
	});
});

describe('isWanting', () => {
	it.each([
		['all', true],
		['new_only', true],
		['fill_gaps', true],
		['none', false],
		['inherit', false],
		[null, false],
		[undefined, false]
	])('%s', (mode, want) => expect(isWanting(mode)).toBe(want));
});

describe('isActivelyWanted', () => {
	it.each([
		['wanted', true],
		['downloading', true],
		['watching', true],
		['ingesting', true],
		['search_failed', true],
		['none', false],
		['pending', false],
		['skipped', false],
		['imported', false],
		[null, false]
	])('%s', (s, out) => expect(isActivelyWanted(s)).toBe(out));
});
