import { dayLabel, type GuideChannel, type GuideProgramme } from './guide.js';

export interface DayGroup<T> {
	label: string;
	items: T[];
}

/** Groups items by local calendar day, in the order given. */
export function byDay<T>(items: T[], at: (t: T) => number, now = Date.now()): DayGroup<T>[] {
	const out: DayGroup<T>[] = [];
	for (const it of items) {
		const label = dayLabel(at(it), now);
		const last = out[out.length - 1];
		if (last && last.label === label) last.items.push(it);
		else out.push({ label, items: [it] });
	}
	return out;
}

/** Aired programmes still in a channel's archive, newest first. */
export function catchUpItems(
	rows: { channel: GuideChannel; programmes: GuideProgramme[] }[],
	now: number,
	limit = 20
) {
	return rows
		.filter((r) => r.channel.catchupDays != null)
		.flatMap((r) =>
			r.programmes.filter((p) => p.end <= now).map((p) => ({ programme: p, channel: r.channel }))
		)
		.sort((a, b) => b.programme.end - a.programme.end)
		.slice(0, limit);
}

/** `<input type="datetime-local">` value for a timestamp, in local time. */
export function toLocalInput(t: number): string {
	const d = new Date(t);
	const p = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export interface SlotDraft {
	channelId: string;
	title: string;
	start: string;
	end: string;
}

/** Why a manual recording can't be saved yet, or null when it can. */
export function slotProblem(d: SlotDraft): string | null {
	if (!d.channelId) return 'Pick a channel.';
	if (!d.title.trim()) return 'Give the recording a title.';
	const s = Date.parse(d.start);
	const e = Date.parse(d.end);
	if (Number.isNaN(s) || Number.isNaN(e)) return 'Set a start and an end time.';
	if (e <= s) return 'The end has to be after the start.';
	if (e - s > 12 * 3_600_000) return 'A recording can be at most 12 hours long.';
	return null;
}
