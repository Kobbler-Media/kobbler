import type { MediaRoot, MediaRootFileLite, MediaRootStats } from '#lib/api/types.js';
import type { Tone } from '@koblibs/ui';

export type MatchStatus = MediaRootFileLite['match_status'];
export type RootMediaType = MediaRoot['media_type'];

export const STATUS_LABEL: Record<MatchStatus, string> = {
	added: 'In library',
	identified: 'Identified',
	review: 'Ready to add',
	ambiguous: 'Several matches',
	unmatched: 'No match',
	pending: 'Waiting',
	ignored: 'Ignored'
};

export const STATUS_TONE: Record<MatchStatus, Tone> = {
	added: 'ok',
	identified: 'ok',
	review: 'want',
	ambiguous: 'bad',
	unmatched: 'bad',
	pending: 'busy',
	ignored: 'quiet'
};

/** In the order they read best: what needs work first. */
const STATUS_ORDER: MatchStatus[] = [
	'review',
	'ambiguous',
	'unmatched',
	'pending',
	'added',
	'identified',
	'ignored'
];

export function statusLabel(s: string): string {
	return STATUS_LABEL[s as MatchStatus] ?? s;
}

export function statusTone(s: string): Tone {
	return STATUS_TONE[s as MatchStatus] ?? 'quiet';
}

/** Files that still need a person: resolvable from the match dialog. */
export function needsMatch(s: string): boolean {
	return (
		s === 'unmatched' ||
		s === 'ambiguous' ||
		s === 'review' ||
		s === 'pending' ||
		s === 'identified'
	);
}

export const TYPE_LABEL: Record<RootMediaType, string> = {
	tv: 'TV shows',
	movie: 'Movies',
	book: 'Books',
	audiobook: 'Audiobooks',
	sport: 'Sports'
};

export function isBookType(t: RootMediaType): boolean {
	return t === 'book' || t === 'audiobook';
}

export type RootState = 'disabled' | 'unavailable' | 'error' | 'scanning' | 'idle';

export function rootState(r: Pick<MediaRoot, 'enabled' | 'scan_status' | 'scan_error'>): RootState {
	if (!r.enabled) return 'disabled';
	if (r.scan_error?.startsWith('Directory not found:')) return 'unavailable';
	if (r.scan_status === 'error' || r.scan_error) return 'error';
	if (r.scan_status === 'scanning') return 'scanning';
	return 'idle';
}

export const ROOT_STATE_PILL: Record<RootState, { label: string; tone: Tone } | null> = {
	disabled: { label: 'Turned off', tone: 'quiet' },
	unavailable: { label: 'Folder not reachable', tone: 'bad' },
	error: { label: 'Last scan failed', tone: 'bad' },
	scanning: { label: 'Scanning', tone: 'busy' },
	idle: null
};

export interface StatItem {
	status: MatchStatus;
	label: string;
	count: number;
	tone: Tone;
}

export function statItems(stats: MediaRootStats | undefined): StatItem[] {
	if (!stats) return [];
	return STATUS_ORDER.map((s) => ({
		status: s,
		label: STATUS_LABEL[s],
		count: stats[s] ?? 0,
		tone: STATUS_TONE[s]
	})).filter((i) => i.count > 0);
}

/** Path below the media folder, so rows don't repeat the root on every line. */
export function relativePath(path: string, root: string): string {
	const base = root.endsWith('/') ? root : root + '/';
	return path.startsWith(base) ? path.slice(base.length) : path;
}

export function parentDir(rel: string): string {
	const i = rel.lastIndexOf('/');
	return i < 0 ? '' : rel.slice(0, i);
}

export function plural(n: number, one: string, many = one + 's'): string {
	return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}
