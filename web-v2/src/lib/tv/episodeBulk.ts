import type { BulkEpisodeAction, BulkEpisodeResult, TvEpisode } from '#lib/api/types.js';
import { formatBytes } from '#lib/media/format.js';
import { isActivelyWanted } from '#lib/media/status.js';

type Ep = Pick<TvEpisode, 'is_in_library' | 'want_status' | 'watched' | 'file'>;

export interface Tally {
	count: number;
	onDisk: number;
	bytes: number;
	/** Not on disk and nobody is looking: what Want would add. */
	missing: number;
	/** Being looked for, including searches that found nothing yet: what Unwant would stop. */
	wanted: number;
	watched: number;
}

export const plural = (n: number, one: string, many = one + 's') =>
	`${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

const isWanted = (e: Ep) => !e.is_in_library && isActivelyWanted(e.want_status);

export function tally(eps: Ep[]): Tally {
	const t: Tally = { count: eps.length, onDisk: 0, bytes: 0, missing: 0, wanted: 0, watched: 0 };
	for (const e of eps) {
		if (e.is_in_library) {
			t.onDisk++;
			t.bytes += e.file?.file_size ?? 0;
		} else if (isWanted(e)) t.wanted++;
		else if (e.want_status !== 'ingesting') t.missing++;
		if (e.watched) t.watched++;
	}
	return t;
}

export function selectionText(
	t: Tally,
	where: string,
	episode = 'episode'
): { count: string; detail: string } {
	const disk = t.onDisk
		? `${plural(t.onDisk, 'file')} on disk, ${formatBytes(t.bytes)}`
		: 'none on disk';
	return { count: plural(t.count, episode), detail: `${where} · ${disk}` };
}

/** Want leads the bar when the selection has gaps to fill; otherwise Mark watched does. */
export function wantFirst(t: Tally): boolean {
	return t.missing > 0;
}

type Names = { show: string; episode: string };
const TV_NAMES: Names = { show: 'show', episode: 'episode' };

export function deleteConfirm(
	kind: 'delete_files' | 'delete_episodes',
	t: Tally,
	where: string,
	title: string,
	{ show, episode }: Names = TV_NAMES
) {
	if (kind === 'delete_files')
		return {
			title: `Delete ${plural(t.onDisk, 'file')} from ${where}?`,
			message: `This frees ${formatBytes(t.bytes)}. The ${episode}s stay in the ${show} as missing, so you can want them again later.`,
			confirmLabel: `Delete ${plural(t.onDisk, 'file')}`
		};
	const files = t.onDisk
		? `Their ${plural(t.onDisk, 'file')} (${formatBytes(t.bytes)}) are deleted too.`
		: 'None of them have files.';
	return {
		title: `Remove ${plural(t.count, episode)} from ${title}?`,
		message: `Use this for ${episode}s that don't belong to this ${show}. ${files} This can't be undone.`,
		confirmLabel: `Remove ${plural(t.count, episode)}`
	};
}

export function bulkDone(
	action: BulkEpisodeAction,
	r: BulkEpisodeResult,
	episode = 'episode'
): string {
	const n = r.episodes_affected;
	if (!n && !r.files_deleted) return 'Nothing needed changing';
	const eps = plural(n, episode);
	switch (action) {
		case 'mark_watched':
			return `Marked ${eps} watched`;
		case 'mark_unwatched':
			return `Marked ${eps} unwatched`;
		case 'want':
			return `Wanted ${eps}. Searching now.`;
		case 'unwant':
			return `Stopped looking for ${eps}.${r.auto_want_disabled ? ' Auto-want is now off so they stay unwanted.' : ''}`;
		case 'delete_files':
			return `Deleted ${plural(r.files_deleted, 'file')}`;
		case 'delete_episodes':
			return `Removed ${eps}${r.files_deleted ? ` and ${plural(r.files_deleted, 'file')}` : ''}`;
	}
}
