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

describe('pages without a link of their own', () => {
	const sidebar = ['/', '/movies', '/books', '/watchlist'];
	const tabs = ['/', '/discover', '/library', '/more'];
	it.each([
		['/shelves/[id]', sidebar, '/books'],
		['/authors', sidebar, '/books'],
		['/discover/[mediaType]/[provider]/[providerId]', sidebar, '/'],
		['/discover/new', sidebar, '/'],
		['/discover/popular', sidebar, '/'],
		['/discover/trending', sidebar, '/'],
		['/discover/trending', [...sidebar, '/discover'], '/discover'],
		['/people/[id]', sidebar, undefined],
		['/shelves', tabs, '/library'],
		['/movies/[id]', tabs, '/library'],
		['/livetv/recordings', tabs, '/library'],
		['/discover/popular', tabs, '/discover'],
		['/watchlist', tabs, '/more'],
		['/manage/sort', tabs, '/more']
	])('%s in %o -> %s', (path, hrefs, want) => expect(activeHref(path, hrefs)).toBe(want));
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
