import { describe, expect, it } from 'vitest';
import { parseExtras, toExtrasDraft } from './iptvSettings.js';

describe('toExtrasDraft', () => {
	it.each([
		[
			{ epg_retention_days: 10, recording_path: '/rec' },
			{ days: '10', path: '/rec' }
		],
		[
			{ epg_retention_days: null, recording_path: null },
			{ days: '7', path: '' }
		]
	])('%#', (s, want) => expect(toExtrasDraft(s)).toEqual(want));
});

describe('parseExtras', () => {
	const saved = { days: '7', path: '/rec' };
	it.each([
		['unchanged', saved, { ok: true, patch: {} }],
		['days', { ...saved, days: ' 3 ' }, { ok: true, patch: { epg_retention_days: 3 } }],
		[
			'clearing the folder sends an empty string',
			{ ...saved, path: '  ' },
			{ ok: true, patch: { recording_path: '' } }
		],
		[
			'both',
			{ days: '14', path: '/new' },
			{ ok: true, patch: { epg_retention_days: 14, recording_path: '/new' } }
		],
		[
			'days too high',
			{ ...saved, days: '15' },
			{ ok: false, field: 'days', error: 'Use a whole number of days from 1 to 14.' }
		],
		[
			'days not a number',
			{ ...saved, days: 'x' },
			{ ok: false, field: 'days', error: 'Use a whole number of days from 1 to 14.' }
		]
	])('%s', (_, d, want) => expect(parseExtras(d, saved)).toEqual(want));
});
