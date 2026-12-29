import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioPlayer, type AudioDeps, type PlayerBook } from '#lib/state/audio.svelte.js';
import { BookCast } from './bookCast.svelte.js';
import type { CastMessage } from './messages.js';

class FakeElement extends EventTarget {
	src = '';
	currentTime = 0;
	duration = 100;
	playbackRate = 1;
	volume = 1;
	preload = '';
	error = null;
	async play() {
		this.dispatchEvent(new Event('play'));
	}
	pause() {
		// Browsers report a pause after the call returns.
		queueMicrotask(() => this.dispatchEvent(new Event('pause')));
	}
	removeAttribute() {
		this.src = '';
	}
	load() {}
}

const book = (id: string): PlayerBook => ({
	id,
	title: id,
	author: null,
	narrator: null,
	cover: null
});
const files = (id: string) => [
	{ id: `${id}-1`, duration: 100 },
	{ id: `${id}-2`, duration: 100 }
];
const chapter = (n: number, start: number, end: number) => ({
	id: `c${n}`,
	chapter_index: n,
	title: null,
	start_seconds: start,
	end_seconds: end,
	file_id: 'a-1',
	file_path: '',
	global_start_seconds: start,
	global_end_seconds: end,
	source: 'embedded'
});

let stored: Map<string, string>;

function rig() {
	const el = new FakeElement();
	const local = vi.spyOn(el, 'play');
	const saves: unknown[] = [];
	const audioDeps: AudioDeps = {
		createElement: () => el as unknown as HTMLAudioElement,
		createContext: () => null,
		streamUrl: (b, f) => `/audio/${b}/${f}`,
		getChapters: async (id) => (id === 'a' ? [chapter(0, 0, 50), chapter(1, 50, 100)] : []),
		getPosition: async () => null,
		savePosition: async (_, body) => void saves.push(body)
	};
	const player = new AudioPlayer(audioDeps);
	const sent: CastMessage[] = [];
	let clock = 0;
	let tokens = 0;
	const deps = {
		player,
		cast: {
			connected: true,
			deviceName: 'Study speaker' as string | null,
			request: vi.fn(async () => true),
			end: vi.fn()
		},
		send: (m: CastMessage) => void sent.push(m),
		setPlaying: vi.fn(),
		createToken: vi.fn(async () => `tok${++tokens}`),
		revoke: vi.fn(),
		leaveVideo: vi.fn(),
		tell: vi.fn(),
		origin: 'https://kob',
		store: {
			getItem: (k: string) => stored.get(k) ?? null,
			setItem: (k: string, v: string) => void stored.set(k, v),
			removeItem: (k: string) => void stored.delete(k)
		},
		now: () => clock
	};
	const cast = new BookCast(deps);
	return {
		el,
		local,
		saves,
		player,
		sent,
		deps,
		cast,
		at(bookId: string, fileIndex: number, currentTime: number, playing: boolean) {
			cast.receive({
				type: 'POSITION_UPDATE',
				payload: { currentTime, duration: 100, playing, bookId, fileIndex }
			});
		},
		pass(ms: number) {
			clock += ms;
			cast.tick();
		},
		inits: () => sent.flatMap((m) => (m.type === 'INIT_AUDIOBOOK' ? [m.payload] : []))
	};
}

async function casting(playing = true) {
	const r = rig();
	await r.player.load(book('a'), files('a'), { at: { fileId: 'a-1', seconds: 20 } });
	if (!playing) r.player.pause();
	await Promise.resolve();
	await r.cast.request();
	r.local.mockClear();
	return r;
}

beforeEach(() => (stored = new Map()));

