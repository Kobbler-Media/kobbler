import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Art } from '#lib/home/art.js';
import type { Tile } from '#lib/media/tile.js';
import { PATIENCE_MS, REST_MS, Spotlight } from './spotlight.svelte.js';

const tile = (key: string): Tile => ({ key, href: '/', title: key });

/** A spotlight whose pictures arrive only when the test says so. */
function setup() {
	const pending = new Map<string, (a: Art) => void>();
	const load = vi.fn((t: Tile) => new Promise<Art>((r) => pending.set(t.key, r)));
	const ready = async (key: string) => {
		pending.get(key)!({ img: null, tint: key });
		await vi.advanceTimersByTimeAsync(0);
	};
	return { s: new Spotlight(load), load, ready };
}

describe('Spotlight', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('shows the first text at once and its picture when decoded', async () => {
		const { s, ready } = setup();
		s.show(tile('a'));
		expect(s.tile?.key).toBe('a');
		expect(s.art).toBeNull();
		await ready('a');
		expect(s.art?.tint).toBe('a');
	});

	it('keeps the old text and picture until the next picture is decoded', async () => {
		const { s, ready } = setup();
		s.show(tile('a'));
		await ready('a');
		s.request(tile('b'));
		await vi.advanceTimersByTimeAsync(REST_MS + 50);
		expect([s.tile?.key, s.art?.tint]).toEqual(['a', 'a']);
		await ready('b');
		expect([s.tile?.key, s.art?.tint]).toEqual(['b', 'b']);
	});

	it('loads only the card the pointer rests on', async () => {
		const { s, load } = setup();
		for (const k of ['a', 'b', 'c']) {
			s.request(tile(k));
			await vi.advanceTimersByTimeAsync(REST_MS / 2);
		}
		await vi.advanceTimersByTimeAsync(REST_MS);
		expect(load.mock.calls.map(([t]) => t.key)).toEqual(['c']);
	});

	it('drops a picture that arrives after a newer request', async () => {
		const { s, ready } = setup();
		s.request(tile('a'));
		await vi.advanceTimersByTimeAsync(REST_MS);
		s.request(tile('b'));
		await vi.advanceTimersByTimeAsync(REST_MS);
		await ready('b');
		await ready('a');
		expect([s.tile?.key, s.art?.tint]).toEqual(['b', 'b']);
	});

	it('changes the text without the picture when the picture is slow', async () => {
		const { s, ready } = setup();
		s.request(tile('a'));
		await vi.advanceTimersByTimeAsync(REST_MS + PATIENCE_MS);
		expect([s.tile?.key, s.art]).toEqual(['a', null]);
		await ready('a');
		expect(s.art?.tint).toBe('a');
	});

	it('forgets a picture still loading when cleared', async () => {
		const { s, ready } = setup();
		s.show(tile('a'));
		s.clear();
		await ready('a');
		expect([s.tile, s.art]).toEqual([null, null]);
	});
});
