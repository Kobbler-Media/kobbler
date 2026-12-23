import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StreamResolveStatusResponse } from '#lib/api/stream.js';
import type { PlaybackSessionResponse } from '#lib/api/types.js';
import { cachingNote, waitForCache, type CachingState } from './cacheWait.js';

const caching = {
	session_id: null,
	status: 'caching',
	debrid_provider_id: 'rd',
	torrent_id: 't'
} as const;
const ready: PlaybackSessionResponse = {
	session_id: 's1',
	method: 'direct_play',
	playlist_url: null,
	direct_url: '/d',
	duration_seconds: 60,
	subtitles: [],
	audio_tracks: []
};

afterEach(() => vi.useRealTimers());

function harness(answers: StreamResolveStatusResponse[]) {
	const states: CachingState[] = [];
	const controller = new AbortController();
	const status = vi.fn(
		async () => answers.shift() ?? { status: 'downloading' as const, progress: 0 }
	);
	const resolveReady = vi.fn(async () => ({ ...ready }));
	const done = waitForCache(caching, {
		status,
		resolveReady,
		onProgress: (s) => states.push(s),
		signal: controller.signal,
		provider: 'Real-Debrid'
	});
	return { states, controller, status, resolveReady, done };
}

describe('cachingNote', () => {
	it.each<[number, number, string | undefined, string]>([
		[0, 0, 'Real-Debrid', 'Asking Real-Debrid to fetch it'],
		[
			0,
			20_000,
			'Real-Debrid',
			"Waiting in line on Real-Debrid. It hasn't started downloading yet."
		],
		[0.3, 25_000, 'Real-Debrid', 'Downloading on Real-Debrid'],
		[0, 0, ' ', 'Asking your debrid service to fetch it'],
		[0, 0, 'torrent', 'Asking Transmission to fetch it']
	])('%d at %dms on %s', (progress, elapsed, provider, note) => {
		expect(cachingNote(progress, elapsed, provider)).toBe(note);
	});
});

describe('waitForCache', () => {
	it("shows the server's own words for the wait", async () => {
		vi.useFakeTimers();
		const message = 'Transmission is looking for peers';
		const h = harness([{ status: 'downloading', progress: 0.2, message }, { status: 'ready' }]);
		await vi.advanceTimersByTimeAsync(7_000);
		await h.done;
		expect(h.states).toContainEqual({ progress: 0.2, note: message });
	});

	it('reports progress, then plays the release once the service has it', async () => {
		vi.useFakeTimers();
		const h = harness([{ status: 'downloading', progress: 0.4 }, { status: 'ready' }]);
		await vi.advanceTimersByTimeAsync(6_000);
		await expect(h.done).resolves.toMatchObject({ session_id: 's1' });
		expect(h.states.map((s) => s.progress)).toEqual([0, 0.4, 1]);
	});

	it('fails with the service message when the download errors', async () => {
		vi.useFakeTimers();
		const h = harness([{ status: 'error', message: 'dead torrent' }]);
		const failed = expect(h.done).rejects.toMatchObject({
			reason: 'download_failed',
			message: 'dead torrent'
		});
		await vi.advanceTimersByTimeAsync(3_000);
		await failed;
	});

	it('stops polling when cancelled', async () => {
		vi.useFakeTimers();
		const h = harness([]);
		const cancelled = expect(h.done).rejects.toThrow('Stream cancelled');
		h.controller.abort();
		await cancelled;
		await vi.advanceTimersByTimeAsync(30_000);
		expect(h.status).not.toHaveBeenCalled();
	});
});