describe('BookCast: handing a book over', () => {
	it.each([
		['a playing book plays on', true],
		['a paused book stays paused', false]
	])('%s', async (_, playing) => {
		const r = await casting(playing);
		expect(r.inits()).toHaveLength(1);
		expect(r.inits()[0]).toMatchObject({
			bookId: 'a',
			currentFileIndex: 0,
			currentTime: 20,
			token: 'tok1',
			autoplay: playing
		});
		await Promise.resolve();
		expect(r.player.playing).toBe(playing);
		expect(r.cast.active).toBe(true);
		expect(r.deps.setPlaying).not.toHaveBeenCalled();
	});

	it('does nothing when no device is picked', async () => {
		const r = rig();
		r.deps.cast.connected = false;
		r.deps.cast.request.mockResolvedValue(false);
		await r.player.load(book('a'), files('a'));
		await r.cast.request();
		expect(r.inits()).toEqual([]);
		expect(r.player.playing).toBe(true);
	});

	it('lets go of a film already on the device', async () => {
		expect((await casting()).deps.leaveVideo).toHaveBeenCalledOnce();
	});

	it('keeps playing here when the server gives no token', async () => {
		const r = rig();
		await r.player.load(book('a'), files('a'));
		r.deps.createToken.mockRejectedValue(new Error('down'));
		await r.cast.request();
		expect(r.player.playing).toBe(true);
		expect(r.cast.active).toBe(false);
		expect(r.deps.cast.end).toHaveBeenCalledOnce();
		expect(r.deps.tell).toHaveBeenCalledOnce();
	});

	it('drops a book that was closed while the token was on its way', async () => {
		const r = rig();
		await r.player.load(book('a'), files('a'));
		r.deps.createToken.mockImplementation(async () => {
			r.player.stop();
			return 'late';
		});
		await r.cast.request();
		expect(r.inits()).toEqual([]);
		expect(r.deps.revoke).toHaveBeenCalledWith('late');
		expect(r.deps.cast.end).toHaveBeenCalledOnce();
	});
});

describe('BookCast: while it plays there', () => {
	it('drives the device from the same controls', async () => {
		const r = await casting();
		r.sent.length = 0;
		r.player.pause();
		void r.player.play();
		r.player.seekGlobal(130);
		r.player.setRate(1.5);
		expect(r.deps.setPlaying.mock.calls).toEqual([[false], [true]]);
		expect(r.sent).toEqual([
			{ type: 'AUDIOBOOK_SEEK', payload: { fileIndex: 1, time: 30 } },
			{ type: 'AUDIOBOOK_RATE', payload: { rate: 1.5 } }
		]);
		expect(r.player.globalTime).toBe(130);
		expect(r.local).not.toHaveBeenCalled();
	});

	it('follows the device, into the next file too', async () => {
		const r = await casting();
		r.at('a', 0, 61, false);
		expect([r.player.time, r.player.playing]).toEqual([61, false]);
		expect(r.player.chapter?.id).toBe('c1');
		r.cast.receive({
			type: 'AUDIOBOOK_FILE_CHANGED',
			payload: { fileIndex: 1, fileId: 'a-2' }
		});
		expect(r.player.globalTime).toBe(100);
	});

	it('ignores positions of something else the device plays', async () => {
		const r = await casting();
		r.at('other', 1, 77, false);
		r.cast.receive({
			type: 'POSITION_UPDATE',
			payload: { currentTime: 900, duration: 1800, playing: false }
		});
		expect([r.player.index, r.player.time, r.player.playing]).toEqual([0, 20, true]);
	});

	it.each([
		['moves on at the book speed between reports', 2, 1000, 22],
		['stops at the end of the file', 3, 60_000, 100]
	])('%s', async (_, rate, ms, expected) => {
		const r = await casting();
		r.player.setRate(rate);
		for (let left = ms; left > 0; left -= 1000) {
			r.at('a', 0, r.player.time, true);
			r.pass(1000);
		}
		expect(r.player.time).toBe(expected);
	});

	it('stops counting when the device goes quiet', async () => {
		const r = await casting();
		for (let i = 0; i < 60; i++) r.pass(1000);
		expect(r.player.time).toBeLessThan(35);
	});

	it('does not count while paused', async () => {
		const r = await casting(false);
		r.pass(1000);
		expect(r.player.time).toBe(20);
	});

	it('sleeps at the end of the chapter', async () => {
		const r = await casting();
		r.at('a', 0, 49, true);
		r.player.setSleep('chapter');
		r.pass(1000);
		expect(r.deps.setPlaying).toHaveBeenCalledExactlyOnceWith(false);
		expect(r.player.sleep).toBe('off');
	});

	it('plays another book there when one is started', async () => {
		const r = await casting();
		await r.player.load(book('b'), files('b'));
		expect(r.inits().at(-1)).toMatchObject({ bookId: 'b', autoplay: true, token: 'tok1' });
		expect(r.local).not.toHaveBeenCalled();
	});
});

