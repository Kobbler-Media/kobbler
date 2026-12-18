import type {
	LivetvAdBreak,
	PlaybackSessionResponse,
	SkipSegment,
	SkipSegmentEdit
} from '#lib/api/types.js';
import type { PlayRequest } from '../request.js';
import { adBreakChanges, fileEdit, toSpans, type SkipType, type Span } from './draft.js';

export interface SkipTargetApi {
	setMovieFileSkipSegments(
		fileId: string,
		edit: SkipSegmentEdit
	): Promise<{ segments: SkipSegment[] }>;
	setEpisodeFileSkipSegments(
		fileId: string,
		edit: SkipSegmentEdit
	): Promise<{ segments: SkipSegment[] }>;
	getLivetvAdBreaks(recordingId: string): Promise<{ items: LivetvAdBreak[] }>;
	updateLivetvAdBreak(
		recordingId: string,
		breakId: string,
		body: { start_seconds: number; end_seconds: number }
	): Promise<LivetvAdBreak>;
	deleteLivetvAdBreak(recordingId: string, breakId: string): Promise<void>;
}

/** Where a title's skip points are fixed: a library file, or a Live TV recording's ad breaks. */
export interface SkipTarget {
	types: readonly SkipType[];
	/** Ad breaks can be moved and removed but the server has no way to add one. */
	canAdd: boolean;
	load(segments: SkipSegment[]): Promise<Span[]>;
	/** The saved segments of this target's types, or null when nothing changed. */
	save(before: Span[], after: Span[]): Promise<SkipSegment[] | null>;
}

// The API's per-table limits: movies have no intros or recaps.
const EPISODE_TYPES: readonly SkipType[] = ['intro', 'recap', 'credits', 'post_credits_scene'];
const MOVIE_TYPES: readonly SkipType[] = ['credits', 'post_credits_scene'];
const AD_TYPES: readonly SkipType[] = ['ad_break'];

const adSegment = (b: LivetvAdBreak): SkipSegment & { id: string } => ({
	id: b.id,
	segment_type: 'ad_break',
	start_seconds: b.start_seconds,
	end_seconds: b.end_seconds,
	source: b.method
});

export function skipTarget(
	session: PlaybackSessionResponse,
	req: PlayRequest,
	api: SkipTargetApi
): SkipTarget | null {
	if (req.kind === 'recording' && req.source === 'livetv') {
		const id = req.id;
		return {
			types: AD_TYPES,
			canAdd: false,
			load: async () => toSpans((await api.getLivetvAdBreaks(id)).items.map(adSegment), AD_TYPES),
			save: async (before, after) => {
				const { update, remove } = adBreakChanges(before, after);
				if (update.length === 0 && remove.length === 0) return null;
				await Promise.all([
					...update.map((u) =>
						api.updateLivetvAdBreak(id, u.id, { start_seconds: u.start, end_seconds: u.end })
					),
					...remove.map((r) => api.deleteLivetvAdBreak(id, r))
				]);
				return (await api.getLivetvAdBreaks(id)).items.map(adSegment);
			}
		};
	}
	const fileId = session.file_id;
	if (!fileId || (req.kind !== 'movie' && req.kind !== 'episode' && req.kind !== 'event'))
		return null;
	// Library sessions leave media_type unset; the request says what is playing.
	const media = req.kind === 'movie' ? 'movie' : 'episode';
	const put = media === 'movie' ? api.setMovieFileSkipSegments : api.setEpisodeFileSkipSegments;
	const types = media === 'movie' ? MOVIE_TYPES : EPISODE_TYPES;
	return {
		types,
		canAdd: true,
		load: async (segments) => toSpans(segments, types),
		save: async (before, after) => {
			const edit = fileEdit(before, after);
			return edit ? (await put(fileId, edit)).segments : null;
		}
	};
}

export function replaceTypes(
	all: SkipSegment[],
	types: readonly SkipType[],
	saved: SkipSegment[]
): SkipSegment[] {
	return [...all.filter((s) => !types.includes(s.segment_type)), ...saved].sort(
		(a, b) => a.start_seconds - b.start_seconds
	);
}
