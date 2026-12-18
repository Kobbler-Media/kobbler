import { describe, expect, it } from 'vitest';
import { clashCount, reorgLine, reorgSummary } from './reorganize.js';

describe('reorgSummary', () => {
	it('reads a dry run result and makes paths relative', () => {
		const s = reorgSummary(
			{
				renamed: 1,
				renamed_unconfirmed: 1,
				already_correct: 4,
				errors: 0,
				truncated: true,
				changes: [
					{ from: '/m/a.mkv', to: '/m/A (2010)/A (2010).mkv' },
					{ from: '/m/b.mkv', to: '/m/B/B.mkv', unconfirmed: true },
					{ from: 1 }
				]
			},
			'/m'
		);
		expect(s).toEqual({
			renamed: 1,
			unconfirmed: 1,
			alreadyRight: 4,
			errors: 0,
			truncated: true,
			moves: [
				{ from: 'a.mkv', to: 'A (2010)/A (2010).mkv', unconfirmed: false, clash: false },
				{ from: 'b.mkv', to: 'B/B.mkv', unconfirmed: true, clash: false }
			]
		});
	});
	it('copes with no result', () => expect(reorgSummary(null, '/m').moves).toEqual([]));
});

describe('reorgLine', () => {
	const base = {
		renamed: 0,
		unconfirmed: 0,
		alreadyRight: 0,
		errors: 0,
		moves: [],
		truncated: false
	};
	it.each([
		[base, true, 'Every file already matches the naming template.'],
		[{ ...base, renamed: 2, alreadyRight: 3 }, true, '2 files would move (3 already in place).'],
		[{ ...base, renamed: 1 }, false, 'Moved 1 file.'],
		[
			{ ...base, renamed: 1, unconfirmed: 1, errors: 2 },
			false,
			'Moved 2 files (1 not yet confirmed, 2 could not be moved).'
		]
	])('%o', (s, preview, want) => expect(reorgLine(s, preview)).toBe(want));
});

describe('clashCount', () => {
	it('flags files that would land on the same name', () => {
		const s = reorgSummary(
			{
				changes: [
					{ from: '/m/a', to: '/m/X/X.mkv' },
					{ from: '/m/b', to: '/m/Y.mkv' },
					{ from: '/m/c', to: '/m/X/X.mkv' }
				]
			},
			'/m'
		);
		expect(s.moves.map((m) => m.clash)).toEqual([true, false, true]);
		expect(clashCount(s)).toBe(2);
	});
});
