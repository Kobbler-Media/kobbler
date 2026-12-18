import { describe, expect, it, vi } from 'vitest';
import type { PlaybackSubtitleTrack } from '#lib/api/types.js';
import { SubtitleRenderer, type SubtitleDeps } from './subtitles.js';
import { FakeVideo } from './testing/fakes.js';

class Cue {
	constructor(
		public startTime: number,
		public endTime: number,
		public text: string
	) {}
}

const vtt = (text: string) =>
	`WEBVTT\n\n00:00:10.000 --> 00:00:12.000\n${text}\n\n00:01:00.000 --> 00:01:02.000\n${text} two\n`;

function track(id: string, format: PlaybackSubtitleTrack['format'] = 'vtt'): PlaybackSubtitleTrack {
	return {
		track_id: id,
		stream_index: 3,
		codec: format === 'ass' ? 'ass' : 'subrip',
		language: 'eng',
		language_name: 'English',
		title: null,
		url: `/subs/${id}.${format}`,
		format,
		is_default: false,
		is_forced: false,
		is_hearing_impaired: false,
		requires_transcode: false
	};
}

function deferred<T>() {
	let resolve!: (v: T) => void;
	const promise = new Promise<T>((r) => (resolve = r));
	return { promise, resolve };
}

function setup(fetchText: SubtitleDeps['fetchText'] = async (url) => vtt(url)) {
	const video = new FakeVideo();
	const ass = { destroy: vi.fn(), timeOffset: 0 };
	const createAss = vi.fn(async () => ass);
	const r = new SubtitleRenderer({
		video: video as unknown as HTMLVideoElement,
		fetchText,
		createAss,
		Cue: Cue as unknown as SubtitleDeps['Cue']
	});
	const textTrack = () => video.textTracks[0];
	return { video, r, ass, createAss, textTrack };
}

describe('subtitles (#12)', () => {
	it('shows a VTT track', async () => {
		const { r, textTrack } = setup();
		await r.select(track('a'));
		expect(textTrack().mode).toBe('showing');
		expect(textTrack().cues.map((c) => [c.startTime, c.text])).toEqual([
			[10, '/subs/a.vtt'],
			[60, '/subs/a.vtt two']
		]);
	});

	it('Off really hides the VTT track', async () => {
		const { r, textTrack } = setup();
		await r.select(track('a'));
		await r.select(null);
		expect(textTrack().mode).toBe('disabled');
		expect(textTrack().cues).toEqual([]);
	});

	it('a slow fetch does not overwrite a newer choice', async () => {
		const slow = deferred<string>();
		const { r, textTrack } = setup(async (url) => (url.includes('/a.') ? slow.promise : vtt(url)));
		const first = r.select(track('a'));
		await r.select(track('b'));
		slow.resolve(vtt('late'));
		await first;
		expect(textTrack().cues[0].text).toBe('/subs/b.vtt');
	});

	it('a slow fetch does not bring subtitles back after Off', async () => {
		const slow = deferred<string>();
		const { r, video } = setup(async () => slow.promise);
		const first = r.select(track('a'));
		await r.select(null);
		slow.resolve(vtt('late'));
		await first;
		expect(video.textTracks.every((t) => t.mode === 'disabled' && t.cues.length === 0)).toBe(true);
	});

	it('renders ASS through jassub and tears it down on Off', async () => {
		const { r, ass, createAss, video } = setup();
		await r.select(track('s', 'ass'));
		expect(createAss).toHaveBeenCalledWith('/subs/s.ass', 0);
		expect(video.textTracks.every((t) => t.mode === 'disabled')).toBe(true);
		await r.select(null);
		expect(ass.destroy).toHaveBeenCalled();
	});

	it('an ASS renderer that resolves after a newer choice is destroyed, not shown', async () => {
		const { r, ass, createAss } = setup();
		const pending = deferred<typeof ass>();
		createAss.mockImplementationOnce(() => pending.promise);
		const first = r.select(track('s', 'ass'));
		await r.select(track('b'));
		pending.resolve(ass);
		await first;
		expect(ass.destroy).toHaveBeenCalled();
	});

	it('burned-in subtitles render nothing on the client', async () => {
		const { r, video, createAss } = setup();
		await r.select(track('x', 'burn_in'));
		expect(video.textTracks.every((t) => t.mode === 'disabled')).toBe(true);
		expect(createAss).not.toHaveBeenCalled();
	});

	it('shifts cues by the stream offset and the viewer delay', async () => {
		const { r, textTrack, ass } = setup();
		await r.select(track('a'));
		r.setStreamOffset(5);
		expect(textTrack().cues[0].startTime).toBe(5);
		r.setDelay(0.5);
		expect(textTrack().cues[0].startTime).toBe(5.5);
		await r.select(track('s', 'ass'));
		expect(ass.timeOffset).toBe(4.5);
	});
});
