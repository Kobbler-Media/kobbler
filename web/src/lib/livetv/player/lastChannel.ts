import type { Source } from '../guide.js';

// Each device remembers its own, one pair per kind of channel: [on now, the one before].
const key = (source: Source) => `kobbler-last-channel:${source}`;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function read(source: Source, store: Store): string[] {
	try {
		const v: unknown = JSON.parse(store.getItem(key(source)) ?? '[]');
		return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

/** Call once a channel is really playing: a channel only passed over is not one to go back to. */
export function noteChannel(source: Source, id: string, store: Store = localStorage): void {
	const [on, before] = read(source, store);
	if (on === id) return;
	try {
		store.setItem(key(source), JSON.stringify([id, on ?? before].filter(Boolean)));
	} catch {
		// Private mode: there is just no last channel.
	}
}

export function lastChannel(
	source: Source,
	current: string,
	store: Store = localStorage
): string | null {
	return read(source, store).find((id) => id !== current) ?? null;
}
