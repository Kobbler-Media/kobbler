import { neighbour } from './timeshift.js';

export const PREVIEW_MS = 1500;

interface Surfable {
	id: string;
	number: number | null;
}

interface SurfDeps<T> {
	list: () => T[];
	current: () => string;
	tune: (channel: T) => void;
	/** A number was typed that no channel has. */
	unknown?: (typed: string) => void;
}

/** Channel up, down and numbers show a card first and change channel only when it is left alone. */
export class Surf<T extends Surfable> {
	target = $state.raw<T | null>(null);
	typed = $state('');
	private timer: ReturnType<typeof setTimeout> | null = null;

	constructor(private deps: SurfDeps<T>) {}

	/** The row above and below the one on the card. */
	get around(): { above: T | null; below: T | null } {
		const at = this.target?.id;
		if (!at) return { above: null, below: null };
		const list = this.deps.list();
		return { above: neighbour(list, at, -1), below: neighbour(list, at, 1) };
	}

	step(delta: number) {
		const to = neighbour(this.deps.list(), this.target?.id ?? this.deps.current(), delta);
		if (!to) return;
		this.typed = '';
		this.target = to;
		this.arm(() => this.watchNow());
	}

	digit(d: string) {
		this.typed += d;
		const typed = this.typed;
		this.target = this.numbered(typed);
		this.arm(() => {
			const to = this.numbered(typed);
			this.stay();
			if (to) this.go(to);
			else this.deps.unknown?.(typed);
		});
	}

	watchNow() {
		const to = this.target;
		this.stay();
		if (to) this.go(to);
	}

	stay() {
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
		this.target = null;
		this.typed = '';
	}

	private numbered(typed: string): T | null {
		return this.deps.list().find((c) => c.number === Number(typed)) ?? null;
	}

	private go(to: T) {
		if (to.id !== this.deps.current()) this.deps.tune(to);
	}

	private arm(fn: () => void) {
		if (this.timer) clearTimeout(this.timer);
		this.timer = setTimeout(fn, PREVIEW_MS);
	}
}
