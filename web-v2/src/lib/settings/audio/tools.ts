const plural = (n: number, one: string, many: string) =>
	`${n.toLocaleString('en')} ${n === 1 ? one : many}`;

export function queuedLine(queued: number, what: string): string {
	if (queued === 0) return 'Nothing needed it.';
	return `Queued ${plural(queued, 'book', 'books')} for ${what}.`;
}

export function kepubLine(outstanding: number): string {
	if (outstanding === 0) return 'Every synced book already has a KEPUB.';
	return `Building ${plural(outstanding, 'KEPUB', 'KEPUBs')}. Those books download again on the Kobo.`;
}

export const SWEEP_LINE =
	'Started. It runs in the background; Activity lists what it finds and fixes.';
