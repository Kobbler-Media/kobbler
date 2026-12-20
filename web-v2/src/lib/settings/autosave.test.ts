import { describe, expect, it } from 'vitest';
import { ApiError } from '#lib/api/client.js';
import { planSave, refusedLine } from './autosave.js';
import { CATALOG } from './fields.js';

const field = (key: string) =>
	CATALOG.groups
		.flatMap((g) => g.sections.flatMap((s) => s.fields ?? []))
		.find((f) => f.key === key)!;

describe('planSave', () => {
	it.each([
		['a switch', 'tts_enabled', false, true, { kind: 'save', patch: { tts_enabled: true } }],
		['an untouched value', 'public_url', null, '', { kind: 'none' }],
		['cleared text', 'public_url', 'https://a', ' ', { kind: 'save', patch: { public_url: '' } }],
		[
			'a scaled number',
			'debrid_cache_max_bytes',
			1024 ** 3,
			'2',
			{ kind: 'save', patch: { debrid_cache_max_bytes: 2 * 1024 ** 3 } }
		],
		[
			'a numeric select',
			'livetv_transcode_height',
			720,
			'1080',
			{ kind: 'save', patch: { livetv_transcode_height: 1080 } }
		],
		[
			'a list',
			'iptv_language_filter',
			['en'],
			'en, fr',
			{ kind: 'save', patch: { iptv_language_filter: ['en', 'fr'] } }
		]
	] as const)('%s', (_n, key, raw, draft, want) => {
		expect(planSave(field(key), raw, draft)).toEqual(want);
	});

	it('keeps a number out of range from being sent', () => {
		expect(planSave(field('media_root_scan_interval_seconds'), 1800, '5')).toMatchObject({
			kind: 'invalid'
		});
	});
});

describe('refusedLine', () => {
	it.each([
		[
			new ApiError(400, 'activity_limit must be > 0'),
			'Not saved, so it was put back. Activity items shown must be > 0.'
		],
		[
			new ApiError(500, 'pool timed out'),
			'Not saved, so it was put back. The server could not save it.'
		]
	])('%s', (e, want) => expect(refusedLine(e)).toBe(want));
});
