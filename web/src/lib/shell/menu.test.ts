import { describe, expect, it } from 'vitest';
import {
	DEFAULT_MENU,
	inMenu,
	offeredIds,
	reorder,
	shownIds,
	turnedOff,
	usualOrder
} from './menu.js';
import { menuNav, phoneTabs, splitTail } from './nav.js';

const menu = (...ids: string[]) =>
	ids.map((id) => ({ id: id.replace('-', ''), hidden: id.startsWith('-') }));
const hrefs = (items: { href: string | null }[]) => items.map((i) => i.href);

describe('menuNav', () => {
	it.each([
		[
			'everything, with IPTV inside Live TV',
			DEFAULT_MENU,
			[
				'/',
				'/discover',
				'/movies',
				'/tv',
				'/books',
				'/audiobooks',
				'/sports',
				'/livetv',
				'/watchlist',
				'/calendar'
			]
		],
		['own order', menu('books', 'watchlist', 'movies'), ['/', '/books', '/watchlist', '/movies']],
		['hidden', menu('-books', 'movies'), ['/', '/movies']],
		['IPTV alone keeps the link', menu('-livetv', 'movies', 'iptv'), ['/', '/movies', '/livetv']],
		['the first of the two places it', menu('iptv', 'tv', 'livetv'), ['/', '/livetv', '/tv']],
		['entries only the app has', menu('offline', 'downloads', 'tv'), ['/', '/tv']],
		['nothing at all', [], ['/']]
	])('%s', (_, m, want) => expect(hrefs(menuNav(m))).toEqual(want));
});

describe('splitTail', () => {
	it.each([
		['set apart at the end', menu('tv', 'watchlist', 'calendar'), ['/watchlist', '/calendar']],
		['one list once they are mixed in', menu('watchlist', 'tv'), []]
	])('%s', (_, m, tail) => expect(hrefs(splitTail(menuNav(m))[1])).toEqual(tail));
});

describe('phoneTabs', () => {
	it.each([
		['Discover', DEFAULT_MENU, '/discover'],
		['live television without Discover', menu('-discover', 'tv', 'livetv'), '/livetv'],
		['IPTV only', menu('iptv', 'tv'), '/livetv'],
		['the first section without either', menu('watchlist', '-tv', 'books', 'movies'), '/books'],
		['no section at all', menu('calendar'), undefined]
	])('%s', (_, m, second) => {
		expect(hrefs(phoneTabs(m, false))).toEqual(
			['/', second, null, '/library', '/more'].filter((h) => h !== undefined)
		);
	});
});

it('a kids profile has neither Discover nor a section', () =>
	expect(hrefs(phoneTabs(menu('discover', 'movies', 'tv'), true))).toEqual([
		'/',
		null,
		'/library',
		'/more'
	]));

describe('pages', () => {
	it.each([
		['/movies/[id]', ['movies'], true],
		['/movies/[id]', ['tv'], false],
		['/authors', ['audiobooks'], true],
		['/authors', ['movies'], false],
		['/discover', ['discover'], true],
		['/discover', ['movies'], false],
		['/discover/[mediaType]/[provider]/[providerId]', [], true],
		['/discover/upcoming', ['books'], false],
		['/discover/new', ['tv'], true],
		['/discover/new', ['books'], false],
		['/discover/popular', ['tv'], true],
		['/discover/popular', ['books'], false],
		['/discover/trending', ['movies'], true],
		['/discover/trending', ['books'], false],
		['/livetv', ['iptv'], true],
		['/livetv/iptv/review', ['livetv'], false],
		['/settings', [], true],
		['/', [], true]
	])('%s with %j on: %s', (path, on, want) => expect(inMenu(path, new Set(on))).toBe(want));

	it.each([
		['/books/[id]', ['movies'], 'Books'],
		['/authors', ['movies'], 'Books and Audiobooks'],
		['/books', ['books'], undefined],
		['/profile', [], undefined],
		['/watchlist', [], undefined]
	])('%s with %j offered is off as %s', (path, on, label) =>
		expect(turnedOff(path, new Set(on))?.label).toBe(label)
	);

	it('hiding a section does not take it off the server', () => {
		const m = menu('-books', 'tv');
		expect([...shownIds(m)]).toEqual(['tv']);
		expect([...offeredIds(m)]).toEqual(['books', 'tv']);
	});
});

it('the usual order is the one the web has always had, whatever the server lists first', () => {
	const m = menu('movies', 'tv', 'sports', 'livetv', 'iptv', 'audiobooks', '-books', 'offline');
	expect(usualOrder(m)).toEqual(
		menu('movies', 'tv', '-books', 'audiobooks', 'sports', 'livetv', 'iptv', 'offline')
	);
});

describe('reorder', () => {
	it('keeps entries it was not given in their places', () => {
		const m = menu('movies', 'offline', '-tv', 'books');
		expect(reorder(m, ['books', 'movies', 'tv'])).toEqual(
			menu('books', 'offline', 'movies', '-tv')
		);
	});
});
