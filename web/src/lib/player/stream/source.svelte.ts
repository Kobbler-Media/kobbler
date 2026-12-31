import * as streamApi from '#lib/api/stream.js';
import type {
	StreamOption,
	StreamPrewarmParams,
	StreamResolveCachingResponse,
	StreamResolveParams,
	StreamResolveResponse,
	StreamSearchResponse
} from '#lib/api/stream.js';
import type { ClientCapabilities } from '#lib/api/capabilities.js';
import type { PlaybackSessionResponse } from '#lib/api/types.js';
import { OpenRefused, type OpenOptions } from '../engine.svelte.js';
import { StreamAbortedError, waitForCache, type CachingState } from './cacheWait.js';
import { PLAYER_FAILURE_REASON, summarizeFailures, summarizeNoStreams } from './failure.js';
import { watchPause } from './pauseWatch.js';
import type { Prewarm } from './prewarm.js';
import type { UnplayedPicks } from './unplayed.js';
import {
	fallbackCandidates,
	newWalkState,
	optionKey,
	rankOptions,
	refillBudget,
	releaseOf,
	toFailure,
	untriedOptions,
	walkStreams,
	type WalkState
} from './walk.js';

export interface StreamTarget {
	mediaType: 'movie' | 'episode';
	/** The library title; null for a Discover title until its first resolve creates it. */
	mediaId: string | null;
	search: Parameters<typeof streamApi.streamSearch>[0];
	autoCreate?: StreamResolveParams['auto_create'];
	estimatedDuration?: number;
}

export type StreamApi = Pick<
	typeof streamApi,
	| 'streamSearch'
	| 'streamResolve'
	| 'streamLocal'
	| 'streamPause'
	| 'streamResolveStatus'
	| 'reportStreamOutcome'
	| 'deleteStreamSession'
	| 'reportBadRelease'
>;

export interface StreamDeps {
	api: StreamApi;
	capabilities: () => ClientCapabilities;
	warm: Prewarm;
	/** Copies picked by hand that never showed a picture, by `optionKey`. They come last from then on. */
	unplayed: UnplayedPicks;
}

/** Whether a press of Stream would find something. */
export type Outlook = 'ready' | 'none' | 'failed';

interface Current {
	option: StreamOption;
	sessionId: string;
	retried: boolean;
	started: boolean;
	bad: boolean;
}

// Another release is another encode with its own cuts: pick up a little early.
const SWITCH_REWIND_SEC = 5;

/**
 * The open path for a title played from a debrid service instead of a file:
 * search, then resolve releases in rank order until one plays. The engine runs
 * it again whenever its session is lost, which is where the fallback lives: a
 * stream that played gets one reconnect, anything else moves to the next release.
 */
export class StreamSource {
	phase = $state<'finding' | 'caching' | 'playing'>('finding');
	note = $state<string | null>(null);
	caching = $state<CachingState | null>(null);
	option = $state<StreamOption | null>(null);
	sessionId = $state<string | null>(null);
	mediaId = $state<string | null>(null);
	/** Every release the search found, best first. */
	options = $state.raw<StreamOption[]>([]);

	private target: StreamTarget;
	private deps: StreamDeps;
	private run: WalkState | null = null;
	private search = $state.raw<StreamSearchResponse | null>(null);
	private searching: Promise<StreamOption[]> | null = null;
	private disk: Promise<StreamOption | null> | null = null;
	private picked: StreamOption | null = null;
	private current: Current | null = null;
	private controller = new AbortController();

	constructor(target: StreamTarget, deps: StreamDeps) {
		this.target = target;
		this.deps = deps;
		this.mediaId = target.mediaId;
	}

