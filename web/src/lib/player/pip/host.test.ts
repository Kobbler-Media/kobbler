import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePlayRequest, type PlayRequest } from '../request.js';
import type { Showing } from './host.svelte.js';

vi.mock('$app/paths', () => ({
	resolve: (id: string, p: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_m, k: string) => p[k])
}));
const { PlayerHost } = await import('./host.svelte.js');

const showing = (kind: string, id: string, qs = ''): Showing => ({
	key: `${kind}/${id}?${qs}`,
	req: parsePlayRequest(kind, id, new URLSearchParams(qs)) as PlayRequest,
	fresh: qs.includes('from='),
	meta: {} as Showing['meta'],
	Player: {} as Showing['Player'],
	backHref: `/${id}`,
	backLabel: 'Back'
});

let small = false;
const exit = vi.fn(() => void (small = false));
let host: InstanceType<typeof PlayerHost>;
beforeEach(() => {
	small = false;
	exit.mockClear();
	host = new PlayerHost({ active: () => small, exit }, () => ({}) as HTMLVideoElement);
});
/** Plays it, then browses away with the small window open. */
function browse(s: Showing) {
	host.show(s);
	small = true;
	host.left();
	return host.held?.mount;
}

describe('leaving the player', () => {
	it('ends it when there is no small window', () => {
		host.show(showing('movie', 'm1'));
		host.left();
		expect([host.held, host.away]).toEqual([null, false]);
	});

	it('keeps it going in the small window', () => {
		browse(showing('movie', 'm1', 'from=0'));
		expect(host.away).toBe(true);
		expect(host.place).toBe('/play/movie/m1');
	});
});

describe('opening a title while the small window plays', () => {
	it.each([
		['the same title', showing('movie', 'm1'), true],
		['the same title from the start', showing('movie', 'm1', 'from=0'), false],
		['another file of it', showing('movie', 'm1', 'file=f2'), false],
		['another title', showing('movie', 'm2'), false]
	])('%s', (_name, next, joins) => {
		const mount = browse(showing('movie', 'm1', 'from=300'));
		host.show(next);
		expect(host.held?.mount === mount).toBe(joins);
		expect(host.away).toBe(false);
		expect(exit).toHaveBeenCalledOnce();
		expect(host.held?.backHref).toBe(next.backHref);
	});

	it('joins when history hands back the address it was first opened by', () => {
		const opened = showing('movie', 'm1', 'from=0');
		const mount = browse(opened);
		host.show({ ...opened, fresh: false });
		expect(host.held?.mount).toBe(mount);
	});

	it('stays joined when the page loads its data again', () => {
		const mount = browse(showing('movie', 'm1', 'from=300'));
		host.show(showing('movie', 'm1'));
		host.show(showing('movie', 'm1'));
		expect(host.held?.mount).toBe(mount);
	});

	it('knows a Discover title by the library id its first stream gave it', () => {
		host.show(showing('movie', '438631', 'discover=tmdb'));
		host.added('m9');
		small = true;
		host.left();
		expect(host.place).toBe('/play/movie/m9?debrid=1');
		const mount = host.held?.mount;
		host.show(showing('movie', 'm9', 'debrid=1'));
		expect(host.held?.mount).toBe(mount);
		small = true;
		host.left();
		host.show(showing('movie', '438631', 'discover=tmdb'));
		expect(host.held?.mount).toBe(mount);
	});
});

describe('one title after another in the player', () => {
	it('mounts afresh for each, and not for the same one again', () => {
		host.show(showing('episode', 'e1'));
		const first = host.held?.mount;
		host.show(showing('episode', 'e1'));
		expect(host.held?.mount).toBe(first);
		host.show(showing('episode', 'e2'));
		expect(host.held?.mount).not.toBe(first);
	});
});

describe('the next episode while the small window is open', () => {
	it('takes over its picture on another page', () => {
		const mount = browse(showing('episode', 'e1'));
		const video = host.held?.video;
		host.follow(showing('episode', 'e2', 'from=0'));
		expect(host.held?.mount).not.toBe(mount);
		expect(host.held?.video).toBe(video);
		expect([host.away, host.place]).toEqual([true, '/play/episode/e2']);
		expect(exit).not.toHaveBeenCalled();
	});

	it('takes over its picture on the player page', () => {
		host.show(showing('episode', 'e1'));
		const { mount, video } = host.held!;
		small = true;
		host.show(showing('episode', 'e2'));
		expect(host.held?.mount).not.toBe(mount);
		expect(host.held?.video).toBe(video);
		expect(exit).not.toHaveBeenCalled();
	});

	it('is not started once the player is back on its page', () => {
		browse(showing('episode', 'e1'));
		host.show(showing('episode', 'e1'));
		host.follow(showing('episode', 'e2'));
		expect(host.place).toBe('/play/episode/e1');
	});
});

it('gives a title of its own a picture of its own', () => {
	host.show(showing('episode', 'e1'));
	const video = host.held?.video;
	host.show(showing('episode', 'e2'));
	expect(host.held?.video).not.toBe(video);
});

it('ends for good, whatever is showing', () => {
	browse(showing('movie', 'm1'));
	host.end();
	expect([host.held, host.away]).toEqual([null, false]);
	expect(exit).toHaveBeenCalledOnce();
});
