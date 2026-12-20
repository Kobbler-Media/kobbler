import { nameShape, normTitle } from './guess.js';
import type { SortRow } from './inbox.js';

export interface Similar {
	label: string;
	ids: string[];
}

const IGNORE = new Set(
	'the and for with from episode season series part disc copy mkv mp4 avi 720p 1080p 2160p 480p x264 x265 h264 h265 hevc bluray web dl webrip hdtv dvdrip xvid aac'.split(
		' '
	)
);

function words(name: string): Set<string> {
	return new Set(
		name
			.toLowerCase()
			.split(/[^\p{L}\p{N}]+/u)
			.filter((w) => w.length > 2 && !/^\d+$/.test(w) && !/^s\d+e\d+$/.test(w) && !IGNORE.has(w))
	);
}

/** Ways to widen a selection: the same title, names that differ only in their numbers, and shared
 *  words. Each one adds something, and no two add the same files. */
export function similar(rows: SortRow[], selected: ReadonlySet<string>): Similar[] {
	const picked = rows.filter((r) => selected.has(r.id));
	if (!picked.length) return [];
	const out: Similar[] = [];
	const seen = new Set<string>();
	const offer = (label: string, hits: SortRow[]) => {
		const ids = hits.map((r) => r.id);
		const key = ids.join();
		if (seen.has(key) || !ids.some((id) => !selected.has(id))) return;
		seen.add(key);
		out.push({ label, ids });
	};

	const titles = new Set(picked.map((r) => r.title && normTitle(r.title)).filter(Boolean));
	if (titles.size === 1)
		offer(
			`Same title: ${picked.find((r) => r.title)!.title}`,
			rows.filter((r) => r.title && titles.has(normTitle(r.title)))
		);
	const shapes = new Set(picked.map((r) => nameShape(r.item.file_name)));
	if (shapes.size === 1)
		offer(
			`Named like ${picked[0].item.file_name}`,
			rows.filter((r) => shapes.has(nameShape(r.item.file_name)))
		);
	const folders = new Set(picked.map((r) => r.folder));
	if (folders.size === 1)
		offer(
			`Same folder${picked[0].folder ? `: ${picked[0].folder.split('/').pop()}` : ''}`,
			rows.filter((r) => folders.has(r.folder))
		);
	const shared = picked.map((r) => words(r.item.file_name)).reduce((a, b) => a.intersection(b));
	[...shared]
		.map((w) => ({ w, hits: rows.filter((r) => words(r.item.file_name).has(w)) }))
		.sort((a, b) => b.hits.length - a.hits.length)
		.slice(0, 4)
		.forEach(({ w, hits }) => offer(`Name has "${w}"`, hits));
	return out;
}