	async open(o: OpenOptions): Promise<PlaybackSessionResponse> {
		this.controller.abort();
		this.controller = new AbortController();
		const signal = this.controller.signal;
		const caps = o.capabilities ?? this.deps.capabilities();
		const prev = this.current;
		this.current = null;
		this.phase = 'finding';
		this.caching = null;
		let start = o.start;

		const picked = this.picked;
		this.picked = null;
		if (picked) {
			if (prev) void this.deps.api.deleteStreamSession(prev.sessionId).catch(() => {});
			return this.openPicked(picked, start, caps, signal);
		}
		if (prev) {
			this.dropFailed(prev);
			if (prev.started && !prev.retried && !prev.bad) {
				const again = await this.tryOne(prev.option, start, caps, signal);
				if (again) return this.deliver(prev.option, again, true);
			}
			if (prev.started) start = Math.max(0, start - SWITCH_REWIND_SEC);
			this.note = prev.bad ? 'Trying another copy' : 'That stream stopped. Trying another.';
		} else if (!this.run) {
			this.run = newWalkState();
			const warm = await this.claimWarm(caps);
			if (signal.aborted) throw new StreamAbortedError();
			if (warm) return this.deliver(warm.option, warm.session, false);
			const local = await this.onDisk();
			if (signal.aborted) throw new StreamAbortedError();
			if (local) {
				const again = await this.tryOne(local, start, caps, signal);
				if (again) return this.deliver(local, again, false);
			}
		} else {
			// Asked again after every release failed: start over with a fresh search.
			refillBudget(this.run);
			if (untriedOptions(this.options, this.run).length === 0) {
				this.run = newWalkState();
				this.search = null;
			}
		}
		return this.walk(start, caps, signal);
	}

	/** The engine saw the first frame of this session. */
	started(sessionId: string) {
		const c = this.current;
		if (!c || c.sessionId !== sessionId || c.started) return;
		c.started = true;
		this.deps.unplayed.delete(optionKey(c.option));
		this.deps.api.reportStreamOutcome(sessionId, { ok: true }).catch(() => {});
	}

	/** This session never started: drop it so the next open moves on. */
	async abandon(sessionId: string): Promise<boolean> {
		const c = this.current;
		if (!c || c.sessionId !== sessionId || c.started) return false;
		await this.deps.api.deleteStreamSession(sessionId).catch(() => {});
		return true;
	}

	/** The viewer says this copy is bad: never pick it again and drop its session. */
	async reportBad(): Promise<boolean> {
		const c = this.current;
		if (!c) return false;
		await this.deps.api.reportBadRelease(c.option, true);
		c.bad = true;
		await this.deps.api.deleteStreamSession(c.sessionId).catch(() => {});
		return true;
	}

	/** Nothing found while some sources didn't answer is not an answer to keep. */
	private get searched(): boolean {
		return !!this.search && (this.options.length > 0 || !this.search.errors.length);
	}

	/** The releases to choose from, searched for once however many ask. */
	async list(): Promise<StreamOption[]> {
		if (this.searched) return this.options;
		this.searching ??= this.deps.api
			.streamSearch(this.target.search)
			.then((search) => {
				this.found(search);
				return this.options;
			})
			.finally(() => (this.searching = null));
		return this.searching;
	}

	/** Finds something to play before anyone asks; the next open starts from it. */
	async prepare(): Promise<Outlook> {
		if (await this.onDisk()) return 'ready';
		try {
			await this.list();
		} catch {
			return 'failed';
		}
		if (fallbackCandidates(this.options, newWalkState()).length) return 'ready';
		return this.search?.errors.length ? 'failed' : 'none';
	}

	/** Why the search came back empty, once it has. */
	get noneFound(): string | null {
		return this.search && !this.options.length ? summarizeNoStreams(this.search) : null;
	}

	/** The next open plays this release, whatever became of it before. */
	pick(option: StreamOption) {
		this.picked = option;
	}

	/** Reports copies as bad. True when the one playing was among them, so it is time to move on. */
	async mark(options: StreamOption[]): Promise<boolean> {
		const playing = this.option && optionKey(this.option);
		let current = false;
		for (const o of options) {
			if (optionKey(o) === playing) current = await this.reportBad();
			else await this.deps.api.reportBadRelease(o, true);
		}
		const bad = new Set(options.map(releaseOf));
		this.options = this.options.map((o) => {
			if (!bad.has(releaseOf(o))) return o;
			this.run?.tried.add(optionKey(o));
			return { ...o, reported_bad: true, group: 'failed' };
		});
		return current;
	}

