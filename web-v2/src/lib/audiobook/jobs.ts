import type { JobEvent } from '#lib/api/types.js';

export type BookJob = 'probe' | 'silence' | 'text' | 'transcribe' | 'extract';

const KINDS: Record<string, { kind: BookJob; label: string }> = {
	audiobook_probe: { kind: 'probe', label: 'Reading the files' },
	chapter_redetect: { kind: 'silence', label: 'Finding chapters from silences' },
	chapter_detect: { kind: 'text', label: 'Finding chapters in the text' },
	audiobook_transcribe: { kind: 'transcribe', label: 'Transcribing' },
	ebook_extract: { kind: 'extract', label: 'Extracting the ebook text' }
};

type JobLike = Pick<JobEvent, 'job_type' | 'status' | 'entity_type' | 'entity_id' | 'progress'>;

function ours(e: JobLike, bookId: string) {
	return e.entity_type === 'book' && e.entity_id === bookId ? KINDS[e.job_type] : undefined;
}

/** How far a queued or running job on this book has got, from an event or the
 *  jobs list; null once it has finished or when it isn't ours. */
export function bookJobProgress(
	e: JobLike,
	bookId: string
): { kind: BookJob; percent: number | null } | null {
	const k = ours(e, bookId);
	if (!k || (e.status !== 'running' && e.status !== 'pending')) return null;
	return { kind: k.kind, percent: e.progress ?? null };
}

/** What a job event means for this book's page, or null if it isn't ours or
 *  hasn't finished. */
export function bookJobOutcome(
	e: JobEvent,
	bookId: string
): { kind: BookJob; ok: boolean; message: string } | null {
	const k = ours(e, bookId);
	if (!k) return null;
	if (e.status === 'completed') return { kind: k.kind, ok: true, message: `${k.label}: done` };
	if (e.status === 'failed')
		return { kind: k.kind, ok: false, message: e.error || `${k.label} failed` };
	return null;
}
