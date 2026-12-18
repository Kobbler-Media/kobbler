import { describe, expect, it } from 'vitest';
import { bookTitlePayload, videoTitlePayload } from './newTitle.js';

describe('new title', () => {
	it.each([
		[
			'movie',
			{ title: ' Home video ', year: '2004', description: '', authors: '' },
			{ title: 'Home video', year: 2004, genres: [] }
		],
		[
			'tv',
			{ title: 'Local news', year: '', description: 'Nightly', authors: '' },
			{ title: 'Local news', description: 'Nightly', genres: [] }
		],
		[
			'book',
			{ title: 'Zine', year: '1999-05-02', description: '', authors: 'A. Writer, B. Writer' },
			{
				title: 'Zine',
				pubdate: '1999-05-02',
				authors: [{ name: 'A. Writer' }, { name: 'B. Writer' }]
			}
		],
		['book', { title: 'Untitled', year: '', description: '', authors: '' }, { title: 'Untitled' }]
	] as const)('%s %o', (kind, f, want) => {
		expect(kind === 'book' ? bookTitlePayload(f) : videoTitlePayload(f)).toEqual(want);
	});
	it('needs a title', () => {
		const blank = { title: '  ', year: '', description: '', authors: '' };
		expect(videoTitlePayload(blank)).toBeNull();
		expect(bookTitlePayload(blank)).toBeNull();
	});
});
