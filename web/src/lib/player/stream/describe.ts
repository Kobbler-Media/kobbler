import type { StreamGroup, StreamOption } from '#lib/api/stream.js';
import { formatBytes } from '#lib/media/format.js';
import { hdrLabel, sourceLabel, specLabel } from './specs.js';
import { optionKey, releaseOf } from './walk.js';

export interface StreamRow {
	key: string;
	option: StreamOption;
	quality: string;
	name: string;
	/** The file played from a pack, when the release's own name does not say. */
	file: string | null;
	hdr: string;
	specs: string[];
	languages: string;
	seeders?: number;
	size: string;
	source: string;
	state: 'playing' | 'ready' | 'waiting' | 'failed';
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');

const languages = (codes: string[] | undefined) =>
	(codes ?? []).map((c) => c.slice(0, 3).toUpperCase()).join(' ');

function fileOf(o: StreamOption): string | null {
	const path = o.files[0]?.path;
	const name = path?.split('/').pop();
	if (!name) return null;
	const bare = (s: string) =>
		s.replace(/\.(mkv|mp4|m4v|avi|m2ts|ts|webm|mov|wmv)$/i, '').toLowerCase();
	return bare(name) === bare(o.release_title) ? null : name;
}

function stateOf(o: StreamOption, playing: boolean): StreamRow['state'] {
	if (playing) return 'playing';
	if (o.playback === 'failed' || o.reported_bad) return 'failed';
	return o.availability === 'uncached' || (!o.availability && !o.cached) ? 'waiting' : 'ready';
}

export function describeStream(o: StreamOption, playing: string | null): StreamRow {
	const q = o.quality ?? {};
	const key = optionKey(o);
	const files = fileOf(o);
	return {
		key,
		option: o,
		quality: text(q.resolution) || 'SD',
		name: o.release_title,
		file: files,
		hdr: hdrLabel(q),
		specs: [text(q.codec), text(q.audio)].filter(Boolean).map(specLabel),
		languages: languages(o.audio_languages),
		seeders: o.seeders,
		size: formatBytes(o.files[0]?.size || o.size),
		source: sourceLabel(o.indexer),
		state: stateOf(o, key === playing)
	};
}

const GROUPS: { id: StreamGroup; label: string }[] = [
	{ id: 'played', label: 'Played before' },
	{ id: 'available', label: 'Available' },
	{ id: 'uncached', label: 'Needs downloading' },
	{ id: 'failed', label: 'Previously failed' }
];

/** One row per release: the copy playing if there is one, else the best, in the best one's place. */
function foldCopies(options: StreamOption[], playing: string | null): StreamRow[] {
	const releases = Map.groupBy(options, releaseOf);
	return [...releases.values()].map((copies) => {
		const shown = copies.find((o) => optionKey(o) === playing) ?? copies[0];
		const row = describeStream(shown, playing);
		return copies.length > 1 ? { ...row, source: `${row.source} +${copies.length - 1}` } : row;
	});
}

/** The server's groups, in its order; a release it left out of them goes with the available ones. */
export function groupStreams(
	options: StreamOption[],
	playing: string | null
): { label: string; rows: StreamRow[] }[] {
	return GROUPS.flatMap(({ id, label }) => {
		const rows = foldCopies(
			options.filter((o) => (o.group ?? 'available') === id),
			playing
		);
		return rows.length ? [{ label, rows }] : [];
	});
}
