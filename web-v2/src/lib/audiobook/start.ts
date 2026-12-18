import type { AudioPosition, AudioTrackFile } from '#lib/api/audiobooks.js';
import type { Book } from '#lib/api/types.js';
import type { PlayerBook, PlayerFile } from '#lib/state/audio.svelte.js';
import { formatLeft } from '#lib/media/format.js';
import { fileOffsets, totalOf } from './timeline.js';

export function playerBook(b: Book): PlayerBook {
	return {
		id: b.id,
		title: b.title,
		author: b.authors.map((a) => a.name).join(', ') || null,
		narrator: b.narrator ?? null,
		cover: b.cover_url
	};
}

/** The playable tracks in play order. */
export function playerFiles(files: AudioTrackFile[]): PlayerFile[] {
	return files
		.filter((f) => f.available)
		.sort((a, b) => a.file_index - b.file_index)
		.map((f) => ({
			id: f.id,
			duration: f.duration_seconds ?? 0,
			lufs: f.lufs,
			downmix_peak_db: f.downmix_peak_db,
			intro_end_seconds: f.intro_end_seconds,
			outro_start_seconds: f.outro_start_seconds
		}));
}

/** Where a saved position sits in the whole book. Null when there is nothing
 *  worth resuming: never started, under a minute in, or finished. */
export function resumeState(
	position: AudioPosition | null,
	files: PlayerFile[]
): { global: number; left: string; percent: number } | null {
	if (!position) return null;
	const durations = files.map((f) => f.duration);
	const i = files.findIndex((f) => f.id === position.file_id);
	if (i < 0) return null;
	const total = totalOf(durations);
	const global = (fileOffsets(durations)[i] ?? 0) + position.position_seconds;
	if (global < 60 || (total > 0 && total - global < 30)) return null;
	return {
		global,
		left: total > 0 ? formatLeft(total - global) : '',
		percent: total > 0 ? Math.min(100, (global / total) * 100) : position.progress_percent
	};
}

/** The moment a link points at (`?file=&t=`, seconds into that file), as a
 *  transcript search hit carries it. Without a file it is the first one. */
export function linkedMoment(
	params: Pick<URLSearchParams, 'get'>,
	files: Pick<PlayerFile, 'id'>[]
): { fileId: string; seconds: number } | null {
	const t = params.get('t');
	const seconds = t ? Number(t) : NaN;
	if (!Number.isFinite(seconds) || seconds < 0) return null;
	const fileId = params.get('file') ?? files[0]?.id;
	return fileId && files.some((f) => f.id === fileId) ? { fileId, seconds } : null;
}
