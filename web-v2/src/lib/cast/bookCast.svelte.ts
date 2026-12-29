import type { AudioPlayer, AwayOutput, PlayerBook, PlayerFile } from '#lib/state/audio.svelte.js';
import { bookPayload } from './bookPayload.js';
import type { CastMessage, PlaceInBook } from './messages.js';

export interface BookCastDeps {
	player: AudioPlayer;
	cast: {
		readonly connected: boolean;
		readonly deviceName: string | null;
		request: () => Promise<boolean>;
		end: () => void;
	};
	send: (msg: CastMessage) => void;
	setPlaying: (on: boolean) => void;
	createToken: () => Promise<string>;
	revoke: (token: string) => void;
	leaveVideo: () => void;
	tell: (message: string, error?: unknown) => void;
	origin: string;
	store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
	now: () => number;
}

interface Stored {
	token: string;
	book: PlayerBook;
	files: PlayerFile[];
	index: number;
	time: number;
}

const KEY = 'kobbler-casting-book';
/** The receiver reports every 5 s; past this it is gone, not late. */
const QUIET_MS = 12_000;

/** Plays the audiobook player's book on a receiver. The player stays the one in charge: its
 *  controls reach the receiver through `away`, and it shows where the receiver is. */
export class BookCast {
	private held = $state.raw<{ bookId: string; token: string } | null>(null);
	private starting = false;
	private joining = false;
	private heardAt = 0;
	private countedAt = 0;
	private counting: ReturnType<typeof setInterval> | null = null;

	constructor(private deps: BookCastDeps) {}

	get active(): boolean {
		return this.held !== null;
	}

	/** A book was playing there before this page was reloaded. */
	get waiting(): boolean {
		return !this.held && this.stored() !== null;
	}

	async request() {
		const { cast, player } = this.deps;
		if (!player.book || this.held || this.starting) return;
		this.starting = true;
		try {
			if (cast.connected || (await cast.request())) await this.start();
		} finally {
			this.starting = false;
		}
	}

	private async start() {
		const { cast, player } = this.deps;
		let token: string;
		try {
			token = await this.deps.createToken();
		} catch (e) {
			cast.end();
			this.deps.tell('Could not start casting', e);
			return;
		}
		if (!player.book || !cast.connected) {
			this.deps.revoke(token);
			cast.end();
			return;
		}
		this.deps.leaveVideo();
		const playing = player.playing;
		player.pause();
		player.away = this.output;
		this.open(token, playing);
	}

	private open(token: string, autoplay: boolean) {
		const { player, origin } = this.deps;
		const book = player.book;
		if (!book) return;
		this.held = { bookId: book.id, token };
		player.playing = autoplay;
		this.heard();
		this.count();
		this.deps.send({
			type: 'INIT_AUDIOBOOK',
			payload: bookPayload(
				{
					book,
					files: player.files,
					index: player.index,
					time: player.time,
					rate: player.rate,
					total: player.total,
					visibleChapters: player.visibleChapters
				},
				{ baseUrl: origin, token, autoplay }
			)
		});
		this.remember();
	}

	private output: AwayOutput = {
		play: () => {
			if (!this.held || this.joining) return;
			if (!this.holdsLoaded()) return this.open(this.held.token, true);
			this.deps.player.playing = true;
			this.heard();
			this.deps.setPlaying(true);
		},
		pause: () => {
			this.deps.player.playing = false;
			this.deps.setPlaying(false);
			this.remember();
		},
		seek: (index, seconds) => {
			this.place(index, seconds);
			if (this.holdsLoaded())
				this.deps.send({ type: 'AUDIOBOOK_SEEK', payload: { fileIndex: index, time: seconds } });
		},
		setRate: (rate) => this.deps.send({ type: 'AUDIOBOOK_RATE', payload: { rate } }),
		stop: () => this.stop()
	};

