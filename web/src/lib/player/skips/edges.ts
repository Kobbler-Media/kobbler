import type { Span } from './draft.js';

const MIN_PART_S = 1;

export type Edge = 'start' | 'end';

export interface View {
	from: number;
	to: number;
}

const tenth = (t: number) => Math.round(t * 10) / 10;

/** The stretch the filmstrip shows for one part: the part and some of what is around it. */
export function viewOf(span: Span, duration: number): View {
	const around = Math.min(150, Math.max(25, (span.end - span.start) * 0.45));
	return {
		from: Math.max(0, span.start - around),
		to: duration > 0 ? Math.min(duration, span.end + around) : span.end + around
	};
}

/** Slides the view so a handle moved by keys or typing never leaves it. */
export function keepInView(view: View, t: number, duration: number): View {
	if (t >= view.from + 2 && t <= view.to - 2) return view;
	const half = (view.to - view.from) / 2;
	const from = Math.max(0, t - half);
	const to = Math.min(duration, t + half);
	return from === view.from && to === view.to ? view : { from, to };
}

/** Where a handle ends up: it stops at the other handle, at the next part of the same kind and at
 *  the ends of the video. */
export function moveEdge(
	span: Span,
	all: Span[],
	edge: Edge,
	to: number,
	duration: number
): number {
	const same = all.filter((o) => o.key !== span.key && o.type === span.type);
	const t = tenth(to);
	if (edge === 'start') {
		const before = same.filter((o) => o.end <= span.start + 0.01).map((o) => o.end);
		return Math.max(0, ...before, Math.min(t, span.end - MIN_PART_S));
	}
	const after = same.filter((o) => o.start >= span.end - 0.01).map((o) => o.start);
	const last = duration > 0 ? [duration] : [];
	return Math.min(...last, ...after, Math.max(t, span.start + MIN_PART_S));
}

/** The part to open the editor on: the one playing, else the nearest. */
export function nearest(spans: Span[], position: number): number | null {
	const far = (s: Span) =>
		position >= s.start && position <= s.end
			? 0
			: Math.min(Math.abs(position - s.start), Math.abs(position - s.end));
	return spans.length ? spans.reduce((a, b) => (far(b) < far(a) ? b : a)).key : null;
}
