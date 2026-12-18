import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeepStatus } from '#lib/api/stream.js';
import { Keep } from './keep.svelte.js';

function harness(statuses: KeepStatus[]) {
	const api = {
		keepStream: vi.fn(async () => ({ job_id: 'j1', state: 'queued' as const })),
		getKeepStatus: vi.fn(
			async () => statuses.shift() ?? { state: 'downloading' as const, progress: 0.5 }
		)
	};
	return { api, keep: new Keep(api) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Keep', () => {
	it('follows a keep from queued to saved, showing progress on the way', async () => {
		const { api, keep } = harness([{ state: 'downloading', progress: 0.42 }, { state: 'done' }]);
		await keep.keep('s1');
		expect(api.keepStream).toHaveBeenCalledWith('s1');
		expect(keep.label).toBe('Saving to library');
		await vi.advanceTimersByTimeAsync(2_000);
		expect(keep.label).toBe('Saving to library, 42%');
		await vi.advanceTimersByTimeAsync(2_000);
		expect(keep.phase).toBe('saved');
		expect(keep.label).toBe('Saved to your library');
	});

	it('offers the action again with the reason when the keep fails', async () => {
		const { keep } = harness([{ state: 'failed', error: 'Disk full' }]);
		await keep.keep('s1');
		await vi.advanceTimersByTimeAsync(2_000);
		expect(keep.phase).toBe('idle');
		expect(keep.error).toBe('Disk full');
	});

	it('picks up a keep already under way, and ignores a session never kept', async () => {
		const running = harness([{ state: 'importing', progress: 0.9 }]);
		await running.keep.follow('s1');
		expect(running.keep.phase).toBe('saving');

		const never = harness([]);
		never.api.getKeepStatus.mockRejectedValueOnce(new Error('404'));
		await never.keep.follow('s2');
		expect(never.keep.phase).toBe('idle');
		expect(never.keep.error).toBeNull();
	});

	it('stops polling once disposed', async () => {
		const { api, keep } = harness([]);
		await keep.keep('s1');
		keep.dispose();
		await vi.advanceTimersByTimeAsync(10_000);
		expect(api.getKeepStatus).not.toHaveBeenCalled();
	});
});
