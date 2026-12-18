import { describe, expect, it } from 'vitest';
import { kepubLine, queuedLine } from './tools.js';

describe('queuedLine', () => {
	it.each([
		[0, 'Nothing needed it.'],
		[1, 'Queued 1 book for chapter detection.'],
		[1200, 'Queued 1,200 books for chapter detection.']
	])('%s', (n, want) => expect(queuedLine(n, 'chapter detection')).toBe(want));
});

describe('kepubLine', () => {
	it.each([
		[0, 'Every synced book already has a KEPUB.'],
		[1, 'Building 1 KEPUB. Those books download again on the Kobo.'],
		[7, 'Building 7 KEPUBs. Those books download again on the Kobo.']
	])('%s', (n, want) => expect(kepubLine(n)).toBe(want));
});
