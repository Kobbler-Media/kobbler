import type { VideoChapter } from '#lib/api/types.js';

export interface Section {
	start: number;
	end: number;
	title: string | null;
	left: number;
	width: number;
}

/** The scrubber's segments: one per chapter, or the whole title as one. */
export function sections(chapters: VideoChapter[] | undefined, duration: number): Section[] {
	if (duration <= 0) return [];
	const usable = (chapters ?? [])
		.filter((c) => c.end_seconds > c.start_seconds && c.start_seconds < duration)
		.sort((a, b) => a.start_seconds - b.start_seconds);
	if (usable.length < 2) return [{ start: 0, end: duration, title: null, left: 0, width: 100 }];
	return usable.map((c, i) => {
		const start = i === 0 ? 0 : c.start_seconds;
		const end = i === usable.length - 1 ? duration : Math.min(c.end_seconds, duration);
		return {
			start,
			end,
			title: c.title,
			left: (start / duration) * 100,
			width: ((end - start) / duration) * 100
		};
	});
}

export function sectionAt(list: Section[], t: number): Section | null {
	return list.find((s) => t >= s.start && t < s.end) ?? list.at(-1) ?? null;
}

/** How much of a section [start, end) lies before t, 0 to 100. */
export function fill(s: Section, t: number): number {
	if (t <= s.start) return 0;
	if (t >= s.end) return 100;
	return ((t - s.start) / (s.end - s.start)) * 100;
}

export function formatClock(seconds: number): string {
	const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const ss = String(s % 60).padStart(2, '0');
	return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export function timeAtFraction(fraction: number, duration: number): number {
	return Math.max(0, Math.min(1, fraction)) * Math.max(0, duration);
}

/**
 * Drag state for the scrubber: while dragging it shows the drag, and seeks
 * once on release rather than on every move.
 */
export class Scrub {
	value: number | null = null;
	constructor(private seek: (t: number) => void) {}
	start(t: number) {
		this.value = t;
	}
	move(t: number) {
		if (this.value !== null) this.value = t;
	}
	end() {
		if (this.value === null) return;
		const t = this.value;
		this.value = null;
		this.seek(t);
	}
	cancel() {
		this.value = null;
	}
	shown(position: number): number {
		return this.value ?? position;
	}
}
