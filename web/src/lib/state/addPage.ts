/** The rows held so far with the next page after them, each row once. Lists read by position repeat
 *  some when newer rows push the rest down, and Svelte stops drawing at a repeated key. */
export function addPage<T>(have: T[], more: T[], key: (row: T) => string): T[] {
	const seen = new Set(have.map(key));
	const fresh = more.filter((row) => {
		const k = key(row);
		return !seen.has(k) && seen.add(k);
	});
	return [...have, ...fresh];
}
