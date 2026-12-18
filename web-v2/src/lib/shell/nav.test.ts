import { describe, expect, it } from 'vitest';
import { activeHref, routePath } from './active.js';

const hrefs = ['/', '/movies', '/livetv', '/livetv/iptv', '/livetv/recordings'];

describe('activeHref', () => {
	it.each([
		['/', '/'],
		['/movies', '/movies'],
		['/movies/[id]', '/movies'],
		['/livetv', '/livetv'],
		['/livetv/iptv', '/livetv/iptv'],
		['/livetv/iptv/[id]', '/livetv/iptv'],
		['/moviesx', undefined],
		['/settings', undefined]
	])('%s -> %s', (path, expected) => {
		expect(activeHref(path, hrefs)).toBe(expected);
	});
});

describe('routePath', () => {
	it.each([
		['/(app)/movies/[id]', '/movies/[id]'],
		['/(app)', '/'],
		['/(app)/(manage)/manage/jobs', '/manage/jobs'],
		[null, '/']
	])('%s -> %s', (id, expected) => {
		expect(routePath(id)).toBe(expected);
	});
});
