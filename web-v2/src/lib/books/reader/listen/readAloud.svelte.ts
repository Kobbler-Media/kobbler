import { createFaPlayback, parseKobblerNdjson, type FaPlayback } from '@koblibs/ui';
import { streamSpeech } from '#lib/api/settings.js';
import { speechError } from './errors.js';
import { after, wordRange, type Passage } from './words.js';

/** What read-aloud needs from the page in front of the reader. */
export interface ReadingPage {
	pageStart(): Range | null;
	read(from: Range, max: number): Passage;
	/** The start of the next section, turning to it; null at the end of the book. */
	nextSectionStart(): Promise<Range | null>;
	mark(word: Range | null): void;
	reveal(range: Range): void;
}

export type ReadAloudState = 'off' | 'starting' | 'playing' | 'paused';

export const READ_SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const SPEED_KEY = 'kobbler-tts-speed';

// About eight minutes of speech. The engine carries tone across seams inside
// one request, so bigger passages sound more like one reader; the cap keeps the
// decoded audio waiting to play to tens of megabytes.
const PASSAGE_WORDS = 1200;
// Plates, part titles and chapter ends are blank; a reader that finds no text
// for this many sections in a row stops rather than walking the book in silence.
const MAX_BLANK = 12;

function storedSpeed(): number {
	const n = Number(globalThis.localStorage?.getItem(SPEED_KEY));
	return READ_SPEEDS.includes(n) ? n : 1;
}

/** Reads the book aloud from the page on screen, lighting each word as it is spoken
 *  and turning pages to keep up. One passage plays at a time; the next starts
 *  where it ended. */
export class ReadAloud {
	state = $state<ReadAloudState>('off');
	error = $state('');
	speed = $state(storedSpeed());
	#fa = $state<FaPlayback | null>(null);
	#passage: Passage | null = null;
	#abort: AbortController | null = null;
	#run = 0;
	#ended: FaPlayback | null = null;
	#stopEffects: () => void;

	constructor(
		private page: ReadingPage,
		private bookId: string,
		private onFail: (message: string) => void
	) {
		this.#stopEffects = $effect.root(() => {
			$effect(() => {
				const fa = this.#fa;
				const i = fa?.activeWordIndex ?? -1;
				const word = i >= 0 ? this.#passage?.words[i] : undefined;
				if (word) this.page.mark(wordRange(word));
			});
			$effect(() => {
				const fa = this.#fa;
				if (!fa) return;
				if (fa.state === 'playing' && this.state === 'starting') this.state = 'playing';
				if (fa.state === 'done') void this.#finished(fa);
			});
		});
	}

	get active(): boolean {
		return this.state !== 'off';
	}

	async start(): Promise<void> {
		const from = this.page.pageStart();
		if (!from) return;
		await this.#readFrom(from, 0);
	}

	toggle(): void {
		if (this.state === 'playing') {
			this.#fa?.pause();
			this.state = 'paused';
		} else if (this.state === 'paused') {
			this.#fa?.resume();
			this.state = 'playing';
		}
	}

	setSpeed(s: number): void {
		if (s === this.speed) return;
		this.speed = s;
		globalThis.localStorage?.setItem(SPEED_KEY, String(s));
		this.restart();
	}

	/** Speed and voice are rendered by the server, so a change re-reads from the
	 *  word the voice had reached. */
	restart(): void {
		if (!this.active) return;
		const i = this.#fa?.activeWordIndex ?? -1;
		const word = i >= 0 ? this.#passage?.words[i] : this.#passage?.words[0];
		if (!word) return;
		const from = wordRange(word);
		from.collapse(true);
		void this.#readFrom(from, 0);
	}

	stop(): void {
		this.#run++;
		this.#halt();
		this.state = 'off';
		this.error = '';
		this.page.mark(null);
	}

	dispose(): void {
		this.stop();
		this.#stopEffects();
	}

	#halt(): void {
		this.#abort?.abort();
		this.#abort = null;
		this.#fa?.stop();
		this.#fa = null;
	}

	async #readFrom(from: Range | null, blanks: number): Promise<void> {
		const run = ++this.#run;
		this.#halt();
		this.state = 'starting';
		this.error = '';
		let start = from;
		let passage: Passage | null = null;
		while (start) {
			passage = this.page.read(start, PASSAGE_WORDS);
			if (passage.text) break;
			if (++blanks > MAX_BLANK) return this.#fail("There's no text to read here.");
			start = await this.page.nextSectionStart();
			if (run !== this.#run) return;
		}
		if (!start || !passage?.text) {
			this.stop();
			return;
		}
		this.#passage = passage;
		this.page.reveal(wordRange(passage.words[0]));
		const ac = new AbortController();
		this.#abort = ac;
		try {
			const body = await streamSpeech(
				passage.text,
				{ speed: this.speed, book_id: this.bookId },
				ac.signal
			);
			if (run !== this.#run) return;
			const fa = createFaPlayback({
				events: parseKobblerNdjson(body, { text: passage.text }),
				text: passage.text,
				abortController: ac,
				onError: () => (this.error = 'The voice stopped partway through. Try again in a moment.')
			});
			this.#fa = fa;
			await fa.start();
		} catch (e) {
			if (run === this.#run && !ac.signal.aborted) this.#fail(speechError(e));
		}
	}

	async #finished(fa: FaPlayback): Promise<void> {
		const passage = this.#passage;
		// A passage that produced no sound failed; every later one would fail the same way.
		if (fa !== this.#fa || fa === this.#ended || !passage) return;
		this.#ended = fa;
		if (fa.timings.ttfaMs === undefined)
			return this.#fail(this.error || 'The voice sent no audio.');
		const next = passage.last ? await this.page.nextSectionStart() : after(passage);
		if (fa !== this.#fa) return;
		if (next) await this.#readFrom(next, 0);
		else this.stop();
	}

	#fail(message: string): void {
		this.stop();
		this.onFail(message);
	}
}
