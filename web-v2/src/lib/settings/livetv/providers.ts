import type { IptvProvider } from '#lib/api/types.js';
import { since, until } from './time.js';

/** types.ts predates these two fields of the providers response. */
export type Provider = IptvProvider & {
	consecutive_sync_failures?: number;
	next_sync_retry_at?: string | null;
};

export const FORMATS = [
	{ value: 'ts', label: 'MPEG-TS' },
	{ value: 'm3u8', label: 'HLS' }
];

const formatLabel = (v: string) => FORMATS.find((f) => f.value === v)?.label ?? v;

function every(secs: number): string {
	const h = Math.round(secs / 3600);
	if (h >= 24 && h % 24 === 0) return h === 24 ? 'Syncs daily' : `Syncs every ${h / 24} days`;
	return h <= 1 ? 'Syncs hourly' : `Syncs every ${h} hours`;
}

export function providerMeta(p: Provider, advanced: boolean, now = Date.now()): string[] {
	const parts: string[] = [];
	if (!p.enabled) parts.push('Off');
	parts.push(p.last_sync_at ? `Synced ${since(p.last_sync_at, now)}` : 'Never synced');
	if (p.enabled) parts.push(every(p.sync_interval_secs));
	parts.push(formatLabel(p.preferred_format));
	if (advanced) {
		parts.push(p.url, `User ${p.username}`);
		for (const [k, v] of Object.entries(p.account_info ?? {})) {
			if (v !== null && typeof v !== 'object') parts.push(`${k} ${String(v)}`);
		}
	}
	return parts;
}

export function providerError(p: Provider, now = Date.now()): string {
	if (!p.last_sync_error) return '';
	const n = p.consecutive_sync_failures ?? 0;
	const times = n > 1 ? ` Failed ${n} times in a row.` : '';
	const retry =
		p.enabled && p.next_sync_retry_at ? ` Trying again ${until(p.next_sync_retry_at, now)}.` : '';
	return `Last sync failed: ${p.last_sync_error.trim().replace(/\.$/, '')}.${times}${retry}`;
}

export interface ProviderDraft {
	name: string;
	url: string;
	username: string;
	password: string;
	format: string;
	hours: string;
	enabled: boolean;
}

export function toProviderDraft(p?: Provider): ProviderDraft {
	return {
		name: p?.name ?? '',
		url: p?.url ?? '',
		username: p?.username ?? '',
		password: '',
		format: p?.preferred_format ?? 'ts',
		hours: String(p ? Math.max(1, Math.round(p.sync_interval_secs / 3600)) : 24),
		enabled: p?.enabled ?? true
	};
}

export interface ProviderInput {
	name: string;
	url: string;
	username: string;
	password?: string;
	preferred_format: string;
	sync_interval_secs: number;
	enabled?: boolean;
}

export type ProviderParse =
	{ ok: true; input: ProviderInput } | { ok: false; field: keyof ProviderDraft; error: string };

/** Editing leaves the password out when the box is empty, which keeps the stored one. */
export function parseProviderDraft(d: ProviderDraft, editing: boolean): ProviderParse {
	const name = d.name.trim();
	const url = d.url.trim();
	const username = d.username.trim();
	if (!name) return { ok: false, field: 'name', error: 'Give the source a name.' };
	if (!/^https?:\/\/\S+$/i.test(url))
		return {
			ok: false,
			field: 'url',
			error: 'Enter the full server address, starting with http:// or https://.'
		};
	if (!username)
		return { ok: false, field: 'username', error: 'Enter the username from your provider.' };
	if (!editing && !d.password)
		return { ok: false, field: 'password', error: 'Enter the password from your provider.' };
	const hours = Number(d.hours);
	if (!Number.isInteger(hours) || hours < 1 || hours > 168)
		return { ok: false, field: 'hours', error: 'Use a whole number of hours from 1 to 168.' };
	const input: ProviderInput = {
		name,
		url,
		username,
		preferred_format: d.format,
		sync_interval_secs: hours * 3600
	};
	if (d.password) input.password = d.password;
	if (editing) input.enabled = d.enabled;
	return { ok: true, input };
}
