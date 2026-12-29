import type { DetectMediaTypeResponse } from '#lib/api/media-roots.js';
import type { MediaRoot } from '#lib/api/types.js';
import type { SectionId, Shown } from '#lib/shell/menu.js';
import type { Tone } from '@koblibs/ui';

export type MediaType = MediaRoot['media_type'];

export const MEDIA_TYPES: { value: MediaType; label: string }[] = [
	{ value: 'movie', label: 'Movies' },
	{ value: 'tv', label: 'TV shows' },
	{ value: 'book', label: 'Books' },
	{ value: 'audiobook', label: 'Audiobooks' },
	{ value: 'sport', label: 'Sports' }
];

const TYPE_SECTION: Record<MediaType, SectionId> = {
	movie: 'movies',
	tv: 'tv',
	book: 'books',
	audiobook: 'audiobooks',
	sport: 'sports'
};

/** The kinds of folder worth adding while only these sections are on. */
export const typesFor = (on: Shown) => MEDIA_TYPES.filter((m) => on.has(TYPE_SECTION[m.value]));

export function typeLabel(t: string): string {
	return MEDIA_TYPES.find((m) => m.value === t)?.label ?? t;
}

export function rootStatus(
	r: Pick<MediaRoot, 'enabled' | 'scan_status' | 'scan_error' | 'error_count'>
): { label: string; tone: Tone } {
	if (!r.enabled) return { label: 'Off', tone: 'quiet' };
	if (r.scan_status === 'scanning') return { label: 'Scanning', tone: 'busy' };
	if (r.scan_status === 'error') {
		// The scanner reports a missing or unmounted folder with this prefix.
		if (r.scan_error?.startsWith('Directory not found:'))
			return { label: 'Folder not found', tone: 'bad' };
		return {
			label: r.error_count > 1 ? `Scan failed ${r.error_count} times` : 'Scan failed',
			tone: 'bad'
		};
	}
	return { label: 'Ready', tone: 'ok' };
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function lastScanLabel(iso: string | null, now = new Date()): string {
	if (!iso) return 'Never scanned';
	const ago = now.getTime() - new Date(iso).getTime();
	if (ago < MIN) return 'Scanned just now';
	if (ago < HOUR) return `Scanned ${Math.floor(ago / MIN)} min ago`;
	if (ago < DAY) {
		const h = Math.floor(ago / HOUR);
		return `Scanned ${h} hour${h === 1 ? '' : 's'} ago`;
	}
	const d = Math.floor(ago / DAY);
	if (d < 30) return `Scanned ${d} day${d === 1 ? '' : 's'} ago`;
	return `Scanned ${new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export function fileCounts(r: Pick<MediaRoot, 'stats'>): string {
	const s = r.stats;
	if (!s) return '';
	const n = (x: number, one: string, many = one + 's') =>
		`${x.toLocaleString('en-US')} ${x === 1 ? one : many}`;
	const parts = [n(s.total_files, 'file')];
	const review = s.review + s.ambiguous + s.unmatched;
	if (review) parts.push(`${review.toLocaleString('en-US')} to review`);
	return parts.join(', ');
}

export function detectHint(d: DetectMediaTypeResponse | null): string {
	if (!d) return '';
	const media = d.counts.video + d.counts.book + d.counts.audio;
	if (!d.suggested_type)
		return media
			? 'Could not tell what this folder holds. Pick a type.'
			: 'No media files found in this folder yet. Pick a type.';
	const sure = d.confidence === 'low' ? 'Looks like' : 'Found';
	const noun = d.suggested_type === 'tv' ? 'TV shows' : typeLabel(d.suggested_type).toLowerCase();
	return `${sure} ${noun}, from ${media.toLocaleString('en-US')} media file${media === 1 ? '' : 's'}.`;
}

export function folderName(path: string): string {
	const parts = path.split('/').filter(Boolean);
	return parts[parts.length - 1] ?? '';
}

/** A finished or failed job on any media folder changes what the list shows. */
export function rootJobSettled(
	ev: { entity_type?: string | null; status?: string } | null | undefined
): boolean {
	return ev?.entity_type === 'media_root' && (ev.status === 'completed' || ev.status === 'failed');
}
