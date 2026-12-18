import { assignCastLines, splitCastCharacter } from '#lib/api/cast.js';
import type { BookCastCharacter } from '#lib/api/types.js';
import { existing, type LineRef, type MoveTarget } from './castSuggest.js';

/** Each line to a character, or to a new character split off `from` (one already
 *  called that name takes them instead). */
export async function moveLines(
	bookId: string,
	from: string,
	speakers: BookCastCharacter[],
	lines: LineRef[],
	to: MoveTarget
): Promise<void> {
	const known = 'name' in to ? existing(speakers, to.name) : undefined;
	const id = 'id' in to ? to.id : known?.id;
	if (id) {
		await assignCastLines(
			bookId,
			lines.map((l) => ({
				segment_index: l.segment_index,
				span_start: l.span_start,
				character_id: id
			}))
		);
		return;
	}
	await splitCastCharacter(bookId, from, {
		name: (to as { name: string }).name,
		aliases: [],
		lines
	});
}
