import type { BookCastCharacter, BookCastText } from '#lib/api/types.js';
import { speakerHue } from './castCharacter.js';
import { lineKey } from './castSuggest.js';

export type TextLine = BookCastText['lines'][number];

/** No speaker yet, and nobody has decided it is narration or not said aloud. */
export function isOpen(l: Pick<TextLine, 'character_id' | 'not_speech' | 'source'>): boolean {
	return l.character_id === null && !l.not_speech && l.source !== 'user';
}

/** Who says a line, as a key: a character's id, or 'open', 'narration' or 'not_speech'. */
export function sayer(l: TextLine, byId: Map<string, BookCastCharacter>): string {
	if (l.not_speech) return 'not_speech';
	if (l.character_id === null) return isOpen(l) ? 'open' : 'narration';
	return byId.get(l.character_id)?.narrator ? 'narration' : l.character_id;
}

/** The first paragraph of each page, filling pages to about `budget` characters. */
export function pageBreaks(paragraphs: { text: string }[], budget = 3200): number[] {
	const out: number[] = [];
	let size = 0;
	paragraphs.forEach((p, i) => {
		if (i === 0 || size + p.text.length > budget) {
			out.push(i);
			size = 0;
		}
		size += p.text.length;
	});
	return out;
}

export interface Label {
	key: string;
	name: string;
	hue: number | null;
}

export function labelOf(key: string, byId: Map<string, BookCastCharacter>): Label {
	if (key === 'open') return { key, name: 'Who?', hue: null };
	if (key === 'narration') return { key, name: 'Narrator', hue: null };
	if (key === 'not_speech') return { key, name: 'Not aloud', hue: null };
	return { key, name: byId.get(key)?.name ?? 'Someone removed', hue: speakerHue(key) };
}

export function paraLabels(lines: TextLine[], byId: Map<string, BookCastCharacter>): Label[] {
	return [...new Set(lines.map((l) => sayer(l, byId)))].map((k) => labelOf(k, byId));
}

export function legend(
	lines: TextLine[],
	byId: Map<string, BookCastCharacter>
): { speakers: { id: string; name: string; hue: number; count: number }[]; open: number } {
	const counts = new Map<string, number>();
	let open = 0;
	for (const l of lines) {
		const k = sayer(l, byId);
		if (k === 'open') open++;
		else if (k !== 'narration' && k !== 'not_speech') counts.set(k, (counts.get(k) ?? 0) + 1);
	}
	const speakers = [...counts]
		.map(([id, count]) => ({
			id,
			name: byId.get(id)?.name ?? 'Someone removed',
			hue: speakerHue(id),
			count
		}))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
	return { speakers, open };
}

/** After answering one line of a back-and-forth: the open lines straight after it, each in
 *  the next paragraph, alternating between the other person talking and the one picked. */
export function alternation(
	lines: TextLine[],
	at: string,
	picked: string | null
): { segment_index: number; span_start: number; character_id: string }[] {
	const i = lines.findIndex((l) => lineKey(l) === at);
	if (i < 0 || picked === null) return [];
	const other = (l: TextLine) => l.character_id !== null && l.character_id !== picked;
	// The other person talking: whoever spoke last before the line, else whoever speaks next after it.
	const partner = (lines.slice(0, i).reverse().find(other) ?? lines.slice(i + 1).find(other))
		?.character_id;
	if (!partner) return [];
	const out: { segment_index: number; span_start: number; character_id: string }[] = [];
	let prev = lines[i];
	for (const l of lines.slice(i + 1)) {
		if (!isOpen(l) || l.segment_index !== prev.segment_index + 1) break;
		out.push({
			segment_index: l.segment_index,
			span_start: l.span_start,
			character_id: out.length % 2 === 0 ? partner : picked
		});
		prev = l;
	}
	return out;
}
