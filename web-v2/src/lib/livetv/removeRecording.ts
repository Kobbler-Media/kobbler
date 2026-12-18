import { deleteIptvRecording, deleteLivetvRecording, stopLivetvRecording } from '#lib/api/index.js';
import type { RecRow } from './recordings.js';

export interface RemoveCopy {
	title: string;
	message: string;
	confirmLabel: string;
	done: string;
}

export function removeCopy(r: RecRow): RemoveCopy {
	if (r.status === 'recording' && r.source === 'tuner')
		return {
			title: 'Stop recording?',
			message: `Stop recording ${r.title}? What is already on disk is kept.`,
			confirmLabel: 'Stop recording',
			done: 'Recording stopped'
		};
	if (r.status === 'scheduled')
		return {
			title: 'Cancel this recording?',
			message: `${r.title} on ${r.channel} won't be recorded.`,
			confirmLabel: 'Cancel recording',
			done: 'Recording cancelled'
		};
	return {
		title: `Delete ${r.title}?`,
		message: "The recording and its files are deleted. This can't be undone.",
		confirmLabel: 'Delete recording',
		done: 'Recording deleted'
	};
}

export async function removeRecording(r: RecRow): Promise<void> {
	if (r.source === 'iptv') return deleteIptvRecording(r.id);
	if (r.status === 'recording') {
		await stopLivetvRecording(r.id);
		return;
	}
	return deleteLivetvRecording(r.id);
}
