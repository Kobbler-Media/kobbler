import { afterEach, expect, it, vi } from 'vitest';
import type { LivetvSession } from '#lib/api/types.js';

const session = (id: string) =>
	({
		session_id: 's',
		channel_id: id,
		direct_url: `/${id}`,
		playlist_url: null,
		buffer_start_time: '2026-12-24T09:00:00Z'
	}) as unknown as LivetvSession;
const api = vi.hoisted(() => ({
	createLivetvSession: vi.fn(),
	switchLivetvSessionChannel: vi.fn(),
	getLivetvSessionBuffer: vi.fn(async () => ({})),
	destroyLivetvSession: vi.fn(async () => {}),
	detectCapabilities: () => ({}),
	heartbeatLivetvSession: vi.fn(),
	recordLivetvSession: vi.fn(),
	stopLivetvRecording: vi.fn(),
	postLivetvWatchEvent: vi.fn()
}));
vi.mock('#lib/api/index.js', () => api);
vi.mock('#lib/state/events.svelte.js', () => ({ on: vi.fn(), off: vi.fn() }));
vi.mock('./nativeStream.js', () => ({ playNative: () => () => {} }));
const { TunerFeed } = await import('./tunerFeed.svelte.js');

vi.stubGlobal('window', new EventTarget());
let detach = () => {};
afterEach(() => detach());

async function watching(id: string) {
	const video = Object.assign(new EventTarget(), { seekable: { length: 0 }, currentSrc: 'x' });
	const feed = new TunerFeed();
	detach = feed.attach(video as unknown as HTMLVideoElement);
	api.createLivetvSession.mockResolvedValue(session(id));
	await feed.tune(id);
	video.dispatchEvent(new Event('loadeddata'));
	return { feed, video };
}

it('has no picture of the new channel until the tuner has changed and it plays', async () => {
	const { feed, video } = await watching('a');
	expect(feed.picture).toBe(true);
	let answer = (_: LivetvSession) => {};
	api.switchLivetvSessionChannel.mockReturnValue(new Promise((r) => (answer = r)));
	const change = feed.tune('b');
	expect(feed.picture).toBe(false);
	answer(session('b'));
	await change;
	expect(feed.picture).toBe(false);
	video.dispatchEvent(new Event('loadeddata'));
	expect(feed.picture).toBe(true);
});

it('still has the old picture to go back to when the change fails', async () => {
	const { feed } = await watching('a');
	api.switchLivetvSessionChannel.mockRejectedValue(new Error('no'));
	await feed.tune('b');
	expect([feed.picture, feed.error]).toEqual([false, 'no']);
	expect(feed.stay()).toBe('a');
	expect([feed.picture, feed.error]).toEqual([true, null]);
});
