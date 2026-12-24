import { describe, expect, it } from 'vitest';
import type { GuideProgramme } from '../guide.js';
import { along, askedFor, liveBar, showsAt } from './liveBar.js';

const T = Date.parse('2026-12-24T09:00:00Z');
const MIN = 60_000;
const show = (title: string, from: number, to: number) =>
	({ id: title, title, start: T + from * MIN, end: T + to * MIN }) as GuideProgramme;
const film = [show('Film', 0, 90), show('News', 90, 120)];
const shorts = [show('A', 0, 7), show('B', 7, 14), show('C', 14, 20), show('Film', 20, 110)];

describe('liveBar', () => {
	it('spans the programme and starts rewinding at tune-in', () => {
		const b = liveBar({
			programmes: film,
			at: T + 40 * MIN,
			now: T + 40 * MIN,
			from: T + 10 * MIN
		});
		expect(b).toEqual({
			start: T,
			end: T + 90 * MIN,
			from: T + 10 * MIN,
			ticks: [],
			listed: true
		});
		expect(along(b, T + 45 * MIN)).toBe(50);
	});

	it('rewinds only to the start of the programme when tuned in before it', () => {
		const at = T + 100 * MIN;
		expect(liveBar({ programmes: film, at, now: at, from: T }).from).toBe(T + 90 * MIN);
	});

	it('shares one bar between short shows, with a tick at each change', () => {
		const at = T + 8 * MIN;
		const b = liveBar({ programmes: shorts, at, now: at, from: T });
		expect([b.start, b.end]).toEqual([T, T + 20 * MIN]);
		expect(b.ticks).toEqual([T + 7 * MIN, T + 14 * MIN]);
	});

	it('follows the playhead back into the programme before', () => {
		const b = liveBar({
			programmes: film,
			at: T + 80 * MIN,
			now: T + 95 * MIN,
			from: T + 60 * MIN
		});
		expect([b.start, b.end, b.from]).toEqual([T, T + 90 * MIN, T + 60 * MIN]);
	});

	it('runs from tune-in to now without listings', () => {
		const now = T + 40 * MIN;
		const b = liveBar({ programmes: [], at: now, now, from: T });
		expect([b.start, b.end, b.listed]).toEqual([T, now, false]);
	});

	it('has some length the moment a channel without listings is tuned', () => {
		const b = liveBar({ programmes: [], at: T, now: T, from: T });
		expect(b.end - b.start).toBe(MIN);
	});

	it('cannot be pressed on a channel that does not rewind', () => {
		const b = liveBar({ programmes: film, at: T + MIN, now: T + MIN, from: null });
		expect(b.from).toBeNull();
		expect(askedFor(b, 0.5, T + MIN)).toBeNull();
	});
});

describe('askedFor', () => {
	const now = T + 60 * MIN;
	const b = liveBar({ programmes: film, at: now, now, from: T + 30 * MIN });
	it.each([
		['before tune-in', 0.1, T + 30 * MIN],
		['inside what was kept', 0.5, T + 45 * MIN],
		['after now', 0.95, now]
	])('%s', (_name, fraction, want) => {
		expect(askedFor(b, fraction, now)).toBe(want);
	});
});

describe('showsAt', () => {
	it('names the show inside a run, and the one after it', () => {
		const { show: on, next } = showsAt(shorts, T + 9 * MIN);
		expect([on?.title, next?.title]).toEqual(['B', 'C']);
	});
	it('has only a next show in a gap', () => {
		const { show: on, next } = showsAt([show('Late', 30, 60)], T);
		expect([on, next?.title]).toEqual([undefined, 'Late']);
	});
});
