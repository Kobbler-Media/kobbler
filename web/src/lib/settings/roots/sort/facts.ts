import type { FileProbe } from '#lib/api/media-roots.js';
import { formatBytes, joinMeta } from '#lib/media/format.js';
import type { SortRow } from './inbox.js';

export function clock(seconds: number): string {
	const s = Math.round(seconds);
	const pad = (n: number) => String(n).padStart(2, '0');
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

const day = (iso: string) =>
	new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** What is known about a file; a fact nobody knows is left out. */
export function detailFacts(row: SortRow, p: FileProbe | null): [string, string][] {
	const facts: [string, string | null | undefined | false][] = [
		['Size', formatBytes(row.item.file_size ?? p?.file_size)],
		['Length', p?.duration_seconds != null && clock(p.duration_seconds)],
		['Picture', p?.width && p.height ? `${p.width} × ${p.height}` : row.guess.resolution],
		['Format', joinMeta(p?.video_codec?.toUpperCase(), p?.audio_codecs?.join(', ').toUpperCase())],
		['Audio', p?.audio_languages?.join(', ')],
		['Subtitles', p?.subtitle_languages?.join(', ')],
		['Changed', p?.modified_at && day(p.modified_at)],
		['Found', row.item.created_at && day(row.item.created_at)]
	];
	return facts.filter((f): f is [string, string] => !!f[1]);
}
