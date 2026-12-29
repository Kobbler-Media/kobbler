import type { LivetvFollow } from '#lib/api/types.js';
import { containsWords, sameTitle } from './titles.js';

export function followsOf(follows: LivetvFollow[], title: string): LivetvFollow[] {
	return follows.filter((f) =>
		f.match === 'title' ? sameTitle(title, f.term) : containsWords(title, f.term)
	);
}
