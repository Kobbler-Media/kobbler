import { describe, expect, it } from 'vitest';
import { forProfile } from './navGate.js';

const items = [
	{ href: '/' },
	{ href: '/sports' },
	{ href: '/livetv' },
	{ href: '/books' }
] as const;

describe('forProfile', () => {
	// The API refuses sports and live TV to kids profiles (crates/db/src/kids.rs), so their nav leaves them out.
	it.each([
		[false, ['/', '/sports', '/livetv', '/books']],
		[true, ['/', '/books']]
	])('kids=%s', (kids, want) => {
		expect(forProfile([...items], kids).map((i) => i.href)).toEqual(want);
	});
});
