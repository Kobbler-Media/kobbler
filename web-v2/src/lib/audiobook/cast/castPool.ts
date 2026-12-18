import type { BookCastPoolVoice } from '#lib/api/types.js';

const PEOPLE: Record<BookCastPoolVoice['gender'], Record<BookCastPoolVoice['age'], string>> = {
	female: { child: 'Girl', young: 'Young woman', adult: 'Woman', older: 'Older woman' },
	male: { child: 'Boy', young: 'Young man', adult: 'Man', older: 'Older man' },
	neutral: { child: 'Child', young: 'Young adult', adult: 'Adult', older: 'Older adult' }
};

export function poolLabel(
	gender: BookCastPoolVoice['gender'],
	age: BookCastPoolVoice['age']
): string {
	return PEOPLE[gender][age];
}

export function poolNote(v: Pick<BookCastPoolVoice, 'speakers' | 'has_clip'>): string {
	const who =
		v.speakers === 0
			? 'Nobody uses it yet'
			: `${v.speakers} ${v.speakers === 1 ? 'speaks' : 'speak'} with it`;
	return v.has_clip ? `${who} · voice ready` : who;
}
