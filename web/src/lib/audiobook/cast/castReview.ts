import type { BookCastCharacter, BookCastVoice } from '#lib/api/types.js';

export interface VoiceStep {
	key: string;
	character: BookCastCharacter;
	voice: BookCastVoice | null;
	sharedWith: BookCastCharacter[];
	approved: boolean;
}

function rank(c: BookCastCharacter): number {
	if (c.narrator) return 0;
	return c.pooled ? 2 : 1;
}

/** Mirrors the server's `unapproved`: approval is per preset, so a pool sharing
 *  one preset is a single step however many speakers read with it. */
export function voiceSteps(characters: BookCastCharacter[]): VoiceStep[] {
	const ordered = characters
		.filter((c) => c.narrator || !c.generic)
		.toSorted((a, b) => rank(a) - rank(b) || b.line_count - a.line_count);
	const steps: VoiceStep[] = [];
	const pools = new Map<string, VoiceStep>();
	for (const c of ordered) {
		if (c.voices.length === 0) {
			steps.push({ key: c.id, character: c, voice: null, sharedWith: [], approved: false });
			continue;
		}
		for (const v of c.voices) {
			const pooled = c.pooled && !c.narrator && v.preset_id;
			const pool = pooled ? pools.get(v.preset_id!) : undefined;
			if (pool) {
				pool.sharedWith.push(c);
				continue;
			}
			const step: VoiceStep = {
				key: `${c.id}:${v.from_chapter}`,
				character: c,
				voice: v,
				sharedWith: [],
				approved: v.approved_at !== null && v.preset_id !== null
			};
			if (pooled) pools.set(v.preset_id!, step);
			steps.push(step);
		}
	}
	return steps;
}

export function firstOpen(steps: { approved: boolean }[], from: number): number {
	const n = steps.length;
	for (let i = 1; i <= n; i++) {
		const at = (from + i) % n;
		if (!steps[at].approved) return at;
	}
	return -1;
}

export function voiceGroup(s: VoiceStep): string {
	if (s.character.narrator) return 'Narrator';
	return s.character.pooled ? 'Minor parts' : 'Cast';
}

/** What sets this voice apart from the character's other ones, shown under the name. */
export function voiceNote(s: VoiceStep): string {
	const from =
		s.voice && s.voice.from_chapter > 0 ? `From chapter ${s.voice.from_chapter + 1}` : '';
	const pool = s.sharedWith.length > 0 ? `Shared with ${s.sharedWith.length} more` : '';
	return [from, pool].filter(Boolean).join(' · ');
}
