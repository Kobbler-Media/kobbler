import { expect, it } from 'vitest';
import type { SkipSegment } from '#lib/api/types.js';
import { stoppedEarly } from './resume.js';

const credits = [
	{ segment_type: 'credits', start_seconds: 2900, end_seconds: 3000 }
] as SkipSegment[];

it.each([
	['stopped before the credits', { position: 2750, watched: true }, credits, 2750],
	['saw it to the credits', { position: 2950, watched: true }, credits, null],
	['stopped well before an unmarked end', { position: 2900, watched: true }, [], 2900],
	['stopped at the unmarked end', { position: 2990, watched: true }, [], null],
	['never finished, so it resumes by itself', { position: 900, watched: false }, credits, null],
	['barely started again', { position: 4, watched: true }, credits, null],
	['has no history', null, credits, null]
])('%s', (_n, saved, segments, want) => {
	expect(stoppedEarly(saved, segments, 3000)).toBe(want);
});
