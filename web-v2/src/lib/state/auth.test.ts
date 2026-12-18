import { beforeEach, describe, expect, it, vi } from 'vitest';
import { classifyMe } from './session.js';

describe('classifyMe', () => {
	it.each([
		[200, 'authed'],
		[401, 'anon'],
		[403, 'anon'],
		[500, 'unreachable'],
		[502, 'unreachable'],
		[503, 'unreachable'],
		[504, 'unreachable']
	] as const)('status %i -> %s', (status, expected) => {
		expect(classifyMe(status)).toBe(expected);
	});

	it('network failure -> unreachable', () => {
		expect(classifyMe(null)).toBe('unreachable');
	});
});
