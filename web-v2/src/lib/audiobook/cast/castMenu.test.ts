import { describe, expect, it } from 'vitest';
import { analysisOptions } from './castMenu.js';

describe('analysisOptions', () => {
	it.each([
		[
			'offers both reruns, then starting over',
			{ analysing: false, rendering: false },
			['bible', 'chapters', 'fresh']
		],
		['offers only starting over while analysing', { analysing: true, rendering: false }, ['fresh']],
		['offers nothing while rendering', { analysing: false, rendering: true }, []]
	])('%s', (_, state, want) => {
		expect(
			analysisOptions(state).map((o) => o.options.rerun ?? (o.options.fresh ? 'fresh' : ''))
		).toEqual(want);
	});

	it('keeps the destructive option last', () => {
		const all = analysisOptions({ analysing: false, rendering: false });
		expect(all.map((o) => o.danger)).toEqual([false, false, true]);
	});

	it('uses no em dashes in its copy', () => {
		const all = analysisOptions({ analysing: false, rendering: false });
		expect(all.flatMap((o) => [o.label, o.title, o.message]).join(' ')).not.toContain('\u2014');
	});
});
