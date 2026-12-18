import type { UnifiedChapter } from '#lib/api/types.js';

export interface Draft {
	key: string;
	file_id: string;
	file_path: string;
	title: string;
	start: number;
	end: number;
}

let seq = 0;
const newKey = () => `new-${++seq}`;

export function drafts(chapters: UnifiedChapter[], source: string): Draft[] {
	return chapters
		.filter((c) => c.source === source)
		.map((c) => ({
			key: c.id,
			file_id: c.file_id,
			file_path: c.file_path,
			title: c.title ?? '',
			start: c.start_seconds,
			end: c.end_seconds
		}));
}

function fileEnd(list: Draft[], fileId: string, duration?: number): number {
	return duration && duration > 0
		? duration
		: list.filter((d) => d.file_id === fileId).reduce((m, d) => Math.max(m, d.end), 0);
}

/** A new chapter after the file's last one, running to the end of the file. */
export function append(
	list: Draft[],
	fileId: string,
	filePath: string,
	duration?: number
): Draft[] {
	const own = list.filter((d) => d.file_id === fileId);
	const start = own.at(-1)?.end ?? 0;
	const endOfFile = fileEnd(list, fileId, duration);
	const draft = {
		key: newKey(),
		file_id: fileId,
		file_path: filePath,
		title: `Chapter ${own.length + 1}`,
		start,
		end: endOfFile > start ? endOfFile : start + 300
	};
	const last = list.findLastIndex((d) => d.file_id === fileId);
	return last < 0 ? [...list, draft] : [...list.slice(0, last + 1), draft, ...list.slice(last + 1)];
}

/** Splits the chapter playing at `seconds`: it now ends there and a new one starts. */
export function splitAt(
	list: Draft[],
	fileId: string,
	filePath: string,
	seconds: number,
	duration?: number
): Draft[] {
	const own = list.filter((d) => d.file_id === fileId).sort((a, b) => a.start - b.start);
	const prev = own.findLast((d) => d.start <= seconds);
	const next = own.find((d) => d.start > seconds);
	const end = next
		? next.start
		: prev && prev.end > seconds
			? prev.end
			: Math.max(fileEnd(list, fileId, duration), seconds + 1);
	const draft = {
		key: newKey(),
		file_id: fileId,
		file_path: filePath,
		title: `Chapter ${own.length + 1}`,
		start: seconds,
		end
	};
	const out = list.map((d) => (d === prev ? { ...d, end: seconds } : d));
	const at = prev
		? out.findIndex((d) => d.key === prev.key) + 1
		: out.findIndex((d) => d.file_id === fileId);
	return at < 0 ? [...out, draft] : [...out.slice(0, at), draft, ...out.slice(at)];
}

/** Swaps a chapter with its neighbour in the same file. */
export function move(list: Draft[], key: string, dir: -1 | 1): Draft[] {
	const i = list.findIndex((d) => d.key === key);
	const j = i + dir;
	if (i < 0 || j < 0 || j >= list.length || list[j].file_id !== list[i].file_id) return list;
	const out = [...list];
	[out[i], out[j]] = [out[j], out[i]];
	return out;
}

/** Moves a chapter's start. The chapter before it in the same file ends there
 *  too when the two met, so no gap or overlap opens between them. */
export function moveStart(list: Draft[], key: string, seconds: number): Draft[] {
	const i = list.findIndex((d) => d.key === key);
	if (i < 0) return list;
	const was = list[i].start;
	const prev = list.findLast((d, j) => j < i && d.file_id === list[i].file_id);
	const joined = prev && Math.abs(prev.end - was) < 0.05 ? prev : null;
	return list.map((d) =>
		d === list[i] ? { ...d, start: seconds } : d === joined ? { ...d, end: seconds } : d
	);
}

export function remove(list: Draft[], key: string): Draft[] {
	return list.filter((d) => d.key !== key);
}

export function problem(d: Draft): string | null {
	if (!(d.start >= 0)) return 'Start must be a time';
	if (!(d.end > d.start)) return 'Ends before it starts';
	return null;
}

export function payload(list: Draft[], fileId: string) {
	return list
		.filter((d) => d.file_id === fileId)
		.map((d, i) => ({
			chapter_index: i,
			title: d.title.trim() || null,
			start_seconds: d.start,
			end_seconds: d.end
		}));
}

/** Files whose chapter list differs from what was loaded, including files
 *  whose every chapter was removed. */
export function changedFiles(before: Draft[], after: Draft[]): string[] {
	const ids = [...new Set([...before, ...after].map((d) => d.file_id))];
	return ids.filter(
		(id) => JSON.stringify(payload(before, id)) !== JSON.stringify(payload(after, id))
	);
}
