import { describe, expect, it, vi } from 'vitest';
import { playNative } from './nativeStream.js';

function fakeVideo() {
	const el = new EventTarget() as EventTarget & { src: string; play: () => Promise<void> };
	el.src = '';
	el.play = vi.fn(() => Promise.resolve());
	return el as unknown as HTMLVideoElement;
}

describe('playNative', () => {
	it('reports a stream the browser cannot load', () => {
		const el = fakeVideo();
		const onFatal = vi.fn();
		playNative(el, 'http://x/live.m3u8', onFatal);
		el.dispatchEvent(new Event('error'));
		expect(onFatal).toHaveBeenCalledWith(
			'The channel stopped sending a picture. Try again, or pick another channel.'
		);
	});

	it('ignores errors once another stream has replaced it', () => {
		const el = fakeVideo();
		const onFatal = vi.fn();
		const stop = playNative(el, 'http://x/a', onFatal);
		stop();
		playNative(el, 'http://x/b', vi.fn());
		el.dispatchEvent(new Event('error'));
		expect(onFatal).not.toHaveBeenCalled();
	});
});
