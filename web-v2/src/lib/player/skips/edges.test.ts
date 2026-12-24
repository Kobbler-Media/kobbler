import { describe, expect, it } from 'vitest';
import type { Span } from './draft.js';
import { keepInView, moveEdge, nearest, viewOf } from './edges.js';

const span = (key: number, type: Span['type'], start: number, end: number): Span => ({
	key,
	type,
	start,
	end
});
const ads = [
	span(1, 'ad_break', 100, 200),
	span(2, 'ad_break', 400, 500),
	span(3, 'ad_break', 800, 900)
];
const D = 1000;

describe('moveEdge', () => {
	it.each([
		['moves freely', 'start', 350, 350],
		['keeps to tenths', 'start', 350.26, 350.3],
		['stops a second before the end handle', 'start', 700, 499],
		['stops at the part before', 'start', 50, 200],
		['stops a second after the start handle', 'end', 0, 401],
		['stops at the part after', 'end', 950, 800]
	] as const)('%s', (_n, edge, to, want) => {
		expect(moveEdge(ads[1], ads, edge, to, D)).toBe(want);
	});

	it('stops at both ends of the video', () => {
		expect(moveEdge(ads[0], ads, 'start', -20, D)).toBe(0);
		expect(moveEdge(ads[2], ads, 'end', 1400, D)).toBe(D);
	});

	it('may cross a part of another kind', () => {
		const all = [span(1, 'recap', 0, 60), span(2, 'intro', 60, 120)];
		expect(moveEdge(all[1], all, 'start', 30, D)).toBe(30);
	});
});

describe('viewOf', () => {
	it.each([
		['a short part, with 25 s either side', span(1, 'intro', 100, 130), { from: 75, to: 155 }],
		['a long one, with 45%', span(1, 'intro', 300, 500), { from: 210, to: 590 }],
		['the start of the video', span(1, 'recap', 5, 35), { from: 0, to: 60 }],
		['the end of it', span(1, 'credits', 900, 990), { from: 859.5, to: D }]
	])('%s', (_n, s, want) => expect(viewOf(s, D)).toEqual(want));
});

describe('keepInView', () => {
	const view = { from: 100, to: 200 };
	it('stays put while the handle is inside', () => {
		expect(keepInView(view, 150, D)).toBe(view);
	});
	it('centres on a handle that left', () => {
		expect(keepInView(view, 260, D)).toEqual({ from: 210, to: 310 });
	});
});

it('opens on the part nearest to what is playing', () => {
	expect(nearest(ads, 450)).toBe(2);
	expect(nearest(ads, 760)).toBe(3);
	expect(nearest([], 760)).toBeNull();
});
