import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StreamPrewarmParams } from '#lib/api/stream.js';
import { createPrewarm } from './prewarm.js';

const params = (media_id: string): StreamPrewarmParams => ({ media_type: 'episode', media_id });
const option = { release_title: 'R', debrid_provider_id: 'rd', release_key: 'h', files: [] };
const session = {
	session_id: 's1',
	method: 'direct_play',
	playlist_url: null,
	direct_url: '/d',
	duration_seconds: 1,
	subtitles: [],
	audio_tracks: []
};

function harness() {
	const deps = {
		streamPrewarm: vi.fn(async () => ({
			state: 'ready' as const,
			prewarm_id: 'p1',
			option: option as never
		})),
		claimStreamPrewarm: vi.fn(async () => session as never),
		touchStreamPrewarm: vi.fn(async () => {}),
		releaseStreamPrewarm: vi.fn(async () => {})
	};
	return { deps, warm: createPrewarm(deps, () => true) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createPrewarm', () => {
	it('hands the warmed session to a claim for the same title', async () => {
		const { deps, warm } = harness();
		warm.start(params('e2'), 0);
		await vi.advanceTimersByTimeAsync(0);
		await expect(warm.claim(params('e2'))).resolves.toMatchObject({
			session: { session_id: 's1' }
		});
		expect(deps.claimStreamPrewarm).toHaveBeenCalledWith('p1');
		expect(deps.releaseStreamPrewarm).not.toHaveBeenCalled();
	});

	it('lets go of a warm for another title instead of claiming it', async () => {
		const { deps, warm } = harness();
		warm.start(params('e2'), 0);
		await vi.advanceTimersByTimeAsync(0);
		await expect(warm.claim(params('e3'))).resolves.toBeNull();
		expect(deps.releaseStreamPrewarm).toHaveBeenCalledWith('p1', false);
	});

	it('claims nothing when nothing was warmed', async () => {
		const { deps, warm } = harness();
		await expect(warm.claim(params('e2'))).resolves.toBeNull();
		expect(deps.releaseStreamPrewarm).not.toHaveBeenCalled();
	});

	it('keeps a lingering warm for the next player, and lets it go if nobody comes', async () => {
		const { deps, warm } = harness();
		warm.start(params('e2'), 0);
		await vi.advanceTimersByTimeAsync(0);
		warm.linger(10_000);
		await vi.advanceTimersByTimeAsync(5_000);
		await expect(warm.claim(params('e2'))).resolves.not.toBeNull();

		warm.start(params('e3'), 0);
		await vi.advanceTimersByTimeAsync(0);
		warm.linger(10_000);
		await vi.advanceTimersByTimeAsync(10_000);
		expect(deps.releaseStreamPrewarm).toHaveBeenCalledWith('p1', false);
	});

	it('keeps the warm alive while it waits', async () => {
		const { deps, warm } = harness();
		warm.start(params('e2'), 0);
		await vi.advanceTimersByTimeAsync(180_000);
		expect(deps.touchStreamPrewarm).toHaveBeenCalledTimes(2);
	});
});
