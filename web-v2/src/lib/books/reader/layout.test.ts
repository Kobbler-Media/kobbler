import { describe, expect, it } from 'vitest';
import { isFixedViewport } from './layout.js';

describe('isFixedViewport', () => {
	it.each([
		['width=1424, height=2000', true],
		['width=600;height=914', true],
		['width = 600 , height = 914', true],
		['width=device-width, initial-scale=1', false],
		['width=600', false],
		['', false],
		[null, false]
	])('%s -> %s', (c, out) => expect(isFixedViewport(c)).toBe(out));
});
