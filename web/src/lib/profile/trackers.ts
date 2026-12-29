import type { SyncProviderSettings } from '#lib/api/settings.js';

export interface TrackerInfo {
	name: string;
	/** Where the user finds their API key. */
	keyUrl?: string;
	what: string;
}

const KNOWN: Record<string, TrackerInfo> = {
	hardcover: {
		name: 'Hardcover',
		keyUrl: 'https://hardcover.app/account/api',
		what: 'Sends what you start and finish, your progress and your ratings from your reading devices.'
	}
};

export function trackerInfo(type: string): TrackerInfo {
	return (
		KNOWN[type] ?? {
			name: type.charAt(0).toUpperCase() + type.slice(1),
			what: 'Sends your reading activity.'
		}
	);
}

export function trackerStatus(p: SyncProviderSettings): string {
	if (!p.has_api_key) return 'Not connected';
	return p.enabled ? 'Connected' : 'Connected, paused';
}
