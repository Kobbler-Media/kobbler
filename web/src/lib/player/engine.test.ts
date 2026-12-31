import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.js';
import { OpenRefused, PlayerEngine, openError } from './engine.svelte.js';
import type { SessionStatusResult } from '#lib/api/playback.js';
import { FakeVideo, deps, fakeHlsClass, flush, hlsSession, session } from './testing/fakes.js';

/** What hls.js hands over as networkDetails from its XHR loader. */
const xhrSaying = (reason: string | null) => ({
	getResponseHeader: (name: string) => (name.toLowerCase() === 'x-kobbler-error' ? reason : null)
});

let engines: PlayerEngine[] = [];
function engine(d = deps()) {
	const e = new PlayerEngine(d);
	engines.push(e);
	return e;
}
afterEach(() => {
	engines.forEach((e) => e.dispose());
	engines = [];
	vi.useRealTimers();
});

describe('opening at the resume position (#10)', () => {
	it('direct play seeks the element once metadata is in, since the server cannot start a file mid-way', async () => {
		const video = new FakeVideo();
		const e = engine(deps({ open: async () => session() }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(1300);
		expect(video.src).toBe('/api/v1/admin/playback/sessions/s1/direct');
		expect(video.currentTime).toBe(0);
		video.fire('loadedmetadata');
		expect(video.currentTime).toBe(1300);
		expect(e.position).toBe(1300);
	});

	it('direct play from the start does not seek', async () => {
		const video = new FakeVideo();
		const e = engine();
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(0);
		video.currentTime = 0.4;
		video.fire('loadedmetadata');
		expect(video.currentTime).toBe(0.4);
	});

	it('a transcode the server started at the resume point shows it without seeking again', async () => {
		const { Hls, instances } = fakeHlsClass();
		const seek = vi.fn(deps().seek);
		const video = new FakeVideo();
		const e = engine(deps({ open: async () => hlsSession({ start_time: 1300 }), hls: Hls, seek }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(1300);
		instances[0].emit(Hls.Events.MANIFEST_PARSED);
		await flush();
		expect(seek).not.toHaveBeenCalled();
		expect(e.position).toBe(1300);
	});

	it('a transcode that started at 0 is seeked server-side to the resume point', async () => {
		const { Hls, instances } = fakeHlsClass();
		const seek = vi.fn(deps().seek);
		const video = new FakeVideo();
		const e = engine(deps({ open: async () => hlsSession(), hls: Hls, seek }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(1300);
		instances[0].emit(Hls.Events.MANIFEST_PARSED);
		await flush();
		expect(seek).toHaveBeenCalledWith('s1', 1300);
	});
});

describe('retry after a failed open (#11)', () => {
	it('reruns the open path and clears the error', async () => {
		const open = vi
			.fn()
			.mockRejectedValueOnce(new Error('file not found on disk'))
			.mockResolvedValueOnce(session());
		const video = new FakeVideo();
		const e = engine(deps({ open }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(1300);
		expect(e.phase).toBe('failed');
		expect(e.error).toBe('File not found on disk');
		await e.retry();
		expect(open).toHaveBeenCalledTimes(2);
		expect(e.phase).toBe('ready');
		expect(e.error).toBeNull();
		expect(video.src).toContain('/direct');
		video.fire('loadedmetadata');
		expect(video.currentTime).toBe(1300);
	});
});

describe('recovery', () => {
	it('stops at once when the open path refuses, instead of backing off and asking again', async () => {
		vi.useFakeTimers();
		const open = vi
			.fn()
			.mockResolvedValueOnce(session())
			.mockRejectedValue(new OpenRefused('None of the 3 streams we tried would play.'));
		const e = engine(deps({ open }));
		e.attach(new FakeVideo() as unknown as HTMLVideoElement);
		await e.open(0);
		void e.recover();
		await vi.advanceTimersByTimeAsync(0);
		expect(open).toHaveBeenCalledTimes(2);
		expect(e.error).toBe('None of the 3 streams we tried would play.');
	});
});

describe('recovery keeps the place', () => {
	it('a recovery that gives up still shows, and retries from, where playback was', async () => {
		vi.useFakeTimers();
		const { Hls } = fakeHlsClass();
		const open = vi.fn(async () => hlsSession());
		const status = vi.fn(async (): Promise<SessionStatusResult> => ({ kind: 'unknown' }));
		const video = new FakeVideo();
		const e = engine(deps({ open, hls: Hls, status }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(0);
		video.currentTime = 500;
		video.fire('timeupdate');
		void e.recover();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(e.error).toBe('The server could not be reached.');
		expect(e.position).toBe(500);
		status.mockResolvedValue({ kind: 'missing' });
		const retry = e.retry();
		await vi.advanceTimersByTimeAsync(0);
		await retry;
		expect(open).toHaveBeenLastCalledWith({ start: 500, audio: null });
	});
});

describe('a stream the server declared dead keeps the place', () => {
	it('shows and retries from where it stopped', async () => {
		const { Hls, instances } = fakeHlsClass();
		const open = vi.fn(async () => hlsSession());
		const status = vi.fn(async (): Promise<SessionStatusResult> => ({ kind: 'missing' }));
		const video = new FakeVideo();
		const e = engine(deps({ open, hls: Hls, status }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(0);
		video.currentTime = 500;
		video.fire('timeupdate');
		instances[0].emit(Hls.Events.ERROR, {
			fatal: true,
			type: Hls.ErrorTypes.NETWORK_ERROR,
			details: 'fragLoadError',
			response: { code: 500, text: 'Internal Server Error' },
			networkDetails: xhrSaying('The server stopped converting this video.')
		});
		expect(e.error).toBe('The server stopped converting this video.');
		expect(e.position).toBe(500);
		await e.retry();
		expect(open).toHaveBeenLastCalledWith({ start: 500, audio: null });
	});
});

describe("the server's reason for a failed stream", () => {
	it('falls back to a plain sentence when a 500 carries no reason', async () => {
		const { Hls, instances } = fakeHlsClass();
		const e = engine(deps({ open: async () => hlsSession(), hls: Hls }));
		e.attach(new FakeVideo() as unknown as HTMLVideoElement);
		await e.open(0);
		instances[0].emit(Hls.Events.ERROR, {
			fatal: true,
			type: Hls.ErrorTypes.NETWORK_ERROR,
			details: 'levelLoadError',
			response: { code: 500, text: 'Internal Server Error' },
			networkDetails: xhrSaying(null)
		});
		expect(e.error).toBe('Playback failed on the server.');
	});

	it('names what the server said when recovery runs out', async () => {
		vi.useFakeTimers();
		const { Hls, instances } = fakeHlsClass();
		let opens = 0;
		const open = vi.fn(async () => {
			if (opens++ > 0) throw new ApiError(500, 'session 1234 exploded');
			return hlsSession();
		});
		const status = vi.fn(async (): Promise<SessionStatusResult> => ({ kind: 'missing' }));
		const e = engine(deps({ open, hls: Hls, status }));
		e.attach(new FakeVideo() as unknown as HTMLVideoElement);
		await e.open(0);
		instances[0].emit(Hls.Events.ERROR, {
			fatal: false,
			type: Hls.ErrorTypes.NETWORK_ERROR,
			details: 'fragLoadError',
			response: { code: 503, text: 'Service Unavailable' },
			networkDetails: xhrSaying('The live source disconnected.')
		});
		instances[0].emit(Hls.Events.ERROR, {
			fatal: true,
			type: Hls.ErrorTypes.NETWORK_ERROR,
			details: 'fragParsingError'
		});
		await vi.advanceTimersByTimeAsync(60_000);
		expect(e.error).toBe('The live source disconnected.');
	});
});

describe('recovery that reuses the session', () => {
	it('carries on counting from where it reconnected', async () => {
		vi.useFakeTimers();
		const { Hls, instances } = fakeHlsClass();
		const status = vi.fn(async (): Promise<SessionStatusResult> => ({
			kind: 'status',
			status: { state: 'running' } as never
		}));
		const video = new FakeVideo();
		const e = engine(deps({ open: async () => hlsSession(), hls: Hls, status }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(0);
		video.currentTime = 500;
		video.fire('timeupdate');
		void e.recover();
		await vi.advanceTimersByTimeAsync(0);
		const latest = instances.at(-1)!;
		latest.emit(Hls.Events.FRAG_BUFFERED);
		video.fire('playing');
		video.currentTime = 3;
		video.fire('timeupdate');
		expect(e.position).toBe(503);
	});
});

describe('openError', () => {
	it.each([
		[new ApiError(404, 'no available file for media'), 'There is no playable file for this title.'],
		[
			new ApiError(
				500,
				'Failed to create IPTV session: all sources exhausted for channel 00000000-0000-4000-8000-000000000401'
			),
			'The server could not start playback. Try again in a moment.'
		],
		[new Error('server exploded'), 'Server exploded'],
		['weird', 'Playback could not start.']
	])('%s', (e, want) => {
		expect(openError(e)).toBe(want);
	});
});

describe('errors clear once playback is back (#20)', () => {
	it('a fatal stream error is lifted by the next playing event', async () => {
		const { Hls, instances } = fakeHlsClass();
		const video = new FakeVideo();
		const e = engine(deps({ open: async () => hlsSession(), hls: Hls }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(0);
		instances[0].emit(Hls.Events.ERROR, {
			fatal: true,
			type: Hls.ErrorTypes.OTHER_ERROR,
			details: 'x'
		});
		expect(e.error).not.toBeNull();
		video.fire('playing');
		expect(e.error).toBeNull();
	});
});

describe('seeking (#20)', () => {
	it('holds the target as the position while a server seek is in flight', async () => {
		const { Hls, instances } = fakeHlsClass();
		let release!: () => void;
		const seek = vi.fn(
			(_sid: string, t: number) =>
				new Promise<{
					seek_generation: number;
					from_cache: boolean;
					start_time: number;
					sub_segment_offset: number;
				}>(
					(r) =>
						(release = () =>
							r({
								seek_generation: 3,
								from_cache: false,
								start_time: t - 2,
								sub_segment_offset: 2
							}))
				)
		);
		const video = new FakeVideo();
		const e = engine(deps({ open: async () => hlsSession(), hls: Hls, seek }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(0);
		video.currentTime = 10;
		video.fire('timeupdate');
		const pending = e.seek(600);
		expect(e.position).toBe(600);
		video.currentTime = 11;
		video.fire('timeupdate');
		expect(e.position).toBe(600);
		release();
		await pending;
		const latest = instances.at(-1)!;
		expect(latest.sources.at(-1)).toBe('/api/v1/admin/playback/sessions/s1/master.m3u8?g=3');
		latest.emit(Hls.Events.FRAG_BUFFERED);
		video.currentTime = 2;
		video.fire('timeupdate');
		expect(e.position).toBe(600);
	});

	it('seeks inside the buffer without asking the server', async () => {
		const { Hls } = fakeHlsClass();
		const seek = vi.fn(deps().seek);
		const video = new FakeVideo();
		const e = engine(deps({ open: async () => hlsSession(), hls: Hls, seek }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(0);
		video.ranges = [[0, 120]];
		await e.seek(60);
		expect(seek).not.toHaveBeenCalled();
		expect(video.currentTime).toBe(60);
	});
});

describe('a seek made while the browser waits for a press', () => {
	async function held(open: Parameters<typeof deps>[0]) {
		const video = new FakeVideo();
		video.play = async () => {
			throw new DOMException('press first', 'NotAllowedError');
		};
		const { Hls, instances } = fakeHlsClass();
		const seek = vi.fn(async (_: string, t: number) => ({
			start_time: t,
			seek_generation: 1,
			sub_segment_offset: 0
		}));
		const e = engine(deps({ hls: Hls, seek: seek as never, ...open }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(1300);
		return { e, video, seek, Hls, instances };
	}

	it.each([
		['before', false],
		['after', true]
	])('stays where it was put in a file, %s its length is known', async (_, loaded) => {
		const { e, video } = await held({ open: async () => session() });
		if (loaded) video.fire('loadedmetadata');
		await flush();
		await e.seek(400);
		if (!loaded) video.fire('loadedmetadata');
		expect([e.position, video.currentTime]).toEqual([400, 400]);
	});

	it('stays where it was put in a transcode', async () => {
		const { e, instances, Hls } = await held({
			open: async () => hlsSession({ start_time: 1300 })
		});
		instances[0].emit(Hls.Events.MANIFEST_PARSED);
		await flush();
		expect(e.startHeld).toBe(true);
		await e.seek(400);
		instances.at(-1)!.emit(Hls.Events.FRAG_BUFFERED);
		expect(e.position).toBe(400);
	});
});

describe('opening something else in place', () => {
	it('gives up the old session before asking for the new one, and keeps the place', async () => {
		const calls: string[] = [];
		let n = 0;
		const e = engine(
			deps({
				open: async (o) => {
					calls.push(`open ${o.start}`);
					return hlsSession({ session_id: `s${++n}`, start_time: o.start });
				},
				destroy: async (sid) => void calls.push(`destroy ${sid}`)
			})
		);
		e.attach(new FakeVideo() as unknown as HTMLVideoElement);
		await e.open(0);
		const reopening = e.reopen(700);
		expect(e.position).toBe(700);
		await reopening;
		expect(calls).toEqual(['open 0', 'destroy s1', 'open 700']);
		expect(e.session?.session_id).toBe('s2');
	});

	it('knows where it is to start while it is still opening', async () => {
		const e = engine(deps({ open: () => new Promise(() => {}) }));
		e.attach(new FakeVideo() as unknown as HTMLVideoElement);
		void e.open(1200);
		await flush();
		expect(e.position).toBe(1200);
	});

	it('plays the last one asked for, however late an earlier answer is', async () => {
		const answers: ((s: ReturnType<typeof hlsSession>) => void)[] = [];
		const destroy = vi.fn(async () => {});
		const e = engine(deps({ open: () => new Promise((r) => answers.push(r)), destroy }));
		e.attach(new FakeVideo() as unknown as HTMLVideoElement);
		void e.open(0);
		await flush();
		void e.reopen(0);
		await flush();
		answers[1](hlsSession({ session_id: 'late' }));
		await flush();
		answers[0](hlsSession({ session_id: 'early' }));
		await flush();
		expect(e.session?.session_id).toBe('late');
		expect(destroy).toHaveBeenCalledExactlyOnceWith('early');
	});
});

describe('timers (#19)', () => {
	it('dispose stops the heartbeat', async () => {
		vi.useFakeTimers();
		const heartbeat = vi.fn(async () => true);
		const video = new FakeVideo();
		const e = new PlayerEngine(deps({ heartbeat }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(0);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(heartbeat).toHaveBeenCalledTimes(1);
		e.dispose();
		await vi.advanceTimersByTimeAsync(600_000);
		expect(heartbeat).toHaveBeenCalledTimes(1);
	});

	it('close destroys the session once', async () => {
		const destroy = vi.fn(async () => {});
		const video = new FakeVideo();
		const e = engine(deps({ destroy }));
		e.attach(video as unknown as HTMLVideoElement);
		await e.open(0);
		await e.close();
		await e.close();
		e.dispose();
		expect(destroy).toHaveBeenCalledTimes(1);
	});
});
