import type { ChatNotificationPrefs, DeviceSummary, SessionSummary } from '#lib/api/types.js';
import type { SyncProviderSettings } from '#lib/api/settings.js';
import { counted, someOf } from '#lib/settings/count.js';
import { deviceTitle } from '#lib/settings/devices/devices.js';
import { trackerInfo } from './trackers.js';

export const sessionsLine = (s: SessionSummary[]) => counted(s.length, 'device');

export const factsLine = (n: number) => (n ? counted(n, 'thing') : 'Nothing yet');

export const readersLine = (mine: DeviceSummary[]) => someOf(mine.map(deviceTitle)) || 'None yet';

export function trackersLine(all: SyncProviderSettings[]): string {
	const on = all.filter((p) => p.has_api_key && p.enabled);
	return someOf(on.map((p) => trackerInfo(p.provider_type).name)) || 'Not connected';
}

export function alertsLine(p: ChatNotificationPrefs): string {
	if (p.quiet_from && p.quiet_to) return `Quiet from ${p.quiet_from} to ${p.quiet_to}`;
	return 'Any time of day';
}

/** This browser first, then whatever was used last. */
export function sortSessions(all: SessionSummary[]): SessionSummary[] {
	const used = (s: SessionSummary) => Date.parse(s.last_used_at ?? s.created_at);
	return [...all].sort((a, b) => Number(b.is_current) - Number(a.is_current) || used(b) - used(a));
}
