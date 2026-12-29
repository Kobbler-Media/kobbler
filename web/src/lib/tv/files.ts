import type { TvEpisodeFile } from '#lib/api/types.js';
import { fileQuality } from '#lib/media/copy.js';
import { formatBytes, joinMeta } from '#lib/media/format.js';

export function fileSummary(
	f: Pick<TvEpisodeFile, 'quality' | 'format' | 'file_size' | 'available'>
): string {
	return joinMeta(
		fileQuality(f.quality),
		f.format?.toUpperCase(),
		formatBytes(f.file_size),
		f.available ? null : 'missing on disk'
	);
}

function pad(id: string): string {
	return /^\d+$/.test(id) ? id.padStart(2, '0') : id;
}

/** What a release search starts from: "Scrubs S01E05", as indexers name them. */
export function releaseQuery(
	showTitle: string | null | undefined,
	seasonId: string,
	episodeId: string
): string {
	const code = `S${pad(seasonId)}E${pad(episodeId)}`;
	return showTitle ? `${showTitle} ${code}` : code;
}