	receive(msg: CastMessage) {
		if (!this.held || this.joining) return;
		const { player, cast } = this.deps;
		switch (msg.type) {
			case 'POSITION_UPDATE':
			case 'STATUS_RESPONSE':
				return this.follow(msg.payload);
			case 'AUDIOBOOK_FILE_CHANGED':
				if (this.holdsLoaded()) this.place(msg.payload.fileIndex, 0);
				return;
			case 'TOKEN_REFRESH':
				this.held = { ...this.held, token: msg.payload.token };
				return this.remember();
			case 'MEDIA_FINISHED':
				if (this.holdsLoaded()) player.time = player.file?.duration || player.time;
				return this.stop();
			case 'UNSUPPORTED': {
				if (msg.payload.type !== 'INIT_AUDIOBOOK') return;
				const device = cast.deviceName ?? 'This device';
				this.stop();
				return this.deps.tell(`${device} can't play audiobooks`);
			}
		}
	}

	/** Counts on between reports, so the clock moves and a chapter's end is not missed. */
	tick() {
		const { player } = this.deps;
		const now = this.deps.now();
		const seconds = (now - this.countedAt) / 1000;
		this.countedAt = now;
		if (!player.playing || !this.holdsLoaded() || now - this.heardAt > QUIET_MS) return;
		const chapter = player.chapter;
		player.time = Math.min(player.time + seconds * player.rate, player.file?.duration || Infinity);
		if (player.sleep === 'chapter' && chapter && player.time >= chapter.end_seconds - 0.5) {
			player.pause();
			player.setSleep('off');
		}
	}

	async connection(connected: boolean, resumed: boolean) {
		if (!connected) return this.release();
		const saved = this.stored();
		const { player } = this.deps;
		if (!resumed || !saved || this.held || player.book) return;
		const held = { bookId: saved.book.id, token: saved.token };
		this.held = held;
		this.joining = true;
		player.away = this.output;
		await player.load(saved.book, saved.files, {
			at: { fileId: saved.files[saved.index].id, seconds: saved.time }
		});
		this.joining = false;
		if (this.held !== held) return;
		this.heard();
		this.count();
		this.deps.send({ type: 'STATUS_REQUEST' });
	}

	stop() {
		if (!this.held) return;
		this.deps.cast.end();
		this.release();
	}

	/** The receiver is no longer ours: the book is back here, paused. */
	release() {
		if (!this.held) return;
		this.deps.revoke(this.held.token);
		this.held = null;
		if (this.counting) clearInterval(this.counting);
		this.counting = null;
		this.deps.store.removeItem(KEY);
		this.deps.player.takeBack();
	}

	/** The receiver from before a reload did not come back. */
	forget() {
		const saved = this.stored();
		if (this.held || !saved) return;
		this.deps.revoke(saved.token);
		this.deps.store.removeItem(KEY);
	}

	private follow(at: PlaceInBook & { currentTime: number; playing: boolean }) {
		if (at.bookId !== this.held?.bookId || !this.holdsLoaded()) return;
		this.deps.player.playing = at.playing;
		this.place(at.fileIndex ?? this.deps.player.index, at.currentTime);
	}

	private place(index: number, seconds: number) {
		this.deps.player.index = index;
		this.deps.player.time = seconds;
		this.heard();
		this.remember();
	}

	/** False while another book loads in the player: the receiver still plays the one before. */
	private holdsLoaded(): boolean {
		return !!this.held && this.held.bookId === this.deps.player.book?.id;
	}

	private count() {
		this.counting ??= setInterval(() => this.tick(), 1000);
	}

	private heard() {
		this.heardAt = this.countedAt = this.deps.now();
	}

	private remember() {
		const { player, store } = this.deps;
		if (!this.held || !this.holdsLoaded() || !player.book) return;
		const { book, files, index, time } = player;
		const now: Stored = { token: this.held.token, book, files, index, time };
		try {
			store.setItem(KEY, JSON.stringify(now));
		} catch {
			// Private mode: a reload just loses the player.
		}
	}

	private stored(): Stored | null {
		try {
			return JSON.parse(this.deps.store.getItem(KEY) ?? 'null') as Stored | null;
		} catch {
			return null;
		}
	}
}
