import {
	bulkIgnoreMediaRootFiles,
	bulkManualResolveMediaRootFiles,
	bulkRematchMediaRootFiles,
	bulkResolveMediaRootFiles,
	resolveMediaRootFileMatch,
	type ManualCandidate
} from '#lib/api/media-roots.js';
import { followLiveJob } from '../detail/live.js';
import { bulkMessage, bulkOutcome } from '../detail/match.js';
import { plural } from '../detail/labels.js';

async function job(jobId: string): Promise<string> {
	const j = await followLiveJob(jobId);
	if (j.status === 'failed') throw new Error(j.error ?? 'The job failed.');
	return bulkMessage(bulkOutcome(j.result));
}

/** Adds files with the match each already has. */
export async function addFiles(ids: string[]): Promise<string> {
	if (!ids.length) return 'Nothing is ready to add.';
	return job((await bulkResolveMediaRootFiles(ids)).job_id);
}

/** Files become the picked title: added at once where the folder adds on its own, otherwise ready to add. */
export async function matchFiles(ids: string[], c: ManualCandidate): Promise<string> {
	if (ids.length === 1) {
		const r = await resolveMediaRootFileMatch(ids[0], c);
		return r.status === 'resolved' ? `Added ${c.title}` : `${c.title}: ready to add`;
	}
	return `${c.title}: ${await job((await bulkManualResolveMediaRootFiles(ids, c)).job_id)}`;
}

export async function skipFiles(ids: string[]): Promise<string> {
	await bulkIgnoreMediaRootFiles(ids);
	return `Skipped ${plural(ids.length, 'file')}. They stay in the folder.`;
}

export async function lookAgain(ids: string[]): Promise<string> {
	await bulkRematchMediaRootFiles(ids);
	return `Looking again at ${plural(ids.length, 'file')}`;
}
