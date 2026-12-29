import type { StremioAccount } from '#lib/api/discover.js';
import { ago } from '#lib/manage/time.js';

export function addonUrl(origin: string, apiKey: string): string {
	return `${origin}/stremio/${encodeURIComponent(apiKey)}/manifest.json`;
}

export function accountSummary(a: StremioAccount, now = Date.now()): string {
	const titles = `${a.item_count} ${a.item_count === 1 ? 'title' : 'titles'}`;
	const synced = a.last_synced_at ? `synced ${ago(a.last_synced_at, now)}` : 'not synced yet';
	return `${titles}, ${synced}`;
}

export function keyMeta(createdAt: string, now = Date.now()): string {
	const when = ago(createdAt, now);
	return when ? `Created ${when}` : '';
}
