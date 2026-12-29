import { describe, expect, it } from 'vitest';
import { followsOf } from './follows.js';

const follow = (term: string, match: 'title' | 'contains') => ({
	id: term,
	term,
	match,
	created_at: ''
});
const list = [
	follow('NCIS', 'title'),
	follow('Utah Jazz', 'contains'),
	follow('motogp', 'contains')
];

describe('followsOf', () => {
	it.each([
		['NCIS', ['NCIS']],
		['ncis', ['NCIS']],
		['NCIS: Sydney', []],
		['New York Knicks v Utah Jazz', ['Utah Jazz']],
		['Live MotoGP: Qatar', ['motogp']],
		['Motogpish', []]
	])('%s', (title, want) => {
		expect(followsOf(list, title).map((f) => f.term)).toEqual(want);
	});
});
