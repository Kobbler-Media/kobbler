import { describe, expect, it } from 'vitest';
import { shellLink } from './shellLink.js';

describe('shellLink', () => {
	it.each([
		['/', null],
		['/movies?in=library', null],
		['/?notifications=1', { link: { open: 'notifications' }, rest: '/' }],
		['/?search=dune', { link: { open: 'search', q: 'dune', scope: 'all' }, rest: '/' }],
		['/?search=', { link: { open: 'search', q: '', scope: 'all' }, rest: '/' }],
		[
			'/movies?sort=title&search=dune&in=find',
			{ link: { open: 'search', q: 'dune', scope: 'find' }, rest: '/movies?sort=title' }
		],
		['/?search=dune&in=junk', { link: { open: 'search', q: 'dune', scope: 'all' }, rest: '/' }]
	])('%s', (href, want) => expect(shellLink(new URL(href, 'http://k'))).toEqual(want));
});
