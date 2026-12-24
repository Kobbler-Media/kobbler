import type {
	LivetvBufferState,
	LivetvGuideEntry,
	LivetvRecording,
	LivetvSession,
	LivetvWatchEventInput
} from '#lib/api/types.js';

export interface TunerDeps {
	create: (channelId: string) => Promise<LivetvSession>;
	switchTo: (sessionId: string, channelId: string) => Promise<LivetvSession>;
	destroy: (sessionId: string) => Promise<void>;
	heartbeat: (
		sessionId: string,
		body: { position_seconds: number; source: string }
	) => Promise<unknown>;
	buffer: (sessionId: string) => Promise<LivetvBufferState>;
	record: (
		sessionId: string,
		body: { mode: 'programme' | 'open_ended'; guide_id?: string }
	) => Promise<LivetvRecording>;
	stop: (recordingId: string) => Promise<LivetvRecording>;
	watchEvent: (body: LivetvWatchEventInput) => Promise<void>;
	now: () => number;
}

// Under this, a tune is channel surfing rather than watching.
const MIN_WATCH_S = 5;

const BUSY = 'tuners_busy';
const isBusy = (e: unknown) => (e as { code?: string } | null)?.code === BUSY;

const message = (e: unknown, fallback: string) =>
	e instanceof Error && e.message ? e.message : fallback;

/**
 * One tuner lease for the life of the player: tune, hop channels on the same
 * lease, keep it alive, promote its buffer to a recording, and give it back.
 */
export class TunerSession {
	session = $state<LivetvSession | null>(null);
	buffer = $state<LivetvBufferState | null>(null);
	recording = $state<LivetvRecording | null>(null);
	error = $state<string | null>(null);
	/** Every tuner is taken: the channels already on can still be joined. */
	busy = $state(false);
	switching = $state(false);
	recordBusy = $state(false);

	private channelId = '';
	private watchStartedAt = 0;
	private watchedS = 0;
	private closed = false;

	constructor(private deps: TunerDeps) {}

	/** The recording being made of this channel, here or by someone else on the same tuner. */
	get recordingId(): string | null {
		return this.recording?.id ?? this.buffer?.recording_id ?? null;
	}

	get preempted(): boolean {
		return this.buffer?.preempted === true;
	}

	async open(channelId: string): Promise<LivetvSession | null> {
		this.channelId = channelId;
		this.error = null;
		this.busy = false;
		try {
			const s = await this.deps.create(channelId);
			if (this.closed) {
				void this.deps.destroy(s.session_id).catch(() => {});
				return null;
			}
			this.begin(s);
			return s;
		} catch (e) {
			this.busy = isBusy(e);
			this.error = message(e, 'Could not get a tuner for this channel right now.');
			return null;
		}
	}

	/** Null when there is nothing to do (same channel, a switch in flight); throws when the switch fails. */
	async switchTo(channelId: string): Promise<LivetvSession | null> {
		const cur = this.session;
		if (!cur || this.switching || channelId === cur.channel_id) return null;
		this.switching = true;
		this.busy = false;
		this.flushWatch();
		try {
			const s = await this.deps.switchTo(cur.session_id, channelId);
			if (this.closed) return null;
			this.begin(s);
			return s;
		} catch (e) {
			this.busy = isBusy(e);
			throw new Error(message(e, 'Could not change channel'), { cause: e });
		} finally {
			this.switching = false;
		}
	}

	/** A fresh tune of the same channel, after the old one failed. */
	async retune(): Promise<LivetvSession | null> {
		const old = this.session;
		this.flushWatch();
		this.session = null;
		if (old) void this.deps.destroy(old.session_id).catch(() => {});
		return this.open(old?.channel_id ?? this.channelId);
	}

	played(seconds: number) {
		this.watchedS += seconds;
	}

	async beat(position: number) {
		const s = this.session;
		if (!s) return;
		try {
			await this.deps.heartbeat(s.session_id, {
				position_seconds: Math.round(position),
				source: 'web'
			});
		} catch (e) {
			// A 502 or a full house says why the tune died; anything else is a blip the next beat retries.
			if ((e as { status?: number }).status === 502 || isBusy(e)) this.died(e);
		}
	}

	async poll() {
		const s = this.session;
		if (!s) return;
		try {
			const b = await this.deps.buffer(s.session_id);
			if (this.session !== s) return;
			this.buffer = b;
			if (b.tune_error) {
				this.busy = b.tune_error_code === BUSY;
				this.error = b.tune_error;
			}
		} catch (e) {
			// Otherwise advisory: the video element's seekable range drives the timeline.
			if (this.session === s && isBusy(e)) this.died(e);
		}
	}

	private died(e: unknown) {
		this.busy = isBusy(e);
		this.error = message(e, 'The tuner stopped sending this channel.');
	}

	async record(): Promise<LivetvRecording> {
		const s = this.session;
		if (!s) throw new Error('Nothing is playing yet');
		this.recordBusy = true;
		try {
			const now = this.liveNow(s.now);
			const r = await this.deps.record(
				s.session_id,
				now ? { mode: 'programme', guide_id: now.id } : { mode: 'open_ended' }
			);
			this.recording = r;
			return r;
		} finally {
			this.recordBusy = false;
		}
	}

	/** Ends the recording of this channel, whoever began it. The tuner stays, and so does what is
	 *  already on disk. */
	async stopRecording(): Promise<void> {
		const id = this.recordingId;
		if (!id) return;
		this.recordBusy = true;
		try {
			await this.deps.stop(id);
			this.recordingChanged(id, 'completed');
		} finally {
			this.recordBusy = false;
		}
	}

	/** The lineup's guide is fresher than the session's, which is read once at tune-in. */
	setGuide(now: LivetvGuideEntry | null, next: LivetvGuideEntry | null) {
		const s = this.session;
		if (!s || (s.now?.id === now?.id && s.next?.id === next?.id)) return;
		if (s.now?.id !== now?.id) this.flushWatch();
		this.session = { ...s, now, next };
	}

	recordingChanged(id: string, status: LivetvRecording['status']) {
		const running = status === 'recording' || status === 'scheduled';
		if (this.recording?.id === id) this.recording = running ? { ...this.recording, status } : null;
		if (this.buffer?.recording_id === id && !running)
			this.buffer = { ...this.buffer, recording_id: null };
	}

	close() {
		if (this.closed) return;
		this.closed = true;
		this.flushWatch();
		const s = this.session;
		if (s) void this.deps.destroy(s.session_id).catch(() => {});
	}

	private begin(s: LivetvSession) {
		this.session = s;
		this.buffer = null;
		this.recording = null;
		this.error = null;
		this.busy = false;
		this.watchStartedAt = this.deps.now();
		this.watchedS = 0;
		void this.poll();
	}

	private liveNow(entry: LivetvGuideEntry | null): LivetvGuideEntry | null {
		return entry && Date.parse(entry.end_time) > this.deps.now() ? entry : null;
	}

	private flushWatch() {
		const s = this.session;
		if (!s || this.watchedS < MIN_WATCH_S) return;
		const body: LivetvWatchEventInput = {
			channel_id: s.channel_id,
			guide_id: s.now?.id ?? null,
			started_at: new Date(this.watchStartedAt).toISOString(),
			ended_at: new Date(this.deps.now()).toISOString(),
			watched_secs: Math.round(this.watchedS),
			programme_secs: s.now?.duration_seconds ?? null,
			source: 'live'
		};
		this.watchStartedAt = this.deps.now();
		this.watchedS = 0;
		void this.deps.watchEvent(body).catch(() => {});
	}
}
