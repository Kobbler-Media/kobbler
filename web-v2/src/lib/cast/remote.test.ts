import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Remote, type Handed } from './remote.svelte.js';

const film: Handed = {
	title: 'Wonka',
	subtitle: null,
	art: null,
	saveAs: { type: 'movie', id: 'm1' },
	live: false,
	film: true,
	playHref: '/play/movie/m1',
	backHref: '/movies/m1',
	duration: 6960,
	segments: [],
	token: 'tok',
	sessionId: 's-cast'
};

let saved: Map<string, string>;
function setup(at: number | null = 905.6) {
	const deps = {
		cast: { end: vi.fn(), lastTime: at },
		save: vi.fn(async () => {}),
		revoke: vi.fn(),
		endSession: vi.fn(async () => {}),
		hrefFor: (id: string) => `/play/episode/${id}`,
		store: {
			getItem: (k: string) => saved.get(k) ?? null,
			setItem: (k: string, v: string) => void saved.set(k, v),
			removeItem: (k: string) => void saved.delete(k)
		}
	};
	return { deps, remote: new Remote(deps) };
}
beforeEach(() => (saved = new Map()));

describe('Remote', () => {
	it('stops without bringing the video back, and saves the place', () => {
		const { deps, remote } = setup();
		const letGo = vi.fn();
		remote.begin(film, letGo);
		remote.stop();
		expect(deps.cast.end).toHaveBeenCalledOnce();
		expect(deps.save).toHaveBeenCalledExactlyOnceWith(film.saveAs, 905);
		expect(deps.revoke).toHaveBeenCalledWith('tok');
		expect(deps.endSession).toHaveBeenCalledWith('s-cast');
		expect(letGo).toHaveBeenCalledOnce();
		expect(remote.now).toBeNull();
	});

	it.each([
		['a film', film, 905.6, '/play/movie/m1?from=905'],
		[
			'a stream, whose address already asks for something',
			{ ...film, playHref: '/play/movie/m1?debrid=1' },
			60,
			'/play/movie/m1?debrid=1&from=60'
		],
		['live TV', { ...film, live: true, playHref: '/play/channel/c1' }, 60, '/play/channel/c1'],
		['one the receiver never started', film, null, '/play/movie/m1']
	])('plays %s here from where it was', (_n, handed, at, href) => {
		const { deps, remote } = setup(at);
		remote.begin(handed, null);
		expect(remote.playHere()).toBe(href);
		expect(deps.cast.end).toHaveBeenCalledOnce();
		expect(remote.now).toBeNull();
	});

	it('saves the place when the device goes away by itself', () => {
		const { deps, remote } = setup();
		remote.begin(film, null);
		remote.lost();
		expect(deps.save).toHaveBeenCalledOnce();
		expect(deps.cast.end).not.toHaveBeenCalled();
	});

	it('saves nothing for a recording', () => {
		const { deps, remote } = setup();
		remote.begin({ ...film, saveAs: null }, null);
		remote.stop();
		expect(deps.save).not.toHaveBeenCalled();
	});

	it('lets go of the title before when another is cast', () => {
		const { deps, remote } = setup();
		const letGo = vi.fn();
		remote.begin(film, letGo);
		remote.begin({ ...film, title: 'Dune', token: 'tok2' }, null);
		expect(letGo).toHaveBeenCalledOnce();
		expect(deps.revoke).toHaveBeenCalledExactlyOnceWith('tok');
		expect(remote.now?.title).toBe('Dune');
	});

	it('follows the receiver to the next episode', () => {
		const { deps, remote } = setup();
		remote.begin({ ...film, saveAs: { type: 'episode', id: 'e1' }, film: false }, null);
		remote.follow({
			episodeId: 'e2',
			title: 'Two',
			seasonIdentifier: '1',
			episodeIdentifier: '2',
			showTitle: 'Cape Fear'
		});
		expect(remote.now).toMatchObject({ title: 'Cape Fear', subtitle: 'S1 E2 · Two' });
		remote.stop();
		expect(deps.save).toHaveBeenCalledWith({ type: 'episode', id: 'e2' }, 905);
	});

	it('is still there after a reload, until casting stops', () => {
		setup().remote.begin(film, null);
		const { remote } = setup();
		expect(remote.restore()).toBe(true);
		expect(remote.now).toEqual(film);
		remote.stop();
		expect(setup().remote.restore()).toBe(false);
	});
});
