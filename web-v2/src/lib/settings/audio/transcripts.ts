import type {
	TranscriptBacklog,
	TranscriptBacklogTotals,
	TranscriptRefreshJob
} from '#lib/api/types.js';

export function formatHours(h: number): string {
	const n = Math.round(h * 10) / 10;
	return `${n.toLocaleString('en', { maximumFractionDigits: 1 })} ${n === 1 ? 'hour' : 'hours'}`;
}

export function backlogLine(t: TranscriptBacklogTotals): string {
	if (t.books === 0) return 'None';
	return `${t.books.toLocaleString('en')} ${t.books === 1 ? 'book' : 'books'}, ${formatHours(t.hours)} of audio`;
}

export function refreshJobLine(job: TranscriptRefreshJob): string {
	const parts = [job.status === 'pending' ? 'Waiting to start' : `${job.progress ?? 0}% done`];
	if (job.result?.batches) parts.push(`batch ${job.result.batches}`);
	if (job.result?.remaining_hours !== undefined)
		parts.push(`${formatHours(job.result.remaining_hours)} left`);
	return parts.join(', ');
}

export interface RefreshAction {
	label: string;
	disabled: boolean;
	/** Why the button is off, shown as the row's help. */
	reason: string;
}

/** `mode` is the saved transcript_mode: the server refuses a run while it is off. */
export function refreshAction(b: TranscriptBacklog, mode: string): RefreshAction {
	const label = b.outdated.files > 0 ? 'Re-transcribe outdated' : 'Transcribe missing';
	if (mode === 'off')
		return {
			label,
			disabled: true,
			reason: 'Transcription is off. Turn it on above and save first.'
		};
	if (b.outdated.files + b.missing.files === 0)
		return { label, disabled: true, reason: 'Every audiobook has an up-to-date transcript.' };
	return {
		label,
		disabled: false,
		reason:
			'Runs a day of audio per batch, each batch after the last, so a big library can take days.'
	};
}

/** The server answers 409 for "off" and for "already running"; its text names config keys. */
export function refreshErrorText(status: number, message: string): string {
	if (status === 409 && /already running/i.test(message))
		return 'A transcript run is already going.';
	if (status === 409) return 'Transcription is off. Turn it on above and save first.';
	return message;
}
