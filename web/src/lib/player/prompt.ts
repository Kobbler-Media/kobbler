import type { LivetvAdPosture, SkipSegment } from '#lib/api/types.js';
import { creditsSkipTarget } from './segments.js';

export type Offer =
	| { kind: 'skip'; id: string; label: string; extra: string | null; to: number }
	| { kind: 'finish'; id: string; label: string }
	/** Null seconds: it says what is next and leaves the rest to play out. */
	| { kind: 'next'; id: string; atEnd: boolean; seconds: number | null };

/** What a recording says about its ads. Anything newer than this client counts as a button. */
export interface AdRules {
	posture: LivetvAdPosture | (string & {});
	/** News and sport: ads there are never skipped without being asked. */
	neverAuto: boolean;
}

export const BUTTON_ADS: AdRules = { posture: 'button', neverAuto: false };

export interface Moment {
	position: number;
	duration: number;
	ended: boolean;
	segments: SkipSegment[];
	hasNext: boolean;
	film: boolean;
	ads: AdRules;
}

const CREDITS_COUNT_S = 10;
const END_COUNT_S = 8;
const END = 'end';
const NEAR_END = 'near-end';
const NEAR_END_S = 40;
/** Of a short video, so it is not covered from the start. */
const NEAR_END_SHARE = 0.1;

export const lengthLabel = (seconds: number): string =>
	seconds < 60 ? `${Math.round(seconds)} sec` : `${Math.round(seconds / 60)} min`;

const idOf = (s: SkipSegment) => `${s.segment_type}:${s.start_seconds}`;

/** The part on screen that could be skipped. The last second is left out: nothing is saved by it. */
export function partAt(segments: SkipSegment[], position: number): SkipSegment | null {
	return (
		segments.find(
			(s) =>
				s.segment_type !== 'post_credits_scene' &&
				position >= s.start_seconds &&
				position < s.end_seconds - 1
		) ?? null
	);
}

function creditsOffer(s: SkipSegment, m: Moment): Offer {
	const id = idOf(s);
	const to = creditsSkipTarget(s, m.segments, m.duration);
	if (to !== 'end') {
		const scene = m.segments.some(
			(o) =>
				o.start_seconds >= s.end_seconds &&
				(o.segment_type === 'post_credits_scene' || o.segment_type === 'credits')
		);
		return {
			kind: 'skip',
			id,
			label: scene ? 'Skip to extra scene' : 'Skip credits',
			extra: null,
			to
		};
	}
	if (m.hasNext) return { kind: 'next', id, atEnd: false, seconds: CREDITS_COUNT_S };
	return { kind: 'finish', id, label: m.film ? 'Finish film' : 'Finish' };
}

/** With no credits marked, the next episode is shown for the last stretch of the file. */
function nearEnd(m: Moment): Offer | null {
	if (!m.hasNext || !Number.isFinite(m.duration) || m.duration <= 0) return null;
	if (m.segments.some((s) => ['credits', 'post_credits_scene'].includes(s.segment_type)))
		return null;
	const lead = Math.min(NEAR_END_S, m.duration * NEAR_END_SHARE);
	if (m.position < m.duration - lead) return null;
	return { kind: 'next', id: NEAR_END, atEnd: false, seconds: null };
}

/** The one thing worth offering at this moment. */
export function offerAt(m: Moment): Offer | null {
	if (m.ended)
		return m.hasNext ? { kind: 'next', id: END, atEnd: true, seconds: END_COUNT_S } : null;
	const s = partAt(m.segments, m.position);
	if (!s) return nearEnd(m);
	if (s.segment_type === 'credits') return creditsOffer(s, m);
	if (s.segment_type === 'ad_break') {
		if (m.ads.posture === 'shade') return null;
		return {
			kind: 'skip',
			id: idOf(s),
			label: 'Skip ads',
			extra: lengthLabel(s.end_seconds - s.start_seconds),
			to: s.end_seconds
		};
	}
	return {
		kind: 'skip',
		id: idOf(s),
		label: `Skip ${s.segment_type}`,
		extra: null,
		to: s.end_seconds
	};
}

/** An ad break to jump over without asking, or null. */
export function autoSkip(m: Moment): SkipSegment | null {
	if (m.ads.posture !== 'auto' || m.ads.neverAuto || m.ended) return null;
	const s = partAt(m.segments, m.position);
	return s?.segment_type === 'ad_break' ? s : null;
}
