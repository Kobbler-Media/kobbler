import { describe, expect, it } from 'vitest';
import { containsWords, sameTitle } from './titles.js';

// The same cases as the server's crates/core/src/programme_title.rs.
describe('sameTitle', () => {
	it.each([
		['Law & Order', 'LAW AND ORDER', true],
		['S.W.A.T.', 'SWAT', true],
		["Bob's Burgers", 'BOB’S BURGERS', true],
		['Spider-Man', 'Spiderman', true],
		['NCIS: Los Angeles', 'NCIS LOS ANGELES', true],
		['NCIS', 'NCIS: Sydney', false],
		['', '...', false]
	])('%s / %s', (a, b, want) => expect(sameTitle(a, b)).toBe(want));
});

describe('containsWords', () => {
	it.each([
		['Live MotoGP: Qatar', 'motogp', true],
		['MotoGP™ Highlights', 'motogp', true],
		['New York Knicks vs Utah Jazz', 'Utah Jazz', true],
		['Motogpish', 'motogp', false],
		['Scatter', 'cat', false],
		['Anything', '  ', false]
	])('%s has %s', (title, term, want) => expect(containsWords(title, term)).toBe(want));
});
