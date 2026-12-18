import { describe, expect, it, vi } from 'vitest';
import { canFullscreen, isFullscreen, toggleFullscreen } from './fullscreen.js';

describe('fullscreen (#20)', () => {
	it('uses the standard API on the container', async () => {
		const requestFullscreen = vi.fn(async () => {});
		await toggleFullscreen({}, { requestFullscreen }, {});
		expect(requestFullscreen).toHaveBeenCalled();
	});

	it('falls back to the prefixed container API', async () => {
		const webkitRequestFullscreen = vi.fn();
		await toggleFullscreen({}, { webkitRequestFullscreen }, {});
		expect(webkitRequestFullscreen).toHaveBeenCalled();
	});

	it('iPhone: only the video can go fullscreen, through its native player', async () => {
		const webkitEnterFullscreen = vi.fn();
		await expect(toggleFullscreen({}, {}, { webkitEnterFullscreen })).resolves.toBeUndefined();
		expect(webkitEnterFullscreen).toHaveBeenCalled();
		expect(canFullscreen({}, { webkitEnterFullscreen })).toBe(true);
	});

	it('nothing to call: no throw, and the button can be hidden', async () => {
		await expect(toggleFullscreen({}, {}, {})).resolves.toBeUndefined();
		expect(canFullscreen({}, {})).toBe(false);
	});

	it('exits whichever mode is active', async () => {
		const exitFullscreen = vi.fn(async () => {});
		const el = {} as Element;
		await toggleFullscreen({ fullscreenElement: el, exitFullscreen }, {}, null);
		expect(exitFullscreen).toHaveBeenCalled();
		const webkitExitFullscreen = vi.fn();
		const video = { webkitDisplayingFullscreen: true, webkitExitFullscreen };
		expect(isFullscreen({}, video)).toBe(true);
		await toggleFullscreen({}, {}, video);
		expect(webkitExitFullscreen).toHaveBeenCalled();
	});
});
