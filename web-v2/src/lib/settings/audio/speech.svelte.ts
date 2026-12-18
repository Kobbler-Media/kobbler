import { createFaPlayback, type FaEvent, type FaPlayback, errorText } from '@koblibs/ui';

/** One test read at a time: starting another stops the last, stopping aborts the fetch. */
export class SpeechTest {
	fa = $state<FaPlayback | null>(null);
	loading = $state(false);
	error = $state('');
	#abort: AbortController | null = null;

	get playing(): boolean {
		return this.fa?.state === 'playing' || this.fa?.state === 'paused';
	}

	get busy(): boolean {
		return this.loading || this.playing;
	}

	async play(
		text: string,
		open: (signal: AbortSignal) => Promise<AsyncIterable<FaEvent>>
	): Promise<void> {
		this.stop();
		const ac = new AbortController();
		this.#abort = ac;
		this.loading = true;
		try {
			const events = await open(ac.signal);
			const fa = createFaPlayback({
				events,
				text,
				abortController: ac,
				onError: (m) => (this.error = m)
			});
			this.fa = fa;
			this.loading = false;
			await fa.start();
		} catch (e) {
			if (ac.signal.aborted) return;
			this.error = errorText(e, 'Could not play the sample.');
		} finally {
			if (this.#abort === ac) this.loading = false;
		}
	}

	stop(): void {
		this.#abort?.abort();
		this.#abort = null;
		this.fa?.stop();
		this.fa = null;
		this.loading = false;
		this.error = '';
	}
}

/** A finished sample as a one-paragraph event stream, so the same player drives
 *  the voice-design preview, which has no streaming endpoint. */
export async function* blobEvents(
	blob: Blob,
	text: string,
	speed: number
): AsyncGenerator<FaEvent> {
	yield {
		type: 'paragraph',
		paragraphIndex: 0,
		wordOffset: 0,
		audioOffsetMs: 0,
		sampleRate: 0,
		text,
		speed
	};
	yield {
		type: 'audio',
		paragraphIndex: 0,
		format: 'mp3',
		pcm: new Uint8Array(await blob.arrayBuffer()),
		sampleRate: 0
	};
	yield { type: 'done' };
}
