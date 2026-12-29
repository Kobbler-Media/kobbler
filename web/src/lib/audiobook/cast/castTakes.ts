import type { BookCastTake, BookCastVoice } from '#lib/api/types.js';
import type { CastTakeRequest } from '#lib/api/cast.js';

export const SEEDS = 4;

export interface Take {
	seed: number;
	url: string | null;
	error: string | null;
}

export function freshTakes(n = SEEDS, random = Math.random): Take[] {
	return Array.from({ length: n }, () => ({
		seed: Math.floor(random() * 2_147_483_647),
		url: null,
		error: null
	}));
}

export function takeRequest(line: BookCastTake, seed: number, withCue: boolean): CastTakeRequest {
	return {
		segment_index: line.segment_index,
		span_start: line.span_start,
		seed,
		with_cue: withCue
	};
}

/** A take approves its own seed on its line; no take approves the voice as it is. */
export function approval(
	take: Take | null,
	line: BookCastTake | null,
	withCue: boolean
): Partial<CastTakeRequest> {
	return take && line ? takeRequest(line, take.seed, withCue) : {};
}

/** A voice read from its own design, rather than from one of the owner's presets. */
export function isDesigned(v: BookCastVoice): boolean {
	return v.preset_id !== null && v.preset_id === v.design_preset_id;
}

export function voiceTitle(v: BookCastVoice): string {
	return v.from_chapter === 0 ? 'Voice' : `Voice from chapter ${v.from_chapter + 1}`;
}
