import { describe, expect, it } from 'vitest';
import { levellingGain, resumeRewind } from './loudness.js';

const db = (g: number) => Math.round(20 * Math.log10(g) * 10) / 10;

describe('levellingGain', () => {
	it.each([
		[{}, 0],
		[{ lufs: -20 }, 0],
		[{ lufs: -30 }, 6],
		[{ lufs: -23, downmix_peak_db: -2 }, 1],
		[{ lufs: -14 }, -6],
		[{ lufs: -30, downmix_peak_db: 0 }, 0]
	])('%j -> %d dB', (l, want) => expect(db(levellingGain(l))).toBe(want));
});

describe('resumeRewind', () => {
	it.each([
		[0, 0],
		[59_000, 0],
		[61_000, 5],
		[6 * 60_000, 10]
	])('%d ms paused -> %d s', (ms, want) => expect(resumeRewind(ms)).toBe(want));
});
