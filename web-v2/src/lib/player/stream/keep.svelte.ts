import * as streamApi from '#lib/api/stream.js';
import type { KeepState } from '#lib/api/stream.js';

const POLL_MS = 2_000;
const RUNNING: KeepState[] = ['queued', 'downloading', 'importing'];

export type KeepApi = Pick<typeof streamApi, 'keepStream' | 'getKeepStatus'>;

/** Saving a streamed file into the library, followed until it lands. */
export class Keep {
	phase = $state<'idle' | 'saving' | 'saved'>('idle');
	progress = $state(0);
	error = $state<string | null>(null);

	private api: KeepApi;
	private timer: ReturnType<typeof setTimeout> | null = null;
	private generation = 0;

	constructor(api: KeepApi = streamApi) {
		this.api = api;
	}

	get label(): string {
		if (this.phase === 'saved') return 'Saved to your library';
		if (this.phase === 'idle') return 'Keep in library';
		const pct = Math.round(this.progress * 100);
		return pct > 0 ? `Saving to library, ${pct}%` : 'Saving to library';
	}

	/** Picks up a keep already under way for this session, if there is one. */
	async follow(sessionId: string) {
		const gen = this.reset();
		try {
			const s = await this.api.getKeepStatus(sessionId);
			if (gen === this.generation && (s.state === 'done' || RUNNING.includes(s.state))) this.apply(sessionId, gen, s.state, s.progress);
		} catch {
			// Never kept: the action stays on offer.
		}
	}

	async keep(sessionId: string) {
		if (this.phase !== 'idle') return;
		const gen = this.reset();
		this.phase = 'saving';
		try {
			const r = await this.api.keepStream(sessionId);
			if (gen === this.generation) this.apply(sessionId, gen, r.state);
		} catch (e) {
			if (gen === this.generation) this.fail(e);
		}
	}

	dispose() {
		this.reset();
	}

	private reset(): number {
		this.generation++;
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
		this.phase = 'idle';
		this.progress = 0;
		this.error = null;
		return this.generation;
	}

	private apply(sessionId: string, gen: number, state: KeepState, progress?: number, error?: string) {
		if (state === 'done') {
			this.phase = 'saved';
			return;
		}
		if (!RUNNING.includes(state)) return this.fail(new Error(error ?? "Couldn't save it to your library."));
		this.phase = 'saving';
		this.progress = progress ?? this.progress;
		this.timer = setTimeout(async () => {
			try {
				const s = await this.api.getKeepStatus(sessionId);
				if (gen === this.generation) this.apply(sessionId, gen, s.state, s.progress, s.error);
			} catch (e) {
				if (gen === this.generation) this.fail(e);
			}
		}, POLL_MS);
	}

	private fail(e: unknown) {
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
		this.phase = 'idle';
		this.progress = 0;
		this.error = e instanceof Error && e.message ? e.message : "Couldn't save it to your library.";
	}
}
