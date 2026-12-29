import { describe, expect, it, vi } from 'vitest';
import type { LivetvAdBreak, SkipSegment } from '#lib/api/types.js';
import { parsePlayRequest } from '../request.js';
import { hlsSession } from '../testing/fakes.js';
import { replaceTypes, skipTarget, type SkipTargetApi } from './target.js';

const seg = (
	segment_type: SkipSegment['segment_type'],
	start: number,
	end: number
): SkipSegment => ({
	segment_type,
	start_seconds: start,
	end_seconds: end,
	source: 'fusion'
});
const adBreak = (id: string, start: number, end: number): LivetvAdBreak => ({
	id,
	recording_id: 'r1',
	start_seconds: start,
	end_seconds: end,
	method: 'fingerprint',
	confidence: 0.8,
	ads_known: null,
	ads_total: null,
	corrected_at: null
});

function api(breaks: LivetvAdBreak[] = []) {
	return {
		setMovieFileSkipSegments: vi.fn(async () => ({ segments: [seg('credits', 905, 1000)] })),
		setEpisodeFileSkipSegments: vi.fn(async () => ({ segments: [seg('recap', 0, 30)] })),
		getLivetvAdBreaks: vi.fn(async () => ({ items: breaks })),
		updateLivetvAdBreak: vi.fn(
			async (_r: string, id: string, b: { start_seconds: number; end_seconds: number }) =>
				adBreak(id, b.start_seconds, b.end_seconds)
		),
		createLivetvAdBreak: vi.fn(
			async (_r: string, b: { start_seconds: number; end_seconds: number }) =>
				adBreak('new', b.start_seconds, b.end_seconds)
		),
		deleteLivetvAdBreak: vi.fn(async () => {})
	} satisfies SkipTargetApi;
}

const req = (kind: string, q = '') => parsePlayRequest(kind, 'm1', new URLSearchParams(q))!;

describe('skipTarget', () => {
	it.each([
		['a movie file', req('movie'), { file_id: 'f1' }, true],
		['an episode file', req('episode'), { file_id: 'f1' }, true],
		['a session without a file', req('movie'), {}, false],
		['a disc extra', req('extra', 'extra=f1&playlist=3'), { file_id: 'f1' }, false],
		['a Live TV recording', req('recording'), {}, true],
		[
			'an IPTV recording',
			req('recording', 'source=iptv'),
			{ media_type: 'recording', file_id: 'f1' },
			false
		],
		['a channel', req('channel'), {}, false]
	])('%s', (_name, r, s, editable) => {
		expect(skipTarget(hlsSession(s), r, api()) !== null).toBe(editable);
	});

	it('saves only the changed types of a movie file and hands back what the server kept', async () => {
		const a = api();
		const t = skipTarget(hlsSession({ file_id: 'f1' }), req('movie'), a)!;
		expect(t.types).toEqual(['credits', 'post_credits_scene']);
		const before = await t.load([
			seg('credits', 900, 1000),
			seg('post_credits_scene', 1010, 1060),
			seg('ad_break', 5, 6)
		]);
		expect(before.map((s) => s.type)).toEqual(['credits', 'post_credits_scene']);
		const after = before.map((s) => (s.type === 'credits' ? { ...s, start: 905 } : s));
		await expect(t.save(before, after)).resolves.toEqual([seg('credits', 905, 1000)]);
		expect(a.setMovieFileSkipSegments).toHaveBeenCalledWith('f1', {
			types: ['credits'],
			segments: [{ segment_type: 'credits', start_seconds: 905, end_seconds: 1000 }]
		});
	});

	it('offers every kind of skip point on an episode', () => {
		expect(skipTarget(hlsSession({ file_id: 'f1' }), req('episode'), api())?.types).toEqual([
			'intro',
			'recap',
			'credits',
			'post_credits_scene'
		]);
	});

	it('does not call the server when nothing changed', async () => {
		const a = api();
		const t = skipTarget(hlsSession({ file_id: 'f1' }), req('episode'), a)!;
		const before = await t.load([seg('intro', 10, 70)]);
		await expect(t.save(before, before)).resolves.toBeNull();
		expect(a.setEpisodeFileSkipSegments).not.toHaveBeenCalled();
	});

	it("edits a recording's ad breaks by id and cannot add new ones", async () => {
		const a = api([adBreak('a', 100, 200), adBreak('b', 500, 600)]);
		const t = skipTarget(hlsSession(), req('recording'), a)!;
		const before = await t.load([]);
		const after = [
			{ ...before[0], end: 210 },
			{ key: 99, type: 'ad_break' as const, start: 700, end: 760 }
		];
		a.getLivetvAdBreaks.mockResolvedValueOnce({ items: [adBreak('a', 100, 210)] });
		const saved = await t.save(before, after);
		expect(a.updateLivetvAdBreak).toHaveBeenCalledWith('m1', 'a', {
			start_seconds: 100,
			end_seconds: 210
		});
		expect(a.deleteLivetvAdBreak).toHaveBeenCalledWith('m1', 'b');
		expect(a.createLivetvAdBreak).toHaveBeenCalledExactlyOnceWith('m1', {
			start_seconds: 700,
			end_seconds: 760
		});
		expect(saved?.map((s) => [s.segment_type, s.start_seconds, s.end_seconds])).toEqual([
			['ad_break', 100, 210]
		]);
	});
});

describe('replaceTypes', () => {
	it('swaps in the saved segments of the edited types and keeps the rest', () => {
		const all = [seg('intro', 10, 70), seg('credits', 900, 1000), seg('ad_break', 300, 400)];
		expect(replaceTypes(all, ['intro', 'credits'], [seg('credits', 950, 1000)])).toEqual([
			seg('ad_break', 300, 400),
			seg('credits', 950, 1000)
		]);
	});
});
