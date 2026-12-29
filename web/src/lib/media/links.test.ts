import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		'/v2' + id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { appLink } = await import('./links.js');

describe('appLink', () => {
	it.each([
		['/movies/m1', '/v2/movies/m1'],
		['/tv/s1', '/v2/tv/s1'],
		['/tv/episodes/e1', '/v2/tv/episodes/e1'],
		['/tv/seasons/x1', '/v2/tv/seasons/x1'],
		['/sports/events/e2', '/v2/sports/events/e2'],
		['/sports/l1', '/v2/sports/l1'],
		['/library/books/b1', '/v2/books/b1'],
		['/library/books/b1?t=3', '/v2/books/b1?t=3'],
		['/people/p1', '/v2/people/p1'],
		['/nonsense', '/v2/']
	])('%s -> %s', (input, out) => {
		expect(appLink(input)).toBe(out);
	});
});
