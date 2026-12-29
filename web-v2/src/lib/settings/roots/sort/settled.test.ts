import { describe, expect, it } from 'vitest';
import { addedWarning } from './settled.js';

describe('addedWarning', () => {
	it.each([
		['look', 'movie', false, /go back to To sort/, /added again on their own/],
		['look', 'movie', true, /added again on their own/, /episode/],
		['look', 'tv', false, /until they are added to another episode/, /renaming/],
		['ignore', 'movie', false, /no longer renamed/, /To sort until/]
	] as const)('%s in a %s folder, adds on its own: %s', (what, type, autoAdd, has, lacks) => {
		const w = addedWarning(what, 2, type, autoAdd);
		expect(w.message).toMatch(has);
		expect(w.message).not.toMatch(lacks);
		expect(w.message).toMatch(/keep playing/);
	});

	it('counts the files already in the library', () => {
		expect(addedWarning('look', 1, 'tv', false).title).toBe(
			'Look again at 1 file already in the library?'
		);
		expect(addedWarning('ignore', 3, 'tv', false).title).toBe(
			'Ignore 3 files already in the library?'
		);
	});
});
