import { placeOf } from '../pip/place.js';
import type { PlayRequest } from '../request.js';
import type { StreamSource } from './source.svelte.js';

/** Carries a stream picked on a title's page into the player, once. */
export class ChosenStream {
	private held: { place: string; source: StreamSource } | null = null;

	set(req: PlayRequest, source: StreamSource) {
		this.held = { place: placeOf(req), source };
	}

	take(req: PlayRequest): StreamSource | null {
		const held = this.held;
		this.held = null;
		return held?.place === placeOf(req) ? held.source : null;
	}

	clear() {
		this.held = null;
	}
}

export const chosenStream = new ChosenStream();
