import type {
	DeviceActivity,
	DeviceSummary,
	DeviceType,
	MiniBook,
	UserSummary
} from '#lib/api/types.js';
import { joinMeta } from '#lib/media/format.js';
import { ago } from '#lib/manage/time.js';

export const DEVICE_TYPES: { value: DeviceType; label: string; help: string }[] = [
	{ value: 'kobo', label: 'Kobo', help: 'Syncs over Wi-Fi with a sync link.' },
	{ value: 'kindle', label: 'Kindle', help: 'Books are sent through your Amazon account.' },
	{ value: 'generic', label: 'Other e-reader', help: 'Any app or reader that can use a sync link.' }
];

const TYPE_LABELS: Record<DeviceType, string> = {
	kobo: 'Kobo',
	kindle: 'Kindle',
	generic: 'Other e-reader',
	web: 'Web reader'
};

export function deviceTypeLabel(t: DeviceType | string): string {
	return TYPE_LABELS[t as DeviceType] ?? t;
}

export function deviceTitle(d: Pick<DeviceSummary, 'name' | 'device_type'>): string {
	return d.name?.trim() || `Unnamed ${deviceTypeLabel(d.device_type)}`;
}

export function personName(u: Pick<UserSummary, 'display_name' | 'email'> | undefined): string {
	return u ? u.display_name?.trim() || u.email : 'Unknown person';
}

export function ownerName(userId: string, users: UserSummary[]): string {
	return personName(users.find((u) => u.id === userId));
}

/** Only link-based devices sync; Kindle gets books pushed, so it has no sync time. */
export function usesSyncLink(t: DeviceType): boolean {
	return t === 'kobo' || t === 'generic';
}

export function lastSyncLabel(
	d: Pick<DeviceSummary, 'device_type' | 'last_sync_at'>,
	now = Date.now()
): string {
	if (!usesSyncLink(d.device_type)) return '';
	return d.last_sync_at ? `Synced ${ago(d.last_sync_at, now)}` : 'Never synced';
}

export function ownDevices(devices: DeviceSummary[], userId: string | undefined): DeviceSummary[] {
	return userId ? devices.filter((d) => d.user_id === userId) : [];
}

export function lastDeliveryLabel(
	activity: Pick<DeviceActivity, 'last_delivery_at'> | null,
	now = Date.now()
): string {
	return activity?.last_delivery_at
		? `Last sent ${ago(activity.last_delivery_at, now)}`
		: 'Nothing sent yet';
}

export function bookCountLabel(n: number | null | undefined): string {
	if (n === null || n === undefined) return '';
	if (n === 0) return 'No books picked';
	return n === 1 ? '1 book picked' : `${n} books picked`;
}

export function deviceMeta(
	d: DeviceSummary,
	users: UserSummary[],
	bookCount: number | null | undefined,
	now = Date.now()
): string {
	return joinMeta(
		deviceTypeLabel(d.device_type),
		ownerName(d.user_id, users),
		lastSyncLabel(d, now),
		bookCountLabel(bookCount)
	);
}

/** The API builds sync links from the Kobo sync address; with none set it
 *  sends a bare path that no device can reach. */
export function syncLinkProblem(url: string, isAdmin: boolean): string {
	if (/^https?:\/\//i.test(url)) return '';
	return isAdmin
		? 'Set the sync address under Kobo sync first, then make a new sync link.'
		: 'This server has no sync address yet. Ask an admin to set one.';
}

export interface ActivityGroup {
	title: string;
	books: (MiniBook & { progress?: number })[];
}

export function activityGroups(type: DeviceType, a: DeviceActivity | null): ActivityGroup[] {
	if (!a) return [];
	const kindle = type === 'kindle';
	const groups: ActivityGroup[] = [
		{
			title: kindle ? 'Waiting to be sent' : 'Waiting to sync',
			books: kindle ? a.pending_delivery : a.pending_sync
		},
		{
			title: 'Recently read',
			books: a.recently_read.map((b) => ({ ...b, progress: b.progress_percent }))
		},
		{
			title: kindle ? 'Recently sent' : 'Recently synced',
			books: kindle ? a.recently_delivered : a.recently_synced
		}
	];
	return groups.filter((g) => g.books?.length);
}
