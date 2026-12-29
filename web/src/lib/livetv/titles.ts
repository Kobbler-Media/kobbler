// The server's rule (crates/core/src/programme_title.rs), so a star here means a match there.

const known = new Map<string, string>();

/** Lowercase words separated by single spaces: "Bob's" is "bobs", "S.W.A.T." is "swat". */
export function words(title: string): string {
	let out = known.get(title);
	if (out === undefined) {
		out = title
			.replace(/['’`.]/g, '')
			.replace(/&/g, ' and ')
			.toLowerCase()
			.replace(/[^\p{L}\p{N}]+/gu, ' ')
			.trim();
		// Guide cells ask on every draw; a long session must not grow this for ever.
		if (known.size > 5000) known.clear();
		known.set(title, out);
	}
	return out;
}

const key = (title: string) => words(title).replaceAll(' ', '');

export function sameTitle(a: string, b: string): boolean {
	const k = key(a);
	return !!k && k === key(b);
}

export function containsWords(title: string, term: string): boolean {
	const t = words(term);
	return !!t && ` ${words(title)} `.includes(` ${t} `);
}