	prewarmNext(episodeId: string) {
		this.deps.warm.start(
			{ media_type: 'episode', media_id: episodeId, capabilities: this.deps.capabilities() },
			0
		);
	}

	dispose() {
		this.controller.abort();
		this.deps.warm.linger(15_000);
	}

	private warmParams(caps: ClientCapabilities): StreamPrewarmParams | null {
		if (!this.target.mediaId) return null;
		return { media_type: this.target.mediaType, media_id: this.target.mediaId, capabilities: caps };
	}

	private async claimWarm(caps: ClientCapabilities) {
		const params = this.warmParams(caps);
		if (!params) return null;
		const claimed = await this.deps.warm.claim(params);
		if (claimed) this.run?.tried.add(optionKey(claimed.option));
		return claimed;
	}

	// Only a title already in the library can have a release on disk.
	private onDisk(): Promise<StreamOption | null> {
		const { mediaType, mediaId } = this.target;
		if (!mediaId) return Promise.resolve(null);
		return (this.disk ??= this.deps.api.streamLocal(mediaType, mediaId).then(
			(o) => (o && this.deps.unplayed.has(optionKey(o)) ? null : o),
			() => null
		));
	}

	private dropFailed(prev: Current) {
		const run = (this.run ??= newWalkState());
		run.tried.add(optionKey(prev.option));
		// A stream that played and then dropped is more likely an expired link than
		// a bad file, so only a second loss counts against the release.
		if (prev.started && prev.retried && !prev.bad) {
			void this.deps.api
				.reportStreamOutcome(prev.sessionId, { ok: false, reason: PLAYER_FAILURE_REASON })
				.catch(() => {})
				.finally(() => this.deps.api.deleteStreamSession(prev.sessionId).catch(() => {}));
		} else if (!prev.bad) {
			void this.deps.api.deleteStreamSession(prev.sessionId).catch(() => {});
		}
		if (!prev.started || prev.retried) {
			run.failures.push({
				message: "The player couldn't play that stream.",
				reason: PLAYER_FAILURE_REASON,
				release: prev.option.release_title
			});
			run.attempts++;
		}
	}

	private params(
		option: StreamOption,
		start: number,
		caps: ClientCapabilities
	): StreamResolveParams {
		const p: StreamResolveParams = {
			debrid_provider_id: option.debrid_provider_id,
			release_key: option.release_key,
			nzb_ref: option.nzb_ref,
			file_id: option.files[0]?.id,
			media_type: this.target.mediaType,
			release_title: option.release_title,
			debrid_provider: option.debrid_provider,
			quality: option.quality,
			start_time: start > 5 ? start : undefined,
			capabilities: caps,
			estimated_duration: this.target.estimatedDuration
		};
		// A Discover title is created by its first resolve; later ones reuse it.
		if (this.mediaId) p.media_id = this.mediaId;
		else if (this.target.autoCreate) p.auto_create = this.target.autoCreate;
		return p;
	}

	private async resolve(
		option: StreamOption,
		start: number,
		caps: ClientCapabilities,
		signal: AbortSignal
	): Promise<StreamResolveResponse> {
		const r = await watchPause(
			this.deps.api.streamResolve(this.params(option, start, caps)),
			() => this.deps.api.streamPause(option.debrid_provider_id),
			(note) => (this.note = note),
			signal
		);
		if (!signal.aborted) return r;
		// Nobody is waiting for this one any more, so nobody else would close it.
		if (r.session_id) void this.deps.api.deleteStreamSession(r.session_id).catch(() => {});
		throw new StreamAbortedError();
	}

