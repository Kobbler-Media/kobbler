export interface IptvExtras {
	epg_retention_days: number | null;
	recording_path: string | null;
}

export interface IptvExtrasDraft {
	days: string;
	path: string;
}

export function toExtrasDraft(s: Record<string, unknown>): IptvExtrasDraft {
	const days = typeof s.epg_retention_days === 'number' ? s.epg_retention_days : 7;
	return { days: String(days), path: typeof s.recording_path === 'string' ? s.recording_path : '' };
}

export type ExtrasParse =
	| { ok: true; patch: Partial<IptvExtras> }
	| { ok: false; field: keyof IptvExtrasDraft; error: string };

/** Only changed keys: PATCH /iptv/settings also carries runtime config, and a
 *  missing key leaves it alone. An empty folder is sent as "" because the API
 *  ignores null, and "" already means the default folder. */
export function parseExtras(draft: IptvExtrasDraft, saved: IptvExtrasDraft): ExtrasParse {
	const patch: Partial<IptvExtras> = {};
	if (draft.days.trim() !== saved.days) {
		const n = Number(draft.days.trim());
		if (!Number.isInteger(n) || n < 1 || n > 14)
			return { ok: false, field: 'days', error: 'Use a whole number of days from 1 to 14.' };
		patch.epg_retention_days = n;
	}
	if (draft.path.trim() !== saved.path) patch.recording_path = draft.path.trim();
	return { ok: true, patch };
}
