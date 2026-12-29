import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceSummary } from '#lib/api/types.js';

const api = {
	devices: [] as Partial<DeviceSummary>[],
	kindle: vi.fn(async () => ({ email: 'a@b' })),
	activity: vi.fn(async () => ({}))
};
vi.mock('#lib/api/kobo.js', () => ({
	getAdminDevices: async () => api.devices,
	getDeviceActivity: api.activity
}));
vi.mock('#lib/api/settings.js', () => ({ listDeviceBooks: async () => [] }));
vi.mock('#lib/api/kindle.js', () => ({ getKindleAccount: api.kindle }));

const { loadDevice } = await import('./load.js');
const { ownDevices } = await import('./devices.js');

describe('loadDevice', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.devices = [
			{ id: 'mine', user_id: 'u1', device_type: 'kobo', name: 'Libra' },
			{ id: 'theirs', user_id: 'u2', device_type: 'kindle', name: null }
		];
	});

	it.each([
		['mine', 'Libra', 0],
		['theirs', 'Unnamed Kindle', 1]
	])('%s, asking for the Amazon account only for a Kindle', async (id, barTitle, asked) => {
		expect(await loadDevice(id)).toMatchObject({ device: { id }, barTitle });
		expect(api.kindle).toHaveBeenCalledTimes(asked);
	});

	it.each(['theirs', 'gone'])(
		'on a profile, %s is not found and nothing more is asked',
		async (id) => {
			await expect(loadDevice(id, (all) => ownDevices(all, 'u1'))).rejects.toMatchObject({
				status: 404
			});
			expect(api.activity).not.toHaveBeenCalled();
		}
	);
});