describe('BookCast: coming back', () => {
	const paused = (r: Awaited<ReturnType<typeof casting>>) => {
		expect(r.cast.active).toBe(false);
		expect(r.player.away).toBeNull();
		expect(r.player.playing).toBe(false);
		expect(r.local).not.toHaveBeenCalled();
		expect(r.deps.revoke).toHaveBeenCalledExactlyOnceWith('tok1');
		expect(stored.size).toBe(0);
	};

	it.each<[string, (r: Awaited<ReturnType<typeof casting>>) => void, number]>([
		['casting is stopped', (r) => r.cast.stop(), 1],
		['the device goes away', (r) => r.cast.connection(false, false), 0],
		['a film takes the device', (r) => r.cast.release(), 0]
	])('is paused at the place it got to when %s', async (_, end, ends) => {
		const r = await casting();
		r.at('a', 1, 40, true);
		end(r);
		paused(r);
		expect(r.el.src).toBe('/audio/a/a-2');
		expect(r.el.currentTime).toBe(40);
		expect(r.saves.at(-1)).toMatchObject({ file_id: 'a-2', position_seconds: 40 });
		expect(r.deps.cast.end).toHaveBeenCalledTimes(ends);
	});

	it('says so when the device cannot play audiobooks, and stays paused', async () => {
		const r = await casting();
		r.cast.receive({ type: 'UNSUPPORTED', payload: { type: 'INIT_AUDIOBOOK' } });
		paused(r);
		expect(r.deps.tell).toHaveBeenCalledWith("Study speaker can't play audiobooks");
		expect(r.deps.cast.end).toHaveBeenCalledOnce();
		expect(r.player.time).toBe(20);
	});

	it('is saved as finished when the book ends there', async () => {
		const r = await casting();
		r.at('a', 1, 97, true);
		r.cast.receive({ type: 'MEDIA_FINISHED' });
		paused(r);
		expect(r.saves.at(-1)).toMatchObject({ position_seconds: 100, progress_percent: 100 });
	});

	it('ends casting when the player is closed', async () => {
		const r = await casting();
		r.player.stop();
		expect(r.deps.cast.end).toHaveBeenCalledOnce();
		expect(r.player.book).toBeNull();
		expect(r.cast.active).toBe(false);
	});

	it('revokes the token the device last renewed', async () => {
		const r = await casting();
		r.cast.receive({ type: 'TOKEN_REFRESH', payload: { token: 'renewed' } });
		r.cast.stop();
		expect(r.deps.revoke).toHaveBeenCalledExactlyOnceWith('renewed');
	});
});

describe('BookCast: after a page reload', () => {
	it('picks the book up again without playing or pausing it', async () => {
		const before = await casting();
		before.at('a', 1, 40, true);

		const r = rig();
		expect(r.cast.waiting).toBe(true);
		await r.cast.connection(true, true);
		expect(r.local).not.toHaveBeenCalled();
		expect(r.deps.setPlaying).not.toHaveBeenCalled();
		expect(r.inits()).toEqual([]);
		expect(r.sent).toEqual([{ type: 'STATUS_REQUEST' }]);
		expect(r.player.globalTime).toBe(140);

		r.at('a', 1, 55, true);
		expect([r.player.time, r.player.playing]).toEqual([55, true]);
		r.cast.stop();
		expect(r.deps.revoke).toHaveBeenCalledWith('tok1');
	});

	it('stays quiet when the device leaves while the book loads', async () => {
		await casting();
		const r = rig();
		const back = r.cast.connection(true, true);
		await r.cast.connection(false, false);
		await back;
		expect(r.local).not.toHaveBeenCalled();
		expect(r.sent).toEqual([]);
		expect(r.cast.active).toBe(false);
	});

	it('forgets the book when the device is gone', async () => {
		await casting();
		const r = rig();
		r.cast.forget();
		expect(r.deps.revoke).toHaveBeenCalledWith('tok1');
		expect(r.cast.waiting).toBe(false);
		await r.cast.connection(true, true);
		expect(r.player.book).toBeNull();
	});

	it('leaves a device alone that this page did not cast a book to', async () => {
		const r = rig();
		await r.cast.connection(true, true);
		expect(r.sent).toEqual([]);
		expect(r.cast.active).toBe(false);
	});
});
