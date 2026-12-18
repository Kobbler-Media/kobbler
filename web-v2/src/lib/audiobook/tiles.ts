import type { Book, ReadNextItem } from '#lib/api/types.js';
import { route } from '#lib/shell/link.js';
import { formatRuntime, joinMeta } from '#lib/media/format.js';

export interface AudiobookTile {
	id: string;
	href: string;
	title: string;
	meta: string;
	cover: string | null;
	progress: number | null;
}

export function inProgress(readNext: ReadNextItem[]): ReadNextItem[] {
	return readNext.filter((r) => r.media_type === 'audiobook' && (r.progress_percent ?? 0) < 99.5);
}

export function progressById(readNext: ReadNextItem[]): Map<string, number> {
	return new Map(inProgress(readNext).map((r) => [r.media_id, r.progress_percent ?? 0]));
}

export function bookTile(b: Book, progress: Map<string, number>): AudiobookTile {
	return {
		id: b.id,
		href: route('/audiobooks/[id]', { id: b.id }),
		title: b.title,
		meta: joinMeta(
			b.authors[0]?.name,
			b.duration_seconds ? formatRuntime(Math.round(b.duration_seconds / 60)) : null
		),
		cover: b.cover_url,
		progress: progress.get(b.id) ?? null
	};
}

export function continueTile(r: ReadNextItem): AudiobookTile {
	return {
		id: r.media_id,
		href: route('/audiobooks/[id]', { id: r.media_id }),
		title: r.title,
		meta: r.subtitle || `${Math.round(r.progress_percent ?? 0)}% listened`,
		cover: r.image_url,
		progress: r.progress_percent
	};
}
