import { describe, expect, it } from 'vitest';
import type { SkipSegment } from '#lib/api/types.js';
import { autoSkip, BUTTON_ADS, offerAt, type Moment } from './prompt.js';

const seg = (segment_type: string, start_seconds: number, end_seconds: number) =>
	({ segment_type, start_seconds, end_seconds, source: 'detected' }) as SkipSegment;
const at = (position: number, patch: Partial<Moment> = {}): Moment => ({
	position,
	duration: 3000,
	ended: false,
	segments: [
		seg('recap', 5, 60),
		seg('intro', 60, 120),
		seg('ad_break', 600, 840),
		seg('credits', 2900, 3000)
	],
	hasNext: true,
	film: false,
	ads: BUTTON_ADS,
	...patch
});

describe('offerAt', () => {
	it.each([
		['a recap', 10, 'Skip recap', null, 60],
		['an intro', 70, 'Skip intro', null, 120],
		['an ad break, with its length', 610, 'Skip ads', '4 min', 840]
	])('skips %s', (_n, position, label, extra, to) => {
		expect(offerAt(at(position))).toMatchObject({ kind: 'skip', label, extra, to });
	});

	it('offers nothing in the last second of a part, or outside one', () => {
		expect(offerAt(at(119.5))).toBeNull();
		expect(offerAt(at(300))).toBeNull();
	});

	it('counts down to the next episode from the start of the credits', () => {
		expect(offerAt(at(2905))).toMatchObject({ kind: 'next', atEnd: false, seconds: 10 });
	});

	const NEAR = { kind: 'next', atEnd: false, seconds: null };
	it.each<[string, number, Partial<Moment>, object | null]>([
		['before the last forty seconds', 2959, {}, null],
		['in the last forty seconds', 2960, {}, NEAR],
		['after a seek past that point', 2999, {}, NEAR],
		['past a length that was a little short', 3004, {}, NEAR],
		['a five minute video, before its last tenth', 269, { duration: 300 }, null],
		['a five minute video, in its last tenth', 270, { duration: 300 }, NEAR],
		['a twenty second clip, before its last tenth', 17, { duration: 20 }, null],
		['a twenty second clip, in its last tenth', 18, { duration: 20 }, NEAR],
		['an unknown length', 2990, { duration: 0 }, null],
		['a length that is not a number yet', 2990, { duration: NaN }, null],
		['something live, which has no end', 2990, { duration: Infinity }, null],
		['nothing to play next', 2990, { hasNext: false }, null],
		['credits marked somewhere earlier', 2990, { segments: [seg('credits', 2000, 2100)] }, null],
		[
			'a scene after the credits',
			2990,
			{ segments: [seg('post_credits_scene', 2950, 3000)] },
			null
		],
		['ads running at the end', 2990, { segments: [seg('ad_break', 2900, 3000)] }, { kind: 'skip' }]
	])('without marked credits: %s', (_n, position, patch, want) => {
		const offer = offerAt(at(position, { segments: [], ...patch }));
		if (want) expect(offer).toMatchObject(want);
		else expect(offer).toBeNull();
	});

	it('asks again at the end of the file when credits are not marked', () => {
		const plain = { segments: [] };
		expect(offerAt(at(3000, plain))?.id).not.toBe(offerAt(at(3000, { ...plain, ended: true }))?.id);
		expect(offerAt(at(3000, { ...plain, ended: true }))).toMatchObject({
			kind: 'next',
			atEnd: true,
			seconds: 8
		});
	});

	it.each([
		['a film', true, 'Finish film'],
		['the last episode', false, 'Finish']
	])('finishes %s at its credits', (_n, film, label) => {
		expect(offerAt(at(2905, { film, hasNext: false }))).toMatchObject({ kind: 'finish', label });
	});

	it('goes to the extra scene before anything else', () => {
		const segments = [seg('credits', 2700, 2900), seg('post_credits_scene', 2920, 3000)];
		const want = { kind: 'skip', label: 'Skip to extra scene', to: 2920 };
		expect(offerAt(at(2750, { segments, film: true, hasNext: false }))).toMatchObject(want);
		expect(offerAt(at(2750, { segments }))).toMatchObject(want);
		expect(offerAt(at(2930, { segments, film: true, hasNext: false }))).toBeNull();
	});

	it('only skips credits that the picture carries on after', () => {
		const segments = [seg('credits', 2000, 2100)];
		expect(offerAt(at(2010, { segments }))).toMatchObject({ label: 'Skip credits', to: 2100 });
	});
});

describe('ads by the server setting', () => {
	it.each([
		['shade', false, false, false],
		['button', false, true, false],
		['auto', false, true, true],
		['auto', true, true, false],
		['something newer', false, true, false]
	])('%s, never auto %s', (posture, neverAuto, button, auto) => {
		const m = at(610, { ads: { posture, neverAuto } });
		expect(offerAt(m) !== null).toBe(button);
		expect(autoSkip(m) !== null).toBe(auto);
	});

	it('leaves everything else to be asked for', () => {
		expect(autoSkip(at(70, { ads: { posture: 'auto', neverAuto: false } }))).toBeNull();
	});
});
