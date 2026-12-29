const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

function plural(n: number, unit: string): string {
	return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

export function since(iso: string, now = Date.now()): string {
	const ms = now - new Date(iso).getTime();
	if (!Number.isFinite(ms)) return 'at an unknown time';
	if (ms < MIN) return 'just now';
	if (ms < HOUR) return `${plural(Math.floor(ms / MIN), 'minute')} ago`;
	if (ms < DAY) return `${plural(Math.floor(ms / HOUR), 'hour')} ago`;
	if (ms < 30 * DAY) return `${plural(Math.floor(ms / DAY), 'day')} ago`;
	return `on ${new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export function until(iso: string, now = Date.now()): string {
	const ms = new Date(iso).getTime() - now;
	if (!Number.isFinite(ms) || ms <= MIN) return 'shortly';
	if (ms < HOUR) return `in ${plural(Math.ceil(ms / MIN), 'minute')}`;
	if (ms < DAY) return `in ${plural(Math.round(ms / HOUR), 'hour')}`;
	return `in ${plural(Math.round(ms / DAY), 'day')}`;
}
