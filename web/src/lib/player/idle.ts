/**
 * Controls show on activity and hide after a quiet spell, but never while
 * something holds them (paused, a panel open, focus or the pointer on them).
 */
export interface Idle {
	poke: () => void;
	/** Away now, unless something holds them. */
	hide: () => void;
	hold: (reason: string, on: boolean) => void;
	stop: () => void;
}

export function createIdle(delayMs: number, onVisible: (visible: boolean) => void): Idle {
	const holds = new Set<string>();
	let timer: ReturnType<typeof setTimeout> | null = null;
	let visible = true;
	const set = (v: boolean) => {
		if (v !== visible) {
			visible = v;
			onVisible(v);
		}
	};
	const arm = () => {
		if (timer) clearTimeout(timer);
		timer = holds.size ? null : setTimeout(() => set(false), delayMs);
	};
	arm();
	return {
		poke() {
			set(true);
			arm();
		},
		hide() {
			if (holds.size) return;
			if (timer) clearTimeout(timer);
			timer = null;
			set(false);
		},
		hold(reason, on) {
			if (on) holds.add(reason);
			else holds.delete(reason);
			if (on) set(true);
			arm();
		},
		stop() {
			if (timer) clearTimeout(timer);
			timer = null;
		}
	};
}