	private async tryOne(
		option: StreamOption,
		start: number,
		caps: ClientCapabilities,
		signal: AbortSignal
	) {
		try {
			const r = await this.resolve(option, start, caps, signal);
			return streamApi.isStreamCaching(r) ? null : r;
		} catch (e) {
			if (signal.aborted) throw new StreamAbortedError();
			this.run?.failures.push(toFailure(e, option));
			return null;
		}
	}

	private found(search: StreamSearchResponse) {
		this.search = search;
		const ranked = rankOptions(search);
		const dud = (o: StreamOption) => this.deps.unplayed.has(optionKey(o));
		this.options = [...ranked.filter((o) => !dud(o)), ...ranked.filter(dud)];
	}

	private async openPicked(
		option: StreamOption,
		start: number,
		caps: ClientCapabilities,
		signal: AbortSignal
	): Promise<PlaybackSessionResponse> {
		const run = (this.run ??= newWalkState());
		run.tried.add(optionKey(option));
		this.deps.unplayed.add(optionKey(option));
		let r: StreamResolveResponse;
		try {
			r = await this.resolve(option, start, caps, signal);
		} catch (e) {
			if (signal.aborted) throw new StreamAbortedError();
			const failure = toFailure(e, option);
			run.failures.push(failure);
			throw new OpenRefused(summarizeFailures([failure], 1));
		}
		return streamApi.isStreamCaching(r)
			? this.waitFor(option, r, start, caps, signal)
			: this.deliver(option, r, false);
	}

	private async waitFor(
		option: StreamOption,
		response: StreamResolveCachingResponse,
		start: number,
		caps: ClientCapabilities,
		signal: AbortSignal
	): Promise<PlaybackSessionResponse> {
		const run = (this.run ??= newWalkState());
		this.phase = 'caching';
		this.note = null;
		try {
			const session = await waitForCache(response, {
				status: this.deps.api.streamResolveStatus,
				resolveReady: () => this.resolve(option, start, caps, signal),
				onProgress: (s) => (this.caching = s),
				signal,
				provider: option.debrid_provider
			});
			return this.deliver(option, session, false);
		} catch (e) {
			if (signal.aborted) throw new StreamAbortedError();
			run.failures.push(toFailure(e, option));
			throw new OpenRefused(summarizeFailures(run.failures, run.tried.size));
		}
	}

	private async walk(
		start: number,
		caps: ClientCapabilities,
		signal: AbortSignal
	): Promise<PlaybackSessionResponse> {
		const run = (this.run ??= newWalkState());
		if (!this.searched) {
			try {
				await this.list();
			} catch (e) {
				if (signal.aborted) throw new StreamAbortedError();
				throw new OpenRefused(summarizeNoStreams({ failed: e }));
			}
		}
		if (signal.aborted) throw new StreamAbortedError();
		if (this.options.length === 0)
			throw new OpenRefused(summarizeNoStreams(this.search ?? { errors: [] }));

		const result = await walkStreams(this.options, run, {
			resolve: (option) => this.resolve(option, start, caps, signal),
			isAborted: () => signal.aborted,
			onAttemptFailed: () => (this.note = "That stream wouldn't play. Trying another.")
		});
		if (result.kind === 'aborted') throw new StreamAbortedError();
		if (result.kind === 'ready') return this.deliver(result.option, result.session, false);
		if (result.kind === 'caching')
			return this.waitFor(result.option, result.response, start, caps, signal);
		const failures = result.stopped ? run.failures.slice(-1) : run.failures;
		throw new OpenRefused(summarizeFailures(failures, run.tried.size));
	}

	private deliver(
		option: StreamOption,
		session: PlaybackSessionResponse,
		retried: boolean
	): PlaybackSessionResponse {
		this.current = { option, sessionId: session.session_id, retried, started: false, bad: false };
		this.option = option;
		this.sessionId = session.session_id;
		if (session.media_id) this.mediaId = session.media_id;
		this.phase = 'playing';
		this.note = null;
		this.caching = null;
		return session;
	}
}
