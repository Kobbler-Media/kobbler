const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
	['year', 31536000],
	['month', 2592000],
	['week', 604800],
	['day', 86400],
	['hour', 3600],
	['minute', 60]
];

/** "3 hours ago", for last-scan lines. */
export function since(iso: string, now = Date.now()): string {
	const secs = Math.round((Date.parse(iso) - now) / 1000);
	if (!Number.isFinite(secs)) return 'at an unknown time';
	const fmt = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
	for (const [unit, size] of UNITS)
		if (Math.abs(secs) >= size) return fmt.format(Math.trunc(secs / size), unit);
	return 'just now';
}
