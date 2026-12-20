import type { FieldDef, GroupDef, SectionDef } from './fields.js';

export interface FoundSection {
	section: SectionDef;
	/** The settings to show, editable in place. Empty when the match is something only its page can do. */
	fields: FieldDef[];
}

export interface FoundGroup {
	group: GroupDef;
	sections: FoundSection[];
}

type Matches = (token: string, word: string) => boolean;

const wordsOf = (...parts: (string | undefined)[]) =>
	parts
		.filter(Boolean)
		.join(' ')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter(Boolean);

const optionLabels = (f: FieldDef) => (f.options ?? []).map((o) => o.label);

const contains: Matches = (token, word) =>
	word.startsWith(token) || (token.length >= 4 && word.includes(token));

function distance(a: string, b: string): number {
	let row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const next = [i];
		for (let j = 1; j <= b.length; j++)
			next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
		row = next;
	}
	return row[b.length];
}

const nearly: Matches = (token, word) => {
	if (token.length < 5) return contains(token, word);
	const allowed = token.length >= 8 ? 2 : 1;
	// The end of the word may not be typed yet, so compare against its start too.
	return [word, word.slice(0, token.length)].some((w) => distance(token, w) <= allowed);
};

/** One weight per kind of text, best first; 0 when some token is nowhere. */
function score(tokens: string[], texts: [weight: number, words: string[]][], matches: Matches) {
	let total = 0;
	for (const t of tokens) {
		const best = Math.max(0, ...texts.map(([w, ws]) => (ws.some((x) => matches(t, x)) ? w : 0)));
		if (!best) return 0;
		total += best;
	}
	return total / tokens.length;
}

function search(groups: GroupDef[], tokens: string[], matches: Matches): FoundGroup[] {
	const ranked = groups.map((group) => {
		const groupWords = wordsOf(group.label, ...(group.aliases ?? []));
		const sections = group.sections
			.map((section) => {
				const names = wordsOf(section.title, ...(section.aliases ?? []));
				const around: [number, string[]][] = [
					[3, names],
					[1, groupWords]
				];
				const hits = (section.fields ?? [])
					.map((field) => {
						const own: [number, string[]][] = [
							[5, wordsOf(field.label)],
							[4, wordsOf(field.key, ...(field.aliases ?? []), ...optionLabels(field))],
							[2, wordsOf(field.help)]
						];
						// A field that only matches through its section's name is no better than its neighbours.
						const named = tokens.some((t) => score([t], own, matches));
						return { field, score: named ? score(tokens, [...own, ...around], matches) : 0 };
					})
					.filter((f) => f.score > 0)
					.sort((a, b) => b.score - a.score);
				const whole = score(tokens, [...around, [2, wordsOf(section.help)]], matches);
				return {
					section,
					fields: hits.length ? hits.map((f) => f.field) : whole ? (section.fields ?? []) : [],
					score: Math.max(whole, ...hits.map((f) => f.score))
				};
			})
			.filter((s) => s.score > 0)
			.sort((a, b) => b.score - a.score);
		return { group, sections, score: sections[0]?.score ?? 0 };
	});
	return ranked.filter((g) => g.score > 0).sort((a, b) => b.score - a.score);
}

/** Settings matching every word typed, best group first. Falls back to near
 *  misses only when nothing matches, so a typo never adds noise to a good search. */
export function findSettings(groups: GroupDef[], query: string): FoundGroup[] {
	const tokens = wordsOf(query);
	if (!tokens.length) return [];
	const exact = search(groups, tokens, contains);
	return exact.length ? exact : search(groups, tokens, nearly);
}
