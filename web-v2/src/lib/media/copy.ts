import { formatBytes, joinMeta } from './format.js';

/** Movie files flatten quality to a string; episode files send the parsed { resolution, source, codec }. */
export function fileQuality(q: unknown): string | undefined {
	if (!q) return undefined;
	if (typeof q === 'string') return q;
	if (typeof q === 'object') {
		const o = q as Record<string, unknown>;
		const parts = [o.resolution, o.source, o.codec].filter(
			(x): x is string => typeof x === 'string' && x !== ''
		);
		return parts.length ? parts.join(' ') : undefined;
	}
	return undefined;
}

export type CopySource = {
	release_title?: string | null;
	file_name?: string | null;
	file_path?: string | null;
	quality?: unknown;
	file_size?: number | null;
};

function baseName(path: string | null | undefined): string | undefined {
	return path?.split(/[\\/]/).pop() || undefined;
}

/** Which copy is on disk: "Blah.S01E02.720p.CAKES · 720p · 1.2 GB". */
export function copyLine(f: CopySource): string {
	const name = f.release_title?.trim() || f.file_name || baseName(f.file_path);
	return joinMeta(name, fileQuality(f.quality), formatBytes(f.file_size));
}
