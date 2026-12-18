import { describe, expect, it } from 'vitest';
import { crumbs } from './crumbs.js';

describe('crumbs', () => {
	it.each([
		['/', [{ name: '/', path: '/' }]],
		['', [{ name: '/', path: '/' }]],
		[
			'/media/tv',
			[
				{ name: '/', path: '/' },
				{ name: 'media', path: '/media' },
				{ name: 'tv', path: '/media/tv' }
			]
		],
		[
			'/a//b/',
			[
				{ name: '/', path: '/' },
				{ name: 'a', path: '/a' },
				{ name: 'b', path: '/a/b' }
			]
		]
	])('%s', (path, want) => {
		expect(crumbs(path)).toEqual(want);
	});
});
