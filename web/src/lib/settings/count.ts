export const counted = (n: number, one: string, many = `${one}s`) =>
	n === 0 ? `No ${many}` : `${n} ${n === 1 ? one : many}`;

/** "A, B and 2 more": enough names to recognise the list without printing it. */
export function someOf(names: string[], shown = 2): string {
	const rest = names.length - shown;
	if (rest > 0) return `${names.slice(0, shown).join(', ')} and ${rest} more`;
	return names.join(' and ');
}
