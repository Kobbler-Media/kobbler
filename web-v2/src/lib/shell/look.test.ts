import { describe, expect, it } from 'vitest';
import { lookCookie } from './look.js';

describe('lookCookie', () => {
	it.each(['v2', 'classic'] as const)('sets %s site-wide for a year', (look) => {
		expect(lookCookie(look)).toBe(`kobbler_ui=${look}; path=/; max-age=31536000; samesite=lax`);
	});
});
