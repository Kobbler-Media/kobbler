import {
	bulkDeleteMediaRootFiles,
	bulkIgnoreMediaRootFiles,
	bulkManualResolveMediaRootFiles,
	bulkMoveMediaRootFiles,
	bulkRematchMediaRootFiles,
	bulkResolveMediaRootFiles,
	placeEpisodes,
	resolveMediaRootFileMatch,
	type EpisodePlacement,
	type FileFailure,
	type ManualCandidate
} from '#lib/api/media-roots.js';
import { isLibraryTitle, type LibraryTitle } from '#lib/identify/library.js';
import { followLiveJob } from '../detail/live.js';
import { bulkMessage, bulkOutcome, type BulkOutcome } from '../detail/match.js';
import { plural } from '../detail/labels.js';
import { linkFiles } from './link.js';

async function job(jobId: string): Promise<BulkOutcome> {
	const j = await followLiveJob(jobId);
	if (j.status === 'failed') throw new Error(j.error ?? 'The job failed.');
	return bulkOutcome(j.result);
}

/** Adds files with the match each already has. */
export async function addFiles(ids: string[]): Promise<string> {
	if (!ids.length) return 'Nothing is ready to add.';
	return bulkMessage(await job((await bulkResolveMediaRootFiles(ids)).job_id));
}

/** Files become the picked title: added at once where the folder adds on its own, otherwise ready to add. */
export async function matchFiles(ids: string[], c: ManualCandidate): Promise<string> {
	if (ids.length === 1) {
		const r = await resolveMediaRootFileMatch(ids[0], c);
		return r.status === 'resolved' ? `Added ${c.title}` : `${c.title}: ready to add`;
	}
	return `${c.title}: ${bulkMessage(await job((await bulkManualResolveMediaRootFiles(ids, c)).job_id))}`;
}

/** True when the folder adds on its own, so the files are in the library already. */
async function matchOnly(ids: string[], c: ManualCandidate): Promise<boolean> {
	if (ids.length === 1) return (await resolveMediaRootFileMatch(ids[0], c)).status === 'resolved';
	return (await job((await bulkManualResolveMediaRootFiles(ids, c)).job_id)).reviewed === 0;
}

/** Files become the picked title, and join the library if the folder adds on its own. */
export async function addAs(ids: string[], c: ManualCandidate, autoAdd: boolean): Promise<string> {
	if (!autoAdd) return matchFiles(ids, c);
	const added = await matchOnly(ids, c);
	return `${c.title}: ${added ? `added ${plural(ids.length, 'file')}` : await addFiles(ids)}`;
}

/** Several films at once: every file is matched first, then all join the library together if the folder adds on its own.
 *  Films already in the library take their files straight away. */
export async function addTitles(
	titles: { ids: string[]; as: ManualCandidate | LibraryTitle }[],
	autoAdd: boolean,
	ondone: (n: number) => void
): Promise<string> {
	const waiting: string[] = [];
	let failed = 0;
	let linked = 0;
	for (const [i, t] of titles.entries()) {
		try {
			if (isLibraryTitle(t.as)) {
				await linkFiles(t.ids, 'movie', t.as);
				linked++;
			} else if (!(await matchOnly(t.ids, t.as))) waiting.push(...t.ids);
		} catch {
			failed++;
		}
		ondone(i + 1);
	}
	if (autoAdd && waiting.length) await addFiles(waiting);
	const added = autoAdd ? titles.length - failed : linked;
	const ready = titles.length - failed - added;
	const ok = [
		added || autoAdd ? `Added ${plural(added, 'film')}` : '',
		ready || !(added || autoAdd) ? `${plural(ready, 'film')} ready to add` : ''
	]
		.filter(Boolean)
		.join(', ');
	return failed ? `${ok}. ${plural(failed, 'film')} could not be matched.` : ok;
}

/** Files become episodes of the show, and join the library if the folder adds on its own. */
export async function addEpisodes(
	show: ManualCandidate,
	placements: EpisodePlacement[],
	autoAdd: boolean
): Promise<string> {
	await placeEpisodes({ ...show, placements });
	const ids = placements.map((p) => p.file_id);
	return `${show.title}: ${autoAdd ? await addFiles(ids) : `${plural(ids.length, 'file')} ready to add`}`;
}

export async function skipFiles(ids: string[]): Promise<string> {
	await bulkIgnoreMediaRootFiles(ids);
	return `Ignored ${plural(ids.length, 'file')}. They stay on disk.`;
}

export async function lookAgain(ids: string[]): Promise<string> {
	await bulkRematchMediaRootFiles(ids);
	return `Looking again at ${plural(ids.length, 'file')}`;
}

function withFailures(done: string, failed: FileFailure[]): string {
	if (!failed.length) return done;
	return `${done} ${plural(failed.length, 'file')} could not be: ${failed[0].error}`;
}

export async function deleteFiles(ids: string[]): Promise<string> {
	const r = await bulkDeleteMediaRootFiles(ids);
	return withFailures(`Deleted ${plural(r.deleted, 'file')}.`, r.failed);
}

export async function moveFiles(ids: string[], directory: string): Promise<string> {
	const r = await bulkMoveMediaRootFiles(ids, directory);
	return withFailures(
		`Moved ${plural(r.moved, 'file')} to ${directory || 'the top of the media folder'}.`,
		r.failed
	);
}
