import type { StreamOption } from '#lib/api/stream.js';
import { optionKey } from './walk.js';

/** Streams marked bad while the panel is open. Nothing is reported until it closes, so a mark can
 *  be taken back. */
export class Marks {
	private marked = $state.raw<ReadonlyMap<string, StreamOption>>(new Map());

	constructor(private report: (options: StreamOption[]) => void) {}

	get size(): number {
		return this.marked.size;
	}

	has(key: string): boolean {
		return this.marked.has(key);
	}

	toggle(option: StreamOption) {
		const key = optionKey(option);
		const next = new Map(this.marked);
		if (!next.delete(key)) next.set(key, option);
		this.marked = next;
	}

	close() {
		if (!this.marked.size) return;
		const options = [...this.marked.values()];
		this.marked = new Map();
		this.report(options);
	}
}
