import type { StorageUsage } from '#lib/api/types.js';
import { dayTag, formatBytes, joinMeta } from '#lib/media/format.js';

type Used = StorageUsage & { created_at: string; year?: number | null };
type Verb = 'Watched' | 'Read' | 'Played';

const NEVER: Record<Verb, string> = {
	Watched: 'Never watched',
	Read: 'Never read',
	Played: 'Never played'
};

function shortDate(iso: string, now: Date): string {
	const d = new Date(iso);
	return d.toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'short',
		...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' })
	});
}

const size = (x: StorageUsage) => formatBytes(x.size_bytes) || '0 B';
const last = (x: StorageUsage, verb: Verb, now: Date) =>
	x.last_watched ? `${verb} ${shortDate(x.last_watched, now)}` : NEVER[verb];

/** What a card says while the list is in this order: the thing it's ordered by. */
export function sortMeta(
	x: Used,
	sort: string,
	verb: Verb = 'Watched',
	now = new Date()
): string | undefined {
	const says = (key: string): string | null | undefined => {
		switch (key.replace(/_(asc|desc)$/, '')) {
			case 'created_at':
				return `Added ${dayTag(x.created_at, now)}`;
			case 'size':
				return x.size_bytes == null ? 'No files' : size(x);
			case 'watched':
				return x.size_bytes == null ? 'No files' : last(x, verb, now);
			case 'file_date':
				return x.size_bytes == null ? 'No files' : x.file_date && shortDate(x.file_date, now);
		}
	};
	const said = new Set(sort.split(',').map(says).filter(Boolean));
	if (!said.size) return undefined;
	return joinMeta(...said, sort.includes('year') && x.year);
}

/** What helps someone decide what to delete: how big it is and when it was last used. */
export function keepOrDelete(x: Used, verb: Verb = 'Watched', now = new Date()): string {
	return x.size_bytes == null ? 'No files' : joinMeta(size(x), last(x, verb, now));
}

/** "48 GB" for a selection, or nothing when none of it is on disk. */
export function totalSize(items: StorageUsage[]): string | undefined {
	return formatBytes(items.reduce((n, x) => n + (x.size_bytes ?? 0), 0)) || undefined;
}
