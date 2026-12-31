import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/client.js';
import type { StreamOption, StreamResolveParams } from '#lib/api/stream.js';
import { OpenRefused } from '../engine.svelte.js';
import { session } from '../testing/fakes.js';
import type { Prewarm } from './prewarm.js';
import { StreamSource, type StreamApi, type StreamTarget } from './source.svelte.js';

function option(hash: string, extra: Partial<StreamOption> = {}): StreamOption {
	return {
		id: hash,
		release_title: `Release ${hash}`,
		size: 1,
		indexer: 'x',
		release_key: hash,
		total_score: 1,
		match_score: 1,
		quality_score: 1,
		debrid_provider: 'RD',
		debrid_provider_id: 'rd',
		cached: true,
		source_type: 'torrent',
		files: [{ id: 1, path: 'a.mkv', size: 1 }],
		...extra
	};
}

type Answer = 'ready' | 'caching' | Error;

function harness(
	opts: {
		answers?: Record<string, Answer>;
		options?: StreamOption[];
		errors?: string[];
		local?: StreamOption | null;
		target?: Partial<StreamTarget>;
		warm?: Awaited<ReturnType<Prewarm['claim']>>;
		unplayed?: Set<string>;
	} = {}
) {
	const answers = opts.answers ?? {};
	const resolves: StreamResolveParams[] = [];
	const api = {
		streamSearch: vi.fn(async () => ({
			options: opts.options ?? [option('a'), option('b'), option('c')],
			errors: opts.errors ?? []
		})),
		streamResolve: vi.fn(async (p: StreamResolveParams) => {
			resolves.push(p);
			const a = answers[p.release_key!] ?? 'ready';
			if (a === 'caching')
				return {
					session_id: null,
					status: 'caching' as const,
					debrid_provider_id: 'rd',
					torrent_id: 't'
				};
			if (a instanceof Error) throw a;
			return session({ session_id: `s-${p.release_key}`, media_id: 'm-new' });
		}),
		streamLocal: vi.fn(async () => opts.local ?? null),
		streamPause: vi.fn(async () => null),
		streamResolveStatus: vi.fn(async () => ({ status: 'ready' as const })),
		reportStreamOutcome: vi.fn(async () => {}),
		deleteStreamSession: vi.fn(async () => {}),
		reportBadRelease: vi.fn(async () => {})
	} satisfies StreamApi;
	const warm = {
		start: vi.fn(),
		claim: vi.fn(async () => opts.warm ?? null),
		release: vi.fn(),
		linger: vi.fn()
	} as unknown as Prewarm;
	const target: StreamTarget = {
		mediaType: 'movie',
		mediaId: 'm1',
		search: { movie_id: 'm1' },
		...opts.target
	};
	const unplayed = opts.unplayed ?? new Set<string>();
	const another = () =>
		new StreamSource(target, { api, capabilities: () => ({}) as never, warm, unplayed });
	const source = another();
	return {
		another,
		api,
		warm,
		source,
		resolves,
		tried: () => resolves.map((r) => r.release_key)
	};
}

const refused = (reason: string) => new ApiError(502, reason, reason);

