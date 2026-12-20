import { beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getIptvEpgGrid: vi.fn(), recordFromEpg: vi.fn() }));
vi.mock('#lib/api/iptv.js', () => api);
const { recordIptvNow } = await import('./iptvRecord.js');

const now = Date.parse('2026-12-20T20:30:00Z');
const show = (id: string, from: string, to: string) => ({
	id,
	channel_id: 'c1',
	title: id,
	start_time: `2026-12-20T${from}:00Z`,
	stop_time: `2026-12-20T${to}:00Z`
});
const grid = (programs: unknown[]) => ({
	grid: [{ channel: { id: 'c1', name: 'One' }, programs }]
});

beforeEach(() => vi.clearAllMocks());

it('records the programme on now', async () => {
	api.getIptvEpgGrid.mockResolvedValue(
		grid([show('news', '19:00', '20:00'), show('film', '20:00', '22:00')])
	);
	expect((await recordIptvNow('c1', now))?.title).toBe('film');
	expect(api.recordFromEpg).toHaveBeenCalledWith({ epg_id: 'film' });
});

it.each([
	['a gap in the guide', grid([show('news', '19:00', '20:00')])],
	['no guide', { grid: [] }]
])('records nothing with %s', async (_, g) => {
	api.getIptvEpgGrid.mockResolvedValue(g);
	expect(await recordIptvNow('c1', now)).toBeNull();
	expect(api.recordFromEpg).not.toHaveBeenCalled();
});
