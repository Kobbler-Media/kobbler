import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CastMessage } from './messages.js';

const sdk = vi.hoisted(() => ({
	sent: [] as string[],
	state: null as ((connected: boolean, device: string | null, resumed: boolean) => void) | null,
	message: null as ((msg: CastMessage) => void) | null
}));

vi.mock('./sender.js', () => ({
	initCastSdk: async () => true,
	isSdkReady: () => true,
	requestSession: async () => true,
	endSession: () => {},
	getDeviceName: () => 'Lounge TV',
	loadMedia: () => {},
	sendMessage: () => {},
	getVolume: () => 0.4,
	setVolume: () => {},
	setPlaying: (on: boolean) => sdk.sent.push(on ? 'play' : 'pause'),
	seekMedia: (t: number) => sdk.sent.push(`seek ${t}`),
	onStateChange: (fn: typeof sdk.state) => (sdk.state = fn),
	onMessage: (fn: typeof sdk.message) => (sdk.message = fn)
}));

const { castState } = await import('./state.svelte.js');

function position(currentTime: number) {
	sdk.message!({
		type: 'POSITION_UPDATE',
		payload: { currentTime, duration: 1800, playing: false }
	});
}

describe('castState: where the receiver got to outlives the session', () => {
	beforeEach(async () => {
		await castState.init('app');
		sdk.state!(true, 'Lounge TV', false);
		castState.load({} as never, 0);
	});

	it.each([
		['the device disappears', () => sdk.state!(false, null, false)],
		['the viewer stops casting', () => castState.end()]
	])('%s', (_, stop) => {
		position(900);
		stop();
		expect(castState.connected).toBe(false);
		expect(castState.media).toBeNull();
		expect(castState.lastTime).toBe(900);
	});

	it('tells whoever else uses the device that a video takes it', () => {
		castState.onVideo = vi.fn();
		castState.load({} as never, 0);
		expect(castState.onVideo).toHaveBeenCalledOnce();
		castState.onVideo = null;
	});

	it('a new cast starts with no position from the last one', () => {
		position(900);
		castState.end();
		castState.load({} as never, 0);
		expect(castState.lastTime).toBeNull();
	});
});

describe('castState: controlling the receiver', () => {
	beforeEach(async () => {
		await castState.init('app');
		sdk.state!(true, 'Lounge TV', false);
		sdk.sent = [];
		position(900);
	});

	it('plays, pauses and seeks inside the title, and shows it at once', () => {
		castState.toggle();
		castState.seek(5000);
		castState.seek(-3);
		expect(sdk.sent).toEqual(['play', 'seek 1800', 'seek 0']);
		expect(castState.media).toMatchObject({ playing: true, currentTime: 0 });
	});

	it('starts from the volume the device has', () => {
		expect(castState.volume).toBe(0.4);
	});

	it('keeps the title when only the position moves', () => {
		sdk.message!({
			type: 'STATUS_RESPONSE',
			payload: {
				currentTime: 1,
				duration: 1800,
				playing: true,
				volume: 1,
				metadata: { title: 'Dune' }
			}
		});
		position(2);
		expect(castState.media?.metadata?.title).toBe('Dune');
	});
});