describe('StreamSource.open', () => {
	it('plays the first release that resolves, in rank order', async () => {
		const h = harness({ answers: { a: refused('timeout') } });
		await expect(h.source.open({ start: 0 })).resolves.toMatchObject({ session_id: 's-b' });
		expect(h.tried()).toEqual(['a', 'b']);
		expect(h.source.option?.release_key).toBe('b');
		expect(h.source.phase).toBe('playing');
	});

	it('takes a warmed release before searching', async () => {
		const h = harness({ warm: { option: option('w'), session: session({ session_id: 's-w' }) } });
		await expect(h.source.open({ start: 0 })).resolves.toMatchObject({ session_id: 's-w' });
		expect(h.api.streamSearch).not.toHaveBeenCalled();
	});

	it('plays the release already on disk before searching', async () => {
		const h = harness({ local: option('disk') });
		await expect(h.source.open({ start: 0 })).resolves.toMatchObject({ session_id: 's-disk' });
		expect(h.api.streamSearch).not.toHaveBeenCalled();
	});

	it('says why when the search finds nothing, in plain words', async () => {
		const h = harness({ options: [], errors: ['torrentio: connect ECONNREFUSED'] });
		await expect(h.source.open({ start: 0 })).rejects.toEqual(
			new OpenRefused(
				"We couldn't find a stream for this title. Some stream sources didn't answer, so trying again later may help."
			)
		);
	});

	it('searches again on retry after the search itself failed', async () => {
		const h = harness();
		h.api.streamSearch.mockRejectedValueOnce(
			new ApiError(502, 'error sending request for url (http://kobload:8080)')
		);
		await expect(h.source.open({ start: 0 })).rejects.toEqual(
			new OpenRefused("The stream search service isn't answering. Try again in a moment.")
		);
		await expect(h.source.open({ start: 0 })).resolves.toMatchObject({ session_id: 's-a' });
		expect(h.api.streamSearch).toHaveBeenCalledTimes(2);
	});

	it('refuses with a summary once every release failed', async () => {
		const h = harness({
			options: [option('a'), option('b')],
			answers: { a: refused('not_cached'), b: refused('not_cached') }
		});
		await expect(h.source.open({ start: 0 })).rejects.toEqual(
			new OpenRefused(
				"None of the 2 streams we tried would play. The release isn't available on your debrid service."
			)
		);
	});

	it('waits for a release the service is still fetching', async () => {
		vi.useFakeTimers();
		const h = harness({ options: [option('a')], answers: { a: 'caching' } });
		const opened = h.source.open({ start: 0 });
		await vi.advanceTimersByTimeAsync(0);
		expect(h.source.phase).toBe('caching');
		h.api.streamResolve.mockImplementation(async (p: StreamResolveParams) =>
			session({ session_id: `s-${p.release_key}` })
		);
		await vi.advanceTimersByTimeAsync(3_000);
		await expect(opened).resolves.toMatchObject({ session_id: 's-a' });
		vi.useRealTimers();
	});
});

describe('StreamSource fallback when the engine reopens', () => {
	it('moves to the next release when a stream never started', async () => {
		const h = harness();
		await h.source.open({ start: 0 });
		await expect(h.source.open({ start: 0 })).resolves.toMatchObject({ session_id: 's-b' });
		expect(h.api.deleteStreamSession).toHaveBeenCalledWith('s-a');
		expect(h.api.reportStreamOutcome).not.toHaveBeenCalled();
	});

	it('reconnects a stream that played once, then gives up on it and rewinds a little', async () => {
		const h = harness();
		await h.source.open({ start: 0 });
		h.source.started('s-a');
		expect(h.api.reportStreamOutcome).toHaveBeenCalledWith('s-a', { ok: true });
		await expect(h.source.open({ start: 600 })).resolves.toMatchObject({ session_id: 's-a' });
		h.source.started('s-a');
		await expect(h.source.open({ start: 900 })).resolves.toMatchObject({ session_id: 's-b' });
		expect(h.resolves.at(-1)?.start_time).toBe(895);
		expect(h.api.reportStreamOutcome).toHaveBeenCalledWith('s-a', {
			ok: false,
			reason: 'wont_play'
		});
	});

	it('never goes back to a copy the viewer reported as bad', async () => {
		const h = harness();
		await h.source.open({ start: 0 });
		h.source.started('s-a');
		await h.source.reportBad();
		expect(h.api.reportBadRelease).toHaveBeenCalledWith(
			expect.objectContaining({ release_key: 'a' }),
			true
		);
		expect(h.api.deleteStreamSession).toHaveBeenCalledWith('s-a');
		await expect(h.source.open({ start: 120 })).resolves.toMatchObject({ session_id: 's-b' });
		expect(h.tried()).toEqual(['a', 'b']);
	});

	it('starts over with a fresh search when asked again after everything failed', async () => {
		const h = harness({ options: [option('a')], answers: { a: refused('timeout') } });
		await expect(h.source.open({ start: 0 })).rejects.toBeInstanceOf(OpenRefused);
		h.api.streamResolve.mockImplementation(async (p: StreamResolveParams) =>
			session({ session_id: `s-${p.release_key}` })
		);
		await expect(h.source.open({ start: 0 })).resolves.toMatchObject({ session_id: 's-a' });
		expect(h.api.streamSearch).toHaveBeenCalledTimes(2);
	});
});

