import type { CastAssign } from '#lib/api/cast.js';
import type {
	BookCastCharacter,
	BookCastExchange,
	BookCastLineGuess,
	BookCastUnattributedLine
} from '#lib/api/types.js';
import { speakerHue } from './castCharacter.js';
import { lineKey, type LineRef } from './castSuggest.js';

/** The open line after `from` in book order, wrapping, skipping those answered. */
export function nextOpen(lines: LineRef[], from: string | null, done: Set<string>): string | null {
	const n = lines.length;
	const at = from === null ? -1 : lines.findIndex((l) => lineKey(l) === from);
	for (let i = 1; i <= n; i++) {
		const k = lineKey(lines[(at + i + n) % n]);
		if (!done.has(k)) return k;
	}
	return null;
}

export interface AnswerOption {
	key: string;
	character_id: string | null;
	name: string;
	reason: string;
	hue: number | null;
	best: boolean;
}

/** The ranked guesses, then the narrator, numbered for the keys 1 to 9. */
export function answerOptions(
	guesses: BookCastLineGuess[],
	characters: BookCastCharacter[]
): AnswerOption[] {
	const known = new Set(characters.filter((c) => !c.narrator).map((c) => c.id));
	const ranked = guesses.filter((g) => known.has(g.character_id)).slice(0, 8);
	return [
		...ranked.map((g) => ({
			character_id: g.character_id as string | null,
			name: g.name,
			reason: g.reason,
			hue: speakerHue(g.character_id) as number | null
		})),
		{ character_id: null, name: 'Narrator', reason: 'Reads it as part of the story', hue: null }
	].map((o, i) => ({ ...o, key: String(i + 1), best: i === 0 && o.character_id !== null }));
}

export function swapExchange(ex: BookCastExchange): BookCastExchange {
	const ids = [...new Set(ex.lines.map((l) => l.character_id))];
	if (ids.length !== 2) return ex;
	const [a, b] = ids;
	return {
		...ex,
		lines: ex.lines.map((l) => ({ ...l, character_id: l.character_id === a ? b : a }))
	};
}

export function exchangeAnswers(ex: BookCastExchange): CastAssign[] {
	return ex.lines.map((l) => ({
		segment_index: l.segment_index,
		span_start: l.span_start,
		character_id: l.character_id
	}));
}

export function reopenOf(l: BookCastUnattributedLine): CastAssign {
	return {
		segment_index: l.segment_index,
		span_start: l.span_start,
		reopen: { speaker: l.speaker }
	};
}

/** A first-read speaker name no character claims, said on more than this line: one answer can take them all. */
export function sharedName(
	l: Pick<BookCastUnattributedLine, 'speaker'>,
	unattached: { speaker: string; lines: number }[]
): { speaker: string; lines: number } | null {
	const s = l.speaker?.toLowerCase();
	if (!s) return null;
	return unattached.find((u) => u.speaker.toLowerCase() === s && u.lines > 1) ?? null;
}

/** A chapter's own title when it has one ("Chapter 18", "The Ball"), else its number. */
export function chapterName(index: number, title: string | null | undefined): string {
	return title?.trim() || `Chapter ${index + 1}`;
}

export interface Scene {
	key: string;
	title: string;
	lines: BookCastUnattributedLine[];
}

// Open lines more paragraphs apart than this are read as separate scenes.
const SCENE_GAP = 12;

/** Open lines in book order, grouped so a back-and-forth stays together. */
export function scenes(lines: BookCastUnattributedLine[]): Scene[] {
	const out: Scene[] = [];
	for (const l of lines) {
		const last = out.at(-1)?.lines.at(-1);
		if (
			!last ||
			last.chapter_index !== l.chapter_index ||
			l.segment_index - last.segment_index > SCENE_GAP
		) {
			const title = chapterName(l.chapter_index, l.chapter_title);
			out.push({ key: lineKey(l), title, lines: [] });
		}
		out.at(-1)!.lines.push(l);
	}
	return out;
}

export function progress(answered: number, open: number): { total: number; pct: number } {
	const total = answered + open;
	return { total, pct: total > 0 ? Math.round((answered / total) * 100) : 0 };
}
