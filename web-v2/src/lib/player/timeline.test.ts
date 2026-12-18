import { describe, expect, it, vi } from 'vitest';
import { Scrub, fill, formatClock, sectionAt, sections } from './timeline.js';

const ch = (index: number, start: number, end: number, title: string) => ({
	index,
	start_seconds: start,
	end_seconds: end,
	title
});

describe('sections', () => {
	it('one section without chapters', () => {
		expect(sections([], 600)).toEqual([{ start: 0, end: 600, title: null, left: 0, width: 100 }]);
	});

	it('splits by chapter and stretches the ends to the title', () => {
		const s = sections(
			[ch(1, 60, 90, 'Intro'), ch(0, 2, 60, 'Cold open'), ch(2, 90, 590, 'Rest')],
			600
		);
		expect(s.map((x) => [x.start, x.end, x.title])).toEqual([
			[0, 60, 'Cold open'],
			[60, 90, 'Intro'],
			[90, 600, 'Rest']
		]);
		expect(s[1].left).toBe(10);
		expect(s[1].width).toBe(5);
		expect(sectionAt(s, 75)?.title).toBe('Intro');
	});

	it.each([
		[0, 0],
		[30, 50],
		[60, 100]
	])('fill at %s is %s%%', (t, want) => {
		expect(fill({ start: 0, end: 60, title: null, left: 0, width: 10 }, t)).toBe(want);
	});
});

describe('formatClock', () => {
	it.each([
		[0, '0:00'],
		[65, '1:05'],
		[3725, '1:02:05'],
		[NaN, '0:00']
	])('%s', (s, want) => {
		expect(formatClock(s)).toBe(want);
	});
});

describe('Scrub (#20)', () => {
	it('shows the drag and seeks once on release', () => {
		const seek = vi.fn();
		const s = new Scrub(seek);
		expect(s.shown(10)).toBe(10);
		s.start(100);
		s.move(200);
		s.move(300);
		expect(s.shown(11)).toBe(300);
		expect(seek).not.toHaveBeenCalled();
		s.end();
		expect(seek).toHaveBeenCalledExactlyOnceWith(300);
		expect(s.shown(12)).toBe(12);
	});

	it('cancel drops the drag without seeking', () => {
		const seek = vi.fn();
		const s = new Scrub(seek);
		s.start(100);
		s.cancel();
		s.end();
		expect(seek).not.toHaveBeenCalled();
	});
});
