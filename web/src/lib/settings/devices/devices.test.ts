import { describe, expect, it } from 'vitest';
import type { DeviceActivity, DeviceSummary, UserSummary } from '#lib/api/types.js';
import {
	activityGroups,
	bookCountLabel,
	deviceMeta,
	deviceTitle,
	lastDeliveryLabel,
	lastSyncLabel,
	ownDevices,
	ownerName,
	syncLinkProblem
} from './devices.js';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const users: UserSummary[] = [
	{ id: 'u1', email: 'ann@x', role: 'admin', display_name: 'Ann', is_kids: false },
	{ id: 'u2', email: 'bob@x', role: 'viewer', display_name: null, is_kids: false }
];
const dev = (o: Partial<DeviceSummary> = {}): DeviceSummary => ({
	id: 'd1',
	name: 'Libra',
	user_id: 'u1',
	token: 't',
	sync_url: 'https://k/kobo/t',
	kobo_api_url: null,
	last_sync_at: null,
	device_type: 'kobo',
	auto_sync_new_books: false,
	...o
});

describe('deviceTitle', () => {
	it.each([
		[{ name: 'Libra', device_type: 'kobo' }, 'Libra'],
		[{ name: '  ', device_type: 'kindle' }, 'Unnamed Kindle'],
		[{ name: null, device_type: 'generic' }, 'Unnamed Other e-reader']
	] as const)('%o -> %s', (d, want) => expect(deviceTitle(d)).toBe(want));
});

describe('ownerName', () => {
	it.each([
		['u1', 'Ann'],
		['u2', 'bob@x'],
		['gone', 'Unknown person']
	])('%s -> %s', (id, want) => expect(ownerName(id, users)).toBe(want));
});

describe('lastSyncLabel', () => {
	it.each([
		[dev(), 'Never synced'],
		[dev({ last_sync_at: '2026-12-17T09:00:00Z' }), 'Synced 3h ago'],
		[dev({ device_type: 'kindle', last_sync_at: null }), '']
	])('%#', (d, want) => expect(lastSyncLabel(d, NOW)).toBe(want));
});

describe('lastDeliveryLabel', () => {
	it.each([
		[null, 'Nothing sent yet'],
		[{ last_delivery_at: null }, 'Nothing sent yet'],
		[{ last_delivery_at: '2026-12-17T11:30:00Z' }, 'Last sent 30m ago']
	])('%#', (a, want) => expect(lastDeliveryLabel(a, NOW)).toBe(want));
});

describe('bookCountLabel', () => {
	it.each([
		[null, ''],
		[0, 'No books picked'],
		[1, '1 book picked'],
		[4, '4 books picked']
	])('%s -> %s', (n, want) => expect(bookCountLabel(n)).toBe(want));
});

describe('deviceMeta', () => {
	it.each([
		[dev(), 2, 'Kobo · Ann · Never synced · 2 books picked'],
		[dev({ device_type: 'kindle', user_id: 'u2' }), null, 'Kindle · bob@x']
	])('%#', (d, n, want) => expect(deviceMeta(d, users, n, NOW)).toBe(want));
});

describe('syncLinkProblem', () => {
	it.each([
		['https://k.example/kobo/abc', true, ''],
		['http://10.0.0.2:6767/abc', false, ''],
		['/abc', true, 'Set the sync address under Kobo sync first, then make a new sync link.'],
		['/abc', false, 'This server has no sync address yet. Ask an admin to set one.']
	])('%s, admin %s', (url, admin, want) => expect(syncLinkProblem(url, admin)).toBe(want));
});

describe('activityGroups', () => {
	const book = { id: 'b', title: 'B', cover_url: null };
	const empty: DeviceActivity = {
		last_sync_at: null,
		pending_sync: [],
		recently_read: [],
		recently_synced: [],
		pending_delivery: [],
		recently_delivered: [],
		last_delivery_at: null
	};
	it.each([
		['kobo', null, []],
		['kobo', empty, []],
		[
			'kobo',
			{ ...empty, pending_sync: [book], recently_read: [{ ...book, progress_percent: 40 }] },
			['Waiting to sync', 'Recently read']
		],
		[
			'kindle',
			{ ...empty, pending_sync: [book], recently_delivered: [{ ...book, timestamp: 'x' }] },
			['Recently sent']
		]
	] as const)('%s %#', (type, a, titles) => {
		expect(activityGroups(type, a as DeviceActivity | null).map((g) => g.title)).toEqual(titles);
	});

	it('carries reading progress', () => {
		const g = activityGroups('kobo', {
			...empty,
			recently_read: [{ ...book, progress_percent: 40 }]
		});
		expect(g[0].books[0].progress).toBe(40);
	});
});

describe('ownDevices', () => {
	// An admin's device list holds the whole household; the profile lists only yours.
	it.each([
		[
			'keeps only the signed-in person’s devices',
			[dev({ id: 'a', user_id: 'u1' }), dev({ id: 'b', user_id: 'u2' })],
			'u2',
			['b']
		],
		['is empty before /me has loaded', [dev({ id: 'a' })], undefined, []],
		['is empty with no devices', [], 'u1', []]
	])('%s', (_, list, me, ids) => {
		expect(ownDevices(list, me).map((d) => d.id)).toEqual(ids);
	});
});
