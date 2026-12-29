import type { DiscoverResponse } from '#lib/api/discover.js';
import { watches, type MenuEntry } from '#lib/shell/menu.js';
import { homeRows, type HomeRow } from '#lib/media/discover.js';
import { liveRows, type LiveNow } from './live.js';
import { readingRows, sportRows } from './sectionRows.js';

/** Which menu entries a block of rows belongs to; the block sits where the first of them does. */
const place = (menu: MenuEntry[], ids: string[]) => {
	const at = menu.findIndex((e) => !e.hidden && ids.includes(e.id));
	return at < 0 ? menu.length : at;
};

/** Every row of Home, in the order of this person's menu. The server sends rows for the other
 *  sections only to someone without films and TV, whose Home would be empty. */
export function homePage(
	d: DiscoverResponse,
	live: LiveNow | null,
	menu: MenuEntry[],
	now = new Date()
): HomeRow[] {
	const watching = homeRows(d, now);
	const blocks: [ids: string[], rows: HomeRow[]][] = [
		[['movies', 'tv'], watching],
		[['sports'], sportRows(d, now)],
		[['livetv', 'iptv'], live ? liveRows(live, now) : []],
		[['audiobooks', 'books'], readingRows(d, now)]
	];
	return blocks
		.map(([ids, rows]) => ({ at: place(menu, ids), rows }))
		.sort((a, b) => a.at - b.at)
		.flatMap((b) => b.rows);
}

/** The row "Coming up" sits under: Recently added, or the first row when nothing was. */
export const comingUpAfter = (rows: Pick<HomeRow, 'key'>[]): string | undefined =>
	(rows.find((r) => r.key === 'recent') ?? rows[0])?.key;

const FOLDERS = ['movies', 'tv', 'sports', 'books', 'audiobooks'];

/** What an empty Home asks for, going by the sections that are on. */
export function firstSteps(shown: ReadonlySet<string>): string {
	if (watches(shown))
		return 'Add a media folder in Settings, or turn on discovery lists, and this page fills up.';
	const steps = [
		FOLDERS.some((id) => shown.has(id)) && 'add a media folder',
		shown.has('livetv') && 'connect a tuner',
		shown.has('iptv') && 'add an IPTV source'
	].filter((s) => s !== false);
	if (!steps.length) return 'Every section is hidden. Turn some back on under Your menu.';
	const list = steps.length > 1 ? `${steps.slice(0, -1).join(', ')} or ${steps.at(-1)}` : steps[0];
	return `${list[0].toUpperCase()}${list.slice(1)} in Settings, and this page fills up.`;
}
