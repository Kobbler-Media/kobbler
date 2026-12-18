const MIN = 60_000;

/** "just now", "5m ago", "3h ago", "2d ago", then a date. */
export function ago(iso: string | null | undefined, now = Date.now()): string {
	if (!iso) return '';
	const t = new Date(iso).getTime();
	if (Number.isNaN(t)) return '';
	const mins = Math.floor((now - t) / MIN);
	if (mins < 1) return 'just now';
	if (mins < 60) return `${mins}m ago`;
	const hours = Math.floor(mins / 60);
	if (hours < 24) return `${hours}h ago`;
	const days = Math.floor(hours / 24);
	if (days < 7) return `${days}d ago`;
	return new Date(t).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	});
}

/** Seconds left until an ISO instant, as "45s", "12m", "2h 5m"; null once past. */
export function until(iso: string | null | undefined, now = Date.now()): string | null {
	if (!iso) return null;
	const s = Math.floor((new Date(iso).getTime() - now) / 1000);
	if (!(s > 0)) return null;
	if (s < 60) return `${s}s`;
	if (s < 3600) return `${Math.floor(s / 60)}m`;
	return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

export function stamp(iso: string | null | undefined): string {
	if (!iso) return '';
	return new Date(iso).toLocaleString('en-GB', {
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit'
	});
}
