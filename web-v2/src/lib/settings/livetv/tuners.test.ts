import { describe, expect, it } from 'vitest';
import type { LivetvTuner } from '#lib/api/types.js';
import {
	addErrorText,
	candidateMeta,
	conflictText,
	discoverySummary,
	parseRemoveConflict,
	tunerMeta,
	tunerName
} from './tuners.js';

const now = Date.parse('2026-12-17T12:00:00Z');
const tuner: LivetvTuner = {
	id: 't1',
	device_id: 'ABC123',
	friendly_name: 'HDHomeRun FLEX 4K',
	model_number: 'HDFX-4K',
	firmware_version: '20250101',
	base_url: 'http://10.0.0.5',
	tuner_count: 4,
	last_scan_at: '2026-12-17T10:00:00Z',
	last_guide_sync_at: '2026-12-17T11:00:00Z',
	channel_count: 9,
	enabled_channel_count: 8,
	leases_in_use: 1,
	created_at: '2026-12-01T00:00:00Z',
	updated_at: '2026-12-01T00:00:00Z'
};

describe('tunerName', () => {
	it.each([
		[tuner, 'HDHomeRun FLEX 4K'],
		[{ ...tuner, friendly_name: '' }, 'HDFX-4K'],
		[{ ...tuner, friendly_name: '', model_number: null }, 'HDHomeRun ABC123']
	])('%#', (t, want) => expect(tunerName(t)).toBe(want));
});

describe('tunerMeta', () => {
	it.each([
		[
			'basic',
			tuner,
			false,
			[
				'HDFX-4K',
				'9 channels, 8 shown',
				'Scanned 2 hours ago',
				'Guide synced 1 hour ago',
				'1 of 4 tuners in use'
			]
		],
		[
			'advanced adds address, device and firmware',
			tuner,
			true,
			[
				'HDFX-4K',
				'9 channels, 8 shown',
				'Scanned 2 hours ago',
				'Guide synced 1 hour ago',
				'1 of 4 tuners in use',
				'http://10.0.0.5',
				'Device ABC123',
				'Firmware 20250101'
			]
		],
		[
			'fresh tuner',
			{
				...tuner,
				model_number: 'HDHomeRun FLEX 4K',
				channel_count: 0,
				enabled_channel_count: 0,
				last_scan_at: null,
				last_guide_sync_at: null,
				leases_in_use: 0,
				tuner_count: 1
			},
			false,
			['No channels yet', 'Never scanned', 'Guide never synced', '0 of 1 tuner in use']
		]
	])('%s', (_, t, adv, want) => expect(tunerMeta(t, adv, now)).toEqual(want));
});

describe('discoverySummary', () => {
	const c = (already_added: boolean) => ({
		device_id: 'X',
		local_ip: '10.0.0.9',
		base_url: 'http://10.0.0.9',
		already_added
	});
	it.each([
		[[], 'No tuners answered on this network. Add one by its address instead.'],
		[[c(true)], 'Found 1 tuner, all already added.'],
		[[c(true), c(false)], 'Found 2 tuners, 1 not added yet.']
	])('%#', (found, want) => expect(discoverySummary(found)).toBe(want));

	it('candidateMeta', () => {
		expect(candidateMeta(c(true))).toBe('Already added');
		expect(candidateMeta(c(false))).toBe('10.0.0.9');
		expect(candidateMeta({ ...c(false), local_ip: null })).toBe('http://10.0.0.9');
	});
});

describe('addErrorText', () => {
	const raw =
		'Could not reach tuner: http error: error sending request for url (http://127.0.0.1:9/discover.json)';
	it.each([
		[raw, false, 'No tuner answered at that address. Check it, and that the tuner is switched on.'],
		[raw, true, raw],
		['Invalid URL', false, 'Invalid URL']
	])('%s advanced=%s', (msg, adv, want) => expect(addErrorText(msg, adv)).toBe(want));
});

describe('remove conflict', () => {
	it.each([
		[
			'3 recording(s) on this tuner, 1 still capturing.   Stop them or delete the tuner with ?force=true to remove them too.',
			{ recordings: 3, capturing: 1 }
		],
		[
			'2 recording(s) on this tuner would be deleted along with their files.   Delete the tuner with ?force=true to confirm.',
			{ recordings: 2, capturing: 0 }
		],
		['something else', { recordings: 0, capturing: 0 }]
	])('%s', (msg, want) => expect(parseRemoveConflict(msg)).toEqual(want));

	it.each([
		[
			{ recordings: 1, capturing: 0 },
			'1 recording made on Den would be deleted along with their video files.'
		],
		[
			{ recordings: 3, capturing: 2 },
			'3 recordings made on Den would be deleted along with their video files. 2 of them are recording right now and will stop.'
		],
		[
			{ recordings: 0, capturing: 0 },
			'Recordings made on Den would be deleted along with their video files.'
		]
	])('conflictText %#', (c, want) => expect(conflictText('Den', c)).toBe(want));
});
