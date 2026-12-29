import type { Tone } from '@koblibs/ui';

/** The server's ACTIVE_WANT_STATUSES. 'pending' is a book merely discovered through its author. */
const ACTIVE = new Set([
	'wanted',
	'searching',
	'downloading',
	'watching',
	'ingesting',
	'search_failed'
]);

/** Asked for and still being chased: it downloads once there is a copy. */
export function isActivelyWanted(s: string | null | undefined): boolean {
	return s != null && ACTIVE.has(s);
}

/** Whether a title's auto-want mode asks for anything. A series on "inherit" follows its author, which this can't see. */
export function isWanting(mode: string | null | undefined): boolean {
	return !!mode && mode !== 'none' && mode !== 'inherit';
}

/** The single status pill an item shows. */
export function statusPill(
	inLibrary: boolean,
	want: string | null | undefined
): { label: string; tone: Tone } | null {
	if (inLibrary) return { label: 'In your library', tone: 'ok' };
	switch (want) {
		case 'wanted':
		case 'watching':
			return { label: 'Wanted', tone: 'want' };
		case 'searching':
			return { label: 'Wanted · searching', tone: 'want' };
		case 'downloading':
			return { label: 'Downloading', tone: 'busy' };
		case 'ingesting':
			return { label: 'Importing', tone: 'busy' };
		case 'search_failed':
			return { label: 'Wanted · nothing found yet', tone: 'bad' };
		case 'failed':
			return { label: 'Download failed', tone: 'bad' };
		case 'skipped':
			return { label: 'Skipped', tone: 'quiet' };
		default:
			return null;
	}
}
