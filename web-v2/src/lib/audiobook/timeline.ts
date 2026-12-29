import type { UnifiedChapter } from '#lib/api/types.js';

export function fileOffsets(durations: number[]): number[] {
	let acc = 0;
	return durations.map((d) => {
		const at = acc;
		acc += d > 0 ? d : 0;
		return at;
	});
}

export function totalOf(durations: number[]): number {
	return durations.reduce((a, d) => a + (d > 0 ? d : 0), 0);
}

/** Which file a book-wide time falls in, and where inside it. Past the end
 *  lands at the end of the last file. */
export function locate(durations: number[], global: number): { index: number; local: number } {
	if (durations.length === 0) return { index: 0, local: Math.max(0, global) };
	const offsets = fileOffsets(durations);
	const target = Math.max(0, global);
	for (let i = 0; i < durations.length; i++) {
		if (target < offsets[i] + (durations[i] || 0) || i === durations.length - 1) {
			return {
				index: i,
				local: Math.min(target - offsets[i], durations[i] > 0 ? durations[i] : Infinity)
			};
		}
	}
	return { index: 0, local: 0 };
}

export function progressPercent(durations: number[], index: number, local: number): number {
	const total = totalOf(durations);
	if (total <= 0) return 0;
	return Math.round((((fileOffsets(durations)[index] ?? 0) + local) / total) * 100);
}

const SOURCE_PRIORITY = ['embedded', 'provider', 'transcript', 'detected', 'filename', 'manual'];

/** Chapter sources present, best first. Several detectors can each leave a
 *  full set of chapters for the same file, so lists show one source at a time. */
export function chapterSources(chapters: UnifiedChapter[]): string[] {
	const present = new Set(chapters.map((c) => c.source));
	const known = SOURCE_PRIORITY.filter((s) => present.has(s));
	return [...known, ...[...present].filter((s) => !SOURCE_PRIORITY.includes(s)).sort()];
}

/** The sources to show: those chosen while they all exist, else the best one. */
export function chosenSources(chosen: string[], available: string[]): string[] {
	const holds = chosen.length ? chosen.every((s) => available.includes(s)) : !available.length;
	return holds ? chosen : available.slice(0, 1);
}

export function chaptersFrom(chapters: UnifiedChapter[], sources: string[]): UnifiedChapter[] {
	if (sources.length === 0) return chapters;
	return chapters.filter((c) => sources.includes(c.source));
}

/** The chapter playing at a point in a file. */
export function chapterAt(
	chapters: UnifiedChapter[],
	fileId: string | null,
	local: number
): UnifiedChapter | null {
	let hit: UnifiedChapter | null = null;
	for (const c of chapters) {
		if (c.file_id !== fileId) continue;
		if (local + 0.001 >= c.start_seconds && (!hit || c.start_seconds >= hit.start_seconds)) hit = c;
	}
	return hit ?? chapters.find((c) => c.file_id === fileId) ?? null;
}

export const SOURCE_LABELS: Record<string, string> = {
	embedded: 'From the file',
	provider: 'From Audible',
	transcript: 'From the text',
	detected: 'From silences',
	filename: 'From file names',
	manual: 'Edited'
};

export function formatClock(seconds: number): string {
	if (!isFinite(seconds) || seconds < 0) return '0:00';
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = Math.floor(seconds % 60);
	const ss = String(s).padStart(2, '0');
	return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** "H:MM:SS", "M:SS" or plain seconds; null when it isn't a time. */
export function parseClock(text: string): number | null {
	const t = text.trim();
	if (!t) return null;
	const parts = t.split(':');
	if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
	return parts.map(Number).reduce((acc, n) => acc * 60 + n, 0);
}
