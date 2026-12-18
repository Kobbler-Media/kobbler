import { describe, expect, it } from 'vitest';
import { cueLayout } from './cueLayout.js';

const crop = { line: 70, position: 50, size: 90 };

describe('cueLayout', () => {
	it.each([
		['default layout when nothing covers the picture', null, false, false, null],
		['crop alone', crop, false, false, crop],
		['lifted over the controls', null, true, false, { line: 80, position: 50, size: 100 }],
		['a crop already above the controls stays', crop, true, false, crop],
		['left of centre beside the panel', null, false, true, { line: 94, position: 34, size: 60 }],
		['both', null, true, true, { line: 80, position: 34, size: 60 }]
	])('%s', (_l, c, controls, panel, want) => {
		expect(cueLayout(c, controls, panel)).toEqual(want);
	});
});
