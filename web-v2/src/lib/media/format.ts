export function formatLeft(seconds: number): string {
	const m = Math.max(1, Math.round(seconds / 60));
	const h = Math.floor(m / 60);
	return h ? `${h}h ${m % 60}m left` : `${m}m left`;
}

export function formatRuntime(minutes: number | null | undefined): string {
	if (!minutes) return '';
	const h = Math.floor(minutes / 60);
	return h ? `${h}h ${minutes % 60}m` : `${minutes}m`;
}

const DAY = 86_400_000;

/** "Today", "Yesterday", a weekday within the last week, else "8 Dec". */
export function dayTag(iso: string, now = new Date()): string {
	const d = new Date(iso);
	const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
	const days = Math.round((start(now) - start(d)) / DAY);
	if (days <= 0) return 'Today';
	if (days === 1) return 'Yesterday';
	if (days < 7) return d.toLocaleDateString('en-GB', { weekday: 'short' });
	return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function formatBytes(bytes: number | null | undefined): string {
	if (!bytes) return '';
	const u = ['B', 'KB', 'MB', 'GB', 'TB'];
	let i = 0;
	let v = bytes;
	while (v >= 1024 && i < u.length - 1) {
		v /= 1024;
		i++;
	}
	return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}

export function joinMeta(...parts: (string | number | null | undefined | false)[]): string {
	return parts.filter((p) => p !== null && p !== undefined && p !== '' && p !== false).join(' · ');
}

/** Backend labels read "S01E05 - Name"; the design reads "S1 E5 · Name". */
export function episodeLabel(label: string | null | undefined): string | undefined {
	if (!label) return undefined;
	return label
		.replace(
			/^S0*(\d+)E0*(\d+)(?:[-–]E?0*(\d+))?\s*(?:-\s*)?/i,
			(_, s, e, e2) => `S${s} E${e}${e2 ? `–E${e2}` : ''} · `
		)
		.replace(/ · $/, '');
}
