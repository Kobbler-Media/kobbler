import { beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
	getLibraryStats: vi.fn(),
	getRunningJobsCount: vi.fn(async () => ({ count: 0 })),
	getUnreadNotificationCount: vi.fn(async () => 0)
}));
vi.mock('#lib/api/index.js', () => api);
vi.mock('#lib/state/events.svelte.js', () => ({}));
vi.mock('#lib/state/auth.svelte.js', () => ({ auth: { isKids: false } }));

beforeEach(() => vi.resetModules());

it.each([
	['on', async () => ({ kobload_configured: true }), true],
	['off', async () => ({ kobload_configured: false }), false],
	['not to be had, as nobody could say', async () => Promise.reject(new Error('no')), false]
])(
	'nobody knows whether streaming is on until the server has said it is %s',
	async (_, says, on) => {
		api.getLibraryStats.mockImplementation(says);
		const { canStream, streamingKnown } = await import('./streaming.js');
		const { status } = await import('#lib/state/status.svelte.js');
		expect([streamingKnown(), canStream()]).toEqual([false, false]);
		await status.refresh();
		expect([streamingKnown(), canStream()]).toEqual([true, on]);
	}
);
