import type { BookCastCharacter, BookCastSuggestion, Job } from '#lib/api/types.js';

export type LineRef = { segment_index: number; span_start: number };
export type MoveTarget = { id: string } | { name: string };

export const MOST_ASKED = 120;

export function lineKey(l: LineRef): string {
	return `${l.segment_index}:${l.span_start}`;
}

export function lineRef(l: LineRef): LineRef {
	return { segment_index: l.segment_index, span_start: l.span_start };
}

export function changesSpeaker(s: BookCastSuggestion, characterId: string): boolean {
	return s.speaker !== 'unknown' && s.character_id !== characterId;
}

/** A speaking part already called `name`, by its name or an alias. */
export function existing(
	speakers: BookCastCharacter[],
	name: string
): BookCastCharacter | undefined {
	const n = name.trim().toLowerCase();
	return speakers.find((c) => [c.name, ...c.aliases].some((x) => x.toLowerCase() === n));
}

export function suggestionTarget(s: BookCastSuggestion): MoveTarget {
	return s.character_id ? { id: s.character_id } : { name: s.speaker };
}

/** Suggestions grouped by where they move to, so a new character is made once. */
export function groupByTarget(changes: BookCastSuggestion[]): BookCastSuggestion[][] {
	const groups = new Map<string, BookCastSuggestion[]>();
	for (const s of changes) {
		const k = s.character_id ?? `new:${s.speaker.toLowerCase()}`;
		groups.set(k, [...(groups.get(k) ?? []), s]);
	}
	return [...groups.values()];
}

export function suggestionsOf(job: Pick<Job, 'result'>): BookCastSuggestion[] {
	const got = job.result?.suggestions;
	return Array.isArray(got) ? (got as BookCastSuggestion[]) : [];
}

export type JobOutcome = 'waiting' | 'completed' | 'failed';

export function jobOutcome(status: string): JobOutcome {
	if (status === 'pending' || status === 'running') return 'waiting';
	return status === 'completed' ? 'completed' : 'failed';
}
