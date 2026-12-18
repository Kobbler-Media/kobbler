import type { BookCastCharacter } from '#lib/api/types.js';
import type { CastLineSpeaker } from '#lib/api/cast.js';
import { speakerHue } from './castCharacter.js';

export interface SpeakerOption {
	value: CastLineSpeaker;
	label: string;
	hue: number | null;
}

/** Who a line can be given to: narration and "not speech" first, then the cast by
 *  name. A query matches names and aliases; the fixed choices always stay. */
export function speakerOptions(speakers: BookCastCharacter[], query: string): SpeakerOption[] {
	const q = query.trim().toLowerCase();
	const cast = speakers
		.filter((c) => !q || [c.name, ...c.aliases].some((n) => n.toLowerCase().includes(q)))
		.sort((a, b) => a.name.localeCompare(b.name))
		.map((c) => ({ value: c.id, label: c.name, hue: speakerHue(c.id) }));
	return [
		{ value: null, label: 'Narration', hue: null },
		{ value: 'not_speech', label: 'Not speech', hue: null },
		...cast
	];
}

/** The label on the picker's button for a line's current speaker. */
export function speakerLabel(value: CastLineSpeaker, byId: Map<string, BookCastCharacter>): string {
	if (value === null || value === '') return 'Narration';
	if (value === 'not_speech') return 'Not speech';
	return byId.get(value)?.name ?? 'Unknown';
}
