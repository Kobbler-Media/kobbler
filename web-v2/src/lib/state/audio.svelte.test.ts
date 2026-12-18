import { describe, expect, it, vi } from 'vitest';
import { AudioPlayer, type AudioDeps, type PlayerBook, type PlayerFile } from './audio.svelte.js';

/** Mimics the browser rules behind fix-list #13: an element can be captured by
 *  createMediaElementSource once, ever, and a closed context plays nothing. */
class FakeContext {
	state: 'running' | 'suspended' | 'closed' = 'suspended';
	currentTime = 0;
	destination = {};
	sources = 0;
	closed = 0;
	createMediaElementSource(el: FakeElement) {
		if (el.capturedBy) throw new DOMException('already connected', 'InvalidStateError');
		el.capturedBy = this;
		this.sources++;
		return node();
	}
	createGain() {
		return { ...node(), gain: param(1) };
	}
	createDynamicsCompressor() {
		return {
			...node(),
			threshold: param(0),
			knee: param(0),
			ratio: param(1),
			attack: param(0),
			release: param(0)
		};
	}
	createAnalyser() {
		return { ...node(), fftSize: 2048, getFloatTimeDomainData: (a: Float32Array) => a.fill(0.2) };
	}
	async resume() {
		if (this.state !== 'closed') this.state = 'running';
	}
	async close() {
		this.closed++;
		this.state = 'closed';
	}
}
function node() {
	return { connect: vi.fn(), disconnect: vi.fn() };
}
function param(value: number) {
	return {
		value,
		cancelScheduledValues: vi.fn(),
		setValueAtTime: vi.fn(),
		linearRampToValueAtTime: vi.fn()
	};
}

class FakeElement extends EventTarget {
	capturedBy: FakeContext | null = null;
	error: { code: number } | null = null;
	srcSets = 0;
	#src = '';
	get src() {
		return this.#src;
	}
	set src(v: string) {
		this.#src = v;
		this.srcSets++;
		this.error = null;
	}
	currentTime = 0;
	duration = 300;
	playbackRate = 1;
	volume = 1;
	paused = true;
	ended = false;
	preload = '';
	async play() {
		this.paused = false;
		this.dispatchEvent(new Event('play'));
	}
	pause() {
		this.paused = true;
		this.dispatchEvent(new Event('pause'));
	}
}

function rig() {
	const el = new FakeElement();
	const contexts: FakeContext[] = [];
	const saves: { bookId: string; body: unknown; keepalive: boolean }[] = [];
	const deps: AudioDeps = {
		createElement: () => el as unknown as HTMLAudioElement,
		createContext: () => {
			const c = new FakeContext();
			contexts.push(c);
			return c as unknown as AudioContext;
		},
		streamUrl: (b, f) => `/audio/${b}/${f}`,
		getChapters: async () => [],
		getPosition: async () => null,
		savePosition: async (bookId, body, keepalive) => {
			saves.push({ bookId, body, keepalive });
		}
	};
	return { el, contexts, saves, player: new AudioPlayer(deps) };
}

const book = (id: string): PlayerBook => ({
	id,
	title: id,
	author: null,
	narrator: null,
	cover: null
});
const files = (id: string): PlayerFile[] => [{ id: id + '-f1', duration: 300 }];

describe('AudioPlayer: a second audiobook in the same tab (#13)', () => {
	it('keeps one audio graph per element and never closes it', async () => {
		const { el, contexts, player } = rig();
		player.prefs.skipSilence = true;
		await player.load(book('a'), files('a'));
		player.stop();
		await player.load(book('b'), files('b'));

		expect(el.src).toBe('/audio/b/b-f1');
		expect(contexts).toHaveLength(1);
		expect(contexts[0].sources).toBe(1);
		expect(contexts[0].closed).toBe(0);
		expect(contexts[0].state).toBe('running');
		expect(el.capturedBy).toBe(contexts[0]);
		expect(player.error).toBeNull();
		expect(player.playing).toBe(true);
	});

	it('switching books without stopping first keeps the same graph', async () => {
		const { contexts, player } = rig();
		await player.load(book('a'), files('a'));
		await player.load(book('b'), files('b'));
		await player.load(book('c'), files('c'));
		expect(contexts).toHaveLength(1);
		expect(contexts[0].closed).toBe(0);
		expect(player.book?.id).toBe('c');
	});
});

describe('AudioPlayer: a stream that failed', () => {
	it('play reloads the file where it broke off, since an errored element never plays again', async () => {
		const { el, player } = rig();
		await player.load(book('a'), files('a'));
		el.currentTime = 120;
		el.dispatchEvent(new Event('timeupdate'));
		el.error = { code: 2 };
		el.dispatchEvent(new Event('error'));
		expect(player.error).toBe("This file couldn't be played.");
		const loads = el.srcSets;
		await player.play();
		expect(el.srcSets).toBe(loads + 1);
		expect(el.currentTime).toBe(120);
		expect(player.error).toBeNull();
		expect(player.playing).toBe(true);
	});
});

describe('AudioPlayer: progress saving (#19)', () => {
	it('flushes the position with keepalive on pagehide', async () => {
		const { el, saves, player } = rig();
		await player.load(book('a'), files('a'));
		el.currentTime = 90;
		el.dispatchEvent(new Event('timeupdate'));
		player.flush(true);
		expect(saves.at(-1)).toEqual({
			bookId: 'a',
			body: { file_id: 'a-f1', position_seconds: 90, progress_percent: 30 },
			keepalive: true
		});
	});

	it('does not save again when the position has not moved', async () => {
		const { el, saves, player } = rig();
		await player.load(book('a'), files('a'));
		el.currentTime = 50;
		el.dispatchEvent(new Event('timeupdate'));
		player.pause();
		const n = saves.length;
		player.flush(false);
		player.flush(true);
		expect(saves.length).toBe(n);
	});

	it('resumes at the saved position on the saved file', async () => {
		const r = rig();
		r.player = new AudioPlayer({
			...(r.player as unknown as { deps: AudioDeps }).deps,
			getPosition: async () => ({ file_id: 'a-f2', position_seconds: 40, progress_percent: 0 })
		});
		await r.player.load(book('a'), [
			{ id: 'a-f1', duration: 100 },
			{ id: 'a-f2', duration: 100 }
		]);
		expect(r.el.src).toBe('/audio/a/a-f2');
		expect(r.el.currentTime).toBe(40);
		expect(r.player.globalTime).toBe(140);
	});
});
