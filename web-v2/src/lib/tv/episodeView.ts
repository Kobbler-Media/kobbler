import type { DiscoverEpisode } from '#lib/api/index.js';
import type { TvEpisode, TvSeason } from '#lib/api/types.js';
import { copyLine, fileQuality } from '#lib/media/copy.js';
import { formatBytes, formatRuntime, joinMeta } from '#lib/media/format.js';
import { isActivelyWanted } from '#lib/media/status.js';
import {
	airLabel,
	episodeCode,
	episodeName,
	episodePlayHref,
	episodeProgress,
	isStreamable,
	isUnaired
} from './episodes.js';
import type { ShowKind } from './kind.js';

export type EpisodeState =
	'library' | 'busy' | 'failed' | 'upcoming' | 'wanted' | 'stream' | 'missing';

/** Everything an episode row draws, whether the show is in the library or not. */
export interface EpisodeView {
	/** How a button names it. */
	ref: string;
	/** In front of the name. */
	number: string;
	name: string;
	heading: string;
	noun: 'episode' | 'event';
	description: string | null;
	art: string | null | undefined;
	meta: string;
	state: EpisodeState;
	label: string;
	/** Quality and size of the file on disk. */
	copy: string | null;
	copyTitle: string | null;
	progress: number | null;
	watched: boolean;
	wanted: boolean;
	/** Where the picture goes: the player, or nowhere when there is nothing to play. */
	play: string | null;
	details: string | null;
}

type Ep = Pick<TvEpisode, 'is_in_library' | 'want_status' | 'air_date' | 'copy_on_disk'>;

const LABELS: Record<EpisodeState, string> = {
	library: 'In your library',
	busy: 'Downloading',
	failed: 'Download failed',
	upcoming: 'Not aired yet',
	wanted: 'Wanted',
	stream: 'Stream',
	missing: 'Missing'
};

export function episodeState(
	e: Ep,
	streaming: boolean,
	now = new Date()
): { state: EpisodeState; label: string } {
	const is = (state: EpisodeState, label = LABELS[state]) => ({ state, label });
	if (e.is_in_library) return is('library');
	if (e.want_status === 'downloading') return is('busy');
	if (e.want_status === 'ingesting') return is('busy', 'Importing');
	if (e.want_status === 'failed') return is('failed');
	if (isUnaired(e, now) && !e.copy_on_disk) return is('upcoming');
	if (isActivelyWanted(e.want_status)) return is('wanted');
	return is(isStreamable(e, streaming, now) ? 'stream' : 'missing');
}

export function libraryEpisode(
	kind: ShowKind,
	season: TvSeason,
	e: TvEpisode,
	o: { streaming: boolean; fallbackArt?: string | null; now?: Date }
): EpisodeView {
	const now = o.now ?? new Date();
	const streaming = o.streaming && kind.streams;
	const play = e.is_in_library || isStreamable(e, streaming, now);
	return {
		...episodeState(e, streaming, now),
		ref: kind.ref(season, e),
		number: kind.number(e),
		name: kind.episodeName(e),
		heading: kind.heading(season, e),
		noun: kind.episode,
		description: e.description,
		art: e.still_url ?? o.fallbackArt,
		meta: joinMeta(kind.airs(e, now), formatRuntime(e.runtime)),
		copy: e.file ? joinMeta(fileQuality(e.file.quality), formatBytes(e.file.file_size)) : null,
		copyTitle: e.file ? copyLine(e.file) : null,
		progress: episodeProgress(e),
		watched: !!e.watched,
		wanted: !e.is_in_library && isActivelyWanted(e.want_status),
		play: play ? episodePlayHref(e, undefined, kind.episode) : null,
		details: kind.episodeHref(e.id)
	};
}

export function discoverEpisode(
	season: number,
	e: DiscoverEpisode,
	o: { play: string | null; wanted: boolean; fallbackArt?: string | null; now?: Date }
): EpisodeView {
	const now = o.now ?? new Date();
	const id = String(e.episode_number);
	const ref = episodeCode(
		{ is_special: season === 0, season_identifier: String(season), title: null },
		{ episode_identifier: id }
	);
	const name = episodeName({ title: e.title, episode_identifier: id });
	return {
		...episodeState(
			{
				is_in_library: false,
				want_status: o.wanted ? 'wanted' : 'none',
				air_date: e.air_date
			},
			!!o.play,
			now
		),
		ref,
		number: `E${id}`,
		name,
		heading: `${ref} · ${name}`,
		noun: 'episode',
		description: e.description,
		art: e.still_url ?? o.fallbackArt,
		meta: joinMeta(airLabel(e, now), formatRuntime(e.runtime)),
		copy: null,
		copyTitle: null,
		progress: null,
		watched: false,
		wanted: o.wanted,
		play: o.play,
		details: null
	};
}

export interface SeasonShelf {
	state: 'all' | 'some' | 'none' | 'upcoming';
	have: number;
	aired: number;
	text: string;
}

/** How much of a season is in the library, counting only what has aired. */
export function seasonShelf(eps: Ep[], now = new Date()): SeasonShelf {
	const have = eps.filter((e) => e.is_in_library).length;
	const aired = eps.filter((e) => e.is_in_library || !isUnaired(e, now)).length;
	const is = (state: SeasonShelf['state'], text: string) => ({ state, have, aired, text });
	if (!aired && eps.length) return is('upcoming', 'Not aired yet');
	if (!have) return is('none', 'None in your library');
	if (have === aired) return is('all', 'All in your library');
	return is('some', `${have} of ${aired} in your library`);
}
