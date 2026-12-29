import { beforeEach, expect, it, vi } from 'vitest';
import { channel, programme } from '../fixtures.js';
import type { IptvFeed as Feed } from './iptvFeed.svelte.js';
import type { LiveGuide } from './liveGuide.svelte.js';
import type { LiveRow } from './liveRows.js';

const api = vi.hoisted(() => ({
	getIptvRecordings: vi.fn(),
	recordFromEpg: vi.fn(),
	stopIptvRecording: vi.fn(async () => ({ status: 'completed' })),
	stopLivetvRecording: vi.fn()
}));
vi.mock('#lib/api/index.js', () => api);
vi.mock('./iptvFeed.svelte.js', () => ({
	IptvFeed: class {
		readonly source = 'iptv';
		id = 'a';
	}
}));
const { IptvFeed } = await import('./iptvFeed.svelte.js');
const { Recorder } = await import('./recorder.svelte.js');

const NOW = Date.parse('2026-12-24T09:42:00Z');
const HOUR = 3_600_000;
const film = programme({ id: 'film', start: NOW - HOUR, end: NOW + HOUR });
const row = (id: string, show: LiveRow['show'] = film) =>
	({ id, key: id, channel: channel({ id, source: 'iptv' }), show, on: true }) as LiveRow;
const saved = (id: string, channel_id: string, status = 'recording') => ({
	id,
	channel_id,
	status,
	start_time: new Date(NOW - HOUR).toISOString(),
	end_time: new Date(NOW + HOUR).toISOString()
});

function setup(show: LiveRow['show'] = film) {
	const guide = { row: (id: string) => row(id, show), refresh: async () => {} };
	const Fake = IptvFeed as unknown as new () => Feed;
	return new Recorder(new Fake(), guide as unknown as LiveGuide, () => NOW);
}

beforeEach(() => {
	vi.clearAllMocks();
	api.getIptvRecordings.mockResolvedValue([]);
});

it('records what an IPTV channel is showing, then stops it and keeps the file', async () => {
	const r = setup();
	api.recordFromEpg.mockResolvedValue(saved('r1', 'a', 'scheduled'));
	await r.toggle();
	expect(api.recordFromEpg).toHaveBeenCalledExactlyOnceWith({ epg_id: 'film' });
	await r.load();
	expect(r.on).toEqual({ id: 'r1', until: NOW + HOUR });
	await r.toggle();
	expect(api.stopIptvRecording).toHaveBeenCalledExactlyOnceWith('r1');
	expect(r.on).toBeNull();
});

it('records nothing in a gap in the guide', async () => {
	await setup(null).toggle();
	expect(api.recordFromEpg).not.toHaveBeenCalled();
});

it('can stop a recording started somewhere else, here or from the list', async () => {
	api.getIptvRecordings.mockResolvedValue([saved('r1', 'a'), saved('r2', 'b')]);
	const r = setup();
	await r.load();
	expect([r.on?.id, r.of(row('b'))?.id, r.of(row('c'))]).toEqual(['r1', 'r2', null]);
	await r.toggleRow(row('b'));
	expect(api.stopIptvRecording).toHaveBeenCalledExactlyOnceWith('r2');
	expect([r.on?.id, r.of(row('b'))]).toEqual(['r1', null]);
});
