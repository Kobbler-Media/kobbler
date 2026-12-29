import { describe, expect, it, vi } from 'vitest';
import { parsePlayRequest, type PlayRequest } from '../request.js';

vi.mock('$app/paths', () => ({
	resolve: (id: string, p: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_m, k: string) => p[k])
}));
const { placeOf } = await import('./place.js');

const parse = (href: string) => {
	const url = new URL(href, 'http://h');
	const [, , kind, id] = url.pathname.split('/');
	return parsePlayRequest(kind, id, url.searchParams) as PlayRequest;
};

describe('placeOf', () => {
	it.each([
		'/play/movie/m1',
		'/play/movie/m1?file=f2',
		'/play/movie/m1?debrid=1',
		'/play/event/e1?debrid=1',
		'/play/extra/m1?extra=f1&playlist=3',
		'/play/recording/r1?source=iptv',
		'/play/channel/c1?source=iptv&stream=s2&catchup=g7',
		'/play/movie/438631?discover=tmdb',
		'/play/episode/1399?discover=tmdb&season=2&episode=5'
	])('reads back as the same thing: %s', (href) => {
		expect(placeOf(parse(href))).toBe(href);
	});

	it('leaves out where it started, so coming back resumes', () => {
		expect(placeOf(parse('/play/movie/m1?from=0'))).toBe('/play/movie/m1');
	});
});
