const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
	const out = [...list];
	if (from < 0 || from >= out.length) return out;
	const [item] = out.splice(from, 1);
	out.splice(Math.max(0, Math.min(to, out.length)), 0, item);
	return out;
}

/** "Part 2" before "Part 10", the way a file manager lists them. */
export function byFileName<T extends { file_name: string }>(files: readonly T[]): T[] {
	return [...files].sort((a, b) => collator.compare(a.file_name, b.file_name));
}

/** Someone who saved an order chose it, so it is not offered back as a mistake. */
export function offersNameSort<T extends { id: string; file_name: string; order_manual: boolean }>(
	files: readonly T[]
): boolean {
	return files.length > 1 && !files[0].order_manual && !sameOrder(files, byFileName(files));
}

export function sameOrder(a: readonly { id: string }[], b: readonly { id: string }[]): boolean {
	return a.length === b.length && a.every((f, i) => f.id === b[i].id);
}