describe('a picked stream that never plays', () => {
	function hangs(h: ReturnType<typeof harness>) {
		let answer = (_: ReturnType<typeof session>) => {};
		h.api.streamResolve.mockImplementationOnce(
			(p: StreamResolveParams) =>
				new Promise((resolve) => {
					h.resolves.push(p);
					answer = resolve;
				})
		);
		return (id: string) => answer(session({ session_id: id }));
	}
	const settled = () => new Promise((r) => setTimeout(r));

	it('gives way to another at once, and its late session is closed', async () => {
		const h = harness();
		const [dead, other] = await h.source.list();
		const answerLate = hangs(h);
		h.source.pick(dead);
		const first = h.source.open({ start: 0 });
		void first.catch(() => {});
		await settled();
		h.source.pick(other);
		await expect(h.source.open({ start: 0 })).resolves.toMatchObject({ session_id: 's-b' });
		answerLate('s-late');
		await expect(first).rejects.toThrow('Stream cancelled');
		expect(h.api.deleteStreamSession).toHaveBeenCalledWith('s-late');
	});

	it('is searched past while an attempt is under way, without a second search', async () => {
		const h = harness();
		const opened = h.source.open({ start: 0 });
		await Promise.all([opened, h.source.list()]);
		expect(h.api.streamSearch).toHaveBeenCalledOnce();
	});

	it.each([
		['the copy on disk', option('a')],
		['the best ranked', null]
	])('is not what the next Play starts, though it is %s', async (_, local) => {
		const h = harness({ local });
		h.source.pick((await h.source.list())[0]);
		await h.source.open({ start: 0 });
		h.source.dispose();
		await expect(h.another().open({ start: 0 })).resolves.toMatchObject({ session_id: 's-b' });
	});

	it('counts as good again once it has played', async () => {
		const h = harness();
		h.source.pick((await h.source.list())[0]);
		await h.source.open({ start: 0 });
		h.source.started('s-a');
		await expect(h.another().open({ start: 0 })).resolves.toMatchObject({ session_id: 's-a' });
	});

	it('is still played when it is all there is', async () => {
		const h = harness({ options: [option('a')] });
		h.source.pick((await h.source.list())[0]);
		await h.source.open({ start: 0 });
		await expect(h.another().open({ start: 0 })).resolves.toMatchObject({ session_id: 's-a' });
	});
});

describe('looking ahead of a press', () => {
	const bad = { reported_bad: true };
	it.each([
		['ready', {}],
		['none', { options: [] }],
		['none', { options: [option('a', bad)] }],
		['failed', { options: [], errors: ['torrentio: timed out'] }]
	])('says %s for %o', async (want, opts) =>
		expect(await harness(opts).source.prepare()).toBe(want)
	);

	it('says failed when the search does, and the press searches again', async () => {
		const h = harness();
		h.api.streamSearch.mockRejectedValueOnce(new Error('offline'));
		expect(await h.source.prepare()).toBe('failed');
		await expect(h.source.open({ start: 0 })).resolves.toMatchObject({ session_id: 's-a' });
	});

	it('searches again when nothing was found because sources did not answer', async () => {
		const h = harness({ options: [], errors: ['torrentio: timeout'] });
		await expect(h.source.prepare()).resolves.toBe('failed');
		h.api.streamSearch.mockResolvedValueOnce({ options: [option('a')], errors: [] });
		await expect(h.source.list()).resolves.toHaveLength(1);
		await h.source.list();
		expect(h.api.streamSearch).toHaveBeenCalledTimes(2);
	});

	it('needs no search with a copy on disk', async () => {
		const h = harness({ local: option('disk') });
		expect(await h.source.prepare()).toBe('ready');
		await expect(h.source.open({ start: 0 })).resolves.toMatchObject({ session_id: 's-disk' });
		expect(h.api.streamSearch).not.toHaveBeenCalled();
		expect(h.api.streamLocal).toHaveBeenCalledOnce();
	});

	it('plays from what it found', async () => {
		const h = harness();
		await h.source.prepare();
		await h.source.open({ start: 0 });
		expect(h.api.streamSearch).toHaveBeenCalledOnce();
	});
});

