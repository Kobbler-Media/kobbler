import type { LibraryTitle } from '#lib/identify/library.js';
import {
	bulkLinkMediaRootFilesToEntity,
	linkMediaRootFileToEntity,
	matchMediaRootToLibrary,
	type EpisodePlacement
} from '#lib/api/media-roots.js';
import { createEpisode, createSeason, getTvShow } from '#lib/api/tv.js';
import { isBookType, plural, type RootMediaType } from '../detail/labels.js';
import { followLiveJob } from '../detail/live.js';
import { bulkMessage, bulkOutcome } from '../detail/match.js';

/** How many of the files the server took. */
async function link(ids: string[], entityType: string, entityId: string): Promise<number> {
	if (ids.length > 1)
		return (await bulkLinkMediaRootFilesToEntity(ids, entityType, entityId)).linked;
	await linkMediaRootFileToEntity(ids[0], { entity_type: entityType, entity_id: entityId });
	return 1;
}

function said(title: string, linked: number, total: number): string {
	const done = `${title}: added ${plural(linked, 'file')}`;
	return linked === total ? done : `${done}. ${plural(total - linked, 'file')} could not be added.`;
}

/** Files join a film or book in the library, whatever the folder's own setting. */
export async function linkFiles(
	ids: string[],
	type: RootMediaType,
	to: LibraryTitle
): Promise<string> {
	const linked = await link(ids, isBookType(type) ? 'book' : 'movie', to.library_id);
	if (!linked) throw new Error('None of the files could be added.');
	return said(to.title, linked, ids.length);
}

/** The id of each wanted episode by "season|episode", making the ones the show lacks. */
async function episodeIds(
	showId: string,
	placements: EpisodePlacement[]
): Promise<Map<string, string>> {
	const seasons = new Map<number, string>();
	const ids = new Map<string, string>();
	for (const s of (await getTvShow(showId)).seasons ?? []) {
		seasons.set(s.season_sort_order, s.id);
		for (const e of s.episodes ?? [])
			ids.set(`${s.season_sort_order}|${e.episode_sort_order}`, e.id);
	}
	for (const { season, episodes } of placements) {
		const [episode] = episodes;
		const key = `${season}|${episode}`;
		if (ids.has(key)) continue;
		let seasonId = seasons.get(season);
		if (!seasonId) {
			seasonId = (
				await createSeason(showId, {
					season_identifier: String(season),
					season_sort_order: season,
					is_special: season === 0
				})
			).id;
			seasons.set(season, seasonId);
		}
		const made = await createEpisode(seasonId, {
			episode_identifier: String(episode),
			episode_sort_order: episode
		});
		ids.set(key, made.id);
	}
	return ids;
}

/** Files join a show in the library, one episode each: the server keeps only the last link of a file. */
export async function linkEpisodes(
	show: LibraryTitle,
	placements: EpisodePlacement[]
): Promise<string> {
	const ids = await episodeIds(show.library_id, placements);
	const files = new Map<string, string[]>();
	for (const p of placements) {
		const id = ids.get(`${p.season}|${p.episodes[0]}`)!;
		files.set(id, [...(files.get(id) ?? []), p.file_id]);
	}
	let linked = 0;
	let problem: unknown;
	for (const [episode, fileIds] of files) {
		try {
			linked += await link(fileIds, 'tv_episode', episode);
		} catch (e) {
			problem ??= e;
		}
	}
	if (!linked) throw problem ?? new Error('None of the files could be added.');
	return said(show.title, linked, placements.length);
}

/** Adds only the waiting files whose match is a film or show the library already has. */
export async function matchToLibrary(rootId: string): Promise<string> {
	const { job_id } = await matchMediaRootToLibrary(rootId);
	if (!job_id) return 'No waiting file matches a title in your library.';
	const j = await followLiveJob(job_id);
	if (j.status === 'failed') throw new Error(j.error ?? 'The job failed.');
	return bulkMessage(bulkOutcome(j.result));
}
