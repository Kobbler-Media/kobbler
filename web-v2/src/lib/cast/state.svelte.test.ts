import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CastMessage } from './messages.js';

const sdk = vi.hoisted(() => ({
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
	onStateChange: (fn: typeof sdk.state) => (sdk.state = fn),
	onMessage: (fn: typeof sdk.message) => (sdk.message = fn)
}));

const { castState } = await import('./state.svelte.js');

function position(currentTime: number) {
	sdk.message!({
		type: 'POSITION_UPDATE',
		payload: { currentTime, duration: 1800, paused: false }
	} as unknown as CastMessage);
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

	it('a new cast starts with no position from the last one', () => {
		position(900);
		castState.end();
		castState.load({} as never, 0);
		expect(castState.lastTime).toBeNull();
	});
});