describe('choosing a stream', () => {
	it('lists what was found, searching once', async () => {
		const h = harness({ warm: { option: option('w'), session: session({ session_id: 's-w' }) } });
		await h.source.open({ start: 0 });
		expect((await h.source.list()).map((o) => o.release_key)).toEqual(['a', 'b', 'c']);
		await h.source.list();
		expect(h.api.streamSearch).toHaveBeenCalledOnce();
	});

	it.each([
		['nothing to say when there are streams', undefined, [], null],
		[
			'why there are none',
			[],
			['torrentio: connect ECONNREFUSED'],
			"We couldn't find a stream for this title. Some stream sources didn't answer, so trying again later may help."
		]
	])('has %s', async (_name, options, errors, want) => {
		const h = harness({ options, errors });
		expect(h.source.noneFound).toBeNull();
		await h.source.list();
		expect(h.source.noneFound).toBe(want);
	});

	it('plays the one picked from where it was, even one that failed before', async () => {
		const h = harness({ answers: { a: refused('timeout') } });
		await h.source.open({ start: 0 });
		h.source.started('s-b');
		h.api.streamResolve.mockImplementationOnce(async (p: StreamResolveParams) => {
			h.resolves.push(p);
			return session({ session_id: 's-a' });
		});
		h.source.pick(h.source.options[0]);
		await expect(h.source.open({ start: 600 })).resolves.toMatchObject({ session_id: 's-a' });
		expect(h.resolves.at(-1)).toMatchObject({ release_key: 'a', start_time: 600 });
		expect(h.api.deleteStreamSession).toHaveBeenCalledWith('s-b');
	});

	it('plays the one picked before anything else was opened', async () => {
		const h = harness({
			warm: { option: option('w'), session: session({ session_id: 's-w' }) },
			local: option('disk')
		});
		h.source.pick((await h.source.list())[1]);
		await expect(h.source.open({ start: 90 })).resolves.toMatchObject({ session_id: 's-b' });
		expect(h.resolves).toMatchObject([{ release_key: 'b', start_time: 90 }]);
	});

	it('says why the one picked would not play instead of trying others', async () => {
		const h = harness({ answers: { c: refused('blocked') } });
		await h.source.open({ start: 0 });
		h.source.pick(h.source.options[2]);
		await expect(h.source.open({ start: 0 })).rejects.toEqual(
			new OpenRefused("The stream we tried wouldn't play. Your debrid service refused the release.")
		);
		expect(h.tried()).toEqual(['a', 'c']);
	});

	it('moves on only when the stream playing was marked bad', async () => {
		const h = harness();
		await h.source.open({ start: 0 });
		const [a, b] = await h.source.list();
		await expect(h.source.mark([b])).resolves.toBe(false);
		await expect(h.source.mark([a])).resolves.toBe(true);
		expect(h.api.reportBadRelease).toHaveBeenCalledTimes(2);
		await expect(h.source.open({ start: 60 })).resolves.toMatchObject({ session_id: 's-c' });
	});

	it('takes the other copies of a marked stream for bad as well, but reports only that one', async () => {
		const h = harness({
			options: [option('a'), option('b', { copy_of: 'a' }), option('c')]
		});
		await h.source.open({ start: 0 });
		const [a] = await h.source.list();
		await h.source.mark([a]);
		expect(h.api.reportBadRelease).toHaveBeenCalledExactlyOnceWith(a, true);
		await expect(h.source.open({ start: 60 })).resolves.toMatchObject({ session_id: 's-c' });
	});
});

describe('a Discover title', () => {
	it('is created by its first resolve, and later resolves use the new library id', async () => {
		const autoCreate = { title: 'Dune', identifiers: { tmdb_id: '438631' } };
		const h = harness({
			target: {
				mediaId: null,
				search: { title: 'Dune', tmdb_id: 438631, media_type: 'movie' },
				autoCreate
			}
		});
		await h.source.open({ start: 0 });
		expect(h.resolves[0]).toMatchObject({ auto_create: autoCreate });
		expect(h.resolves[0].media_id).toBeUndefined();
		expect(h.api.streamLocal).not.toHaveBeenCalled();
		expect(h.source.mediaId).toBe('m-new');
		await h.source.open({ start: 0 });
		expect(h.resolves[1]).toMatchObject({ media_id: 'm-new' });
		expect(h.resolves[1].auto_create).toBeUndefined();
	});
});
