import type { SkipSegment, SkipSegmentEdit } from '#lib/api/types.js';
import { SEGMENT_LABELS } from '../segments.js';
import { formatClock } from '../timeline.js';

export type SkipType = SkipSegment['segment_type'];

export interface Span {
	key: number;
	type: SkipType;
	start: number;
	end: number;
	/** A Live TV ad break's own id; file segments have none. */
	id?: string;
}

let nextKey = 1;

export function toSpans(
	segments: (SkipSegment & { id?: string })[],
	types: readonly SkipType[]
): Span[] {
	return segments
		.filter((s) => types.includes(s.segment_type))
		.sort((a, b) => a.start_seconds - b.start_seconds)
		.map((s) => ({
			key: nextKey++,
			type: s.segment_type,
			start: s.start_seconds,
			end: s.end_seconds,
			id: s.id
		}));
}

const DEFAULT_LENGTH_S = 60;

export function newSpan(type: SkipType, at: number, duration: number): Span {
	const end = duration > 0 ? Math.min(at + DEFAULT_LENGTH_S, duration) : at + DEFAULT_LENGTH_S;
	const start = end - at < 1 ? Math.max(0, end - DEFAULT_LENGTH_S) : at;
	return { key: nextKey++, type, start, end };
}

/** "1:02:03", "2:30" or "90" to seconds. */
export function parseClock(text: string): number | null {
	const parts = text.trim().split(':');
	if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
	const nums = parts.map(Number);
	if (nums.slice(1).some((n) => n >= 60)) return null;
	return nums.reduce((total, n) => total * 60 + n, 0);
}

/** To the tenth of a second, where there is one: "4:28.5". */
export function exactClock(t: number): string {
	const tenths = Math.round(t * 10);
	return formatClock(Math.floor(tenths / 10)) + (tenths % 10 ? `.${tenths % 10}` : '');
}

const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

export function spanProblem(span: Span, all: Span[], duration: number): string | null {
	if (span.end <= span.start) return 'It ends before it starts.';
	if (duration > 0 && span.end > duration + 1) return 'It runs past the end of the video.';
	const clash = all.find((o) => o.key !== span.key && o.type === span.type && overlaps(o, span));
	return clash
		? `It overlaps another ${(SEGMENT_LABELS[span.type] ?? 'segment').toLowerCase()}.`
		: null;
}

const round = (n: number) => Math.round(n * 100) / 100;
const shape = (spans: Span[], type: SkipType) =>
	spans
		.filter((s) => s.type === type)
		.map((s) => `${round(s.start)}-${round(s.end)}`)
		.sort()
		.join(',');

/** Only the types that changed are sent: the server treats a sent type as checked by hand. */
export function fileEdit(before: Span[], after: Span[]): SkipSegmentEdit | null {
	const types = [...new Set([...before, ...after].map((s) => s.type))].filter(
		(t) => shape(before, t) !== shape(after, t)
	);
	if (types.length === 0) return null;
	return {
		types,
		segments: after
			.filter((s) => types.includes(s.type))
			.sort((a, b) => a.start - b.start)
			.map((s) => ({
				segment_type: s.type,
				start_seconds: round(s.start),
				end_seconds: round(s.end)
			}))
	};
}

export function adBreakChanges(
	before: Span[],
	after: Span[]
): {
	add: { start: number; end: number }[];
	update: { id: string; start: number; end: number }[];
	remove: string[];
} {
	const kept = new Map(after.filter((s) => s.id).map((s) => [s.id!, s]));
	const update = before.flatMap((b) => {
		const a = b.id ? kept.get(b.id) : undefined;
		return a && (round(a.start) !== round(b.start) || round(a.end) !== round(b.end))
			? [{ id: a.id!, start: round(a.start), end: round(a.end) }]
			: [];
	});
	const remove = before.filter((b) => b.id && !kept.has(b.id)).map((b) => b.id!);
	const add = after.filter((s) => !s.id).map((s) => ({ start: round(s.start), end: round(s.end) }));
	return { add, update, remove };
}
