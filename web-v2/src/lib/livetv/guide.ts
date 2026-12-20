import type { LivetvGuideChannel } from '#lib/api/types.js';
import type { IptvGrid, IptvProgramme } from '#lib/api/iptv.js';

export type Source = 'tuner' | 'iptv';

export interface GuideChannel {
	id: string;
	name: string;
	number: number | null;
	logo: string | null;
	source: Source;
	/** Network on the antenna, group slug on IPTV. */
	group: string | null;
	/** IPTV channels whose provider keeps an archive; null when there is none. */
	catchupDays: number | null;
}

export interface GuideProgramme {
	id: string;
	channelId: string;
	title: string;
	subtitle: string | null;
	synopsis: string | null;
	start: number;
	end: number;
	image: string | null;
	genres: string[];
	recording: { id: string; status: string } | null;
	/** Tuner guide only: the key a series rule records by. */
	seriesId: string | null;
}

export interface GuideRow {
	channel: GuideChannel;
	programmes: GuideProgramme[];
}

export const UNTITLED = 'Untitled programme';
const MIN = 60_000;

export function fromTuner(rows: LivetvGuideChannel[]): GuideRow[] {
	return rows.map(({ channel, entries }) => ({
		channel: {
			id: channel.id,
			name: channel.name,
			number: channel.lcn,
			logo: channel.logo_url,
			source: 'tuner',
			group: channel.network,
			catchupDays: null
		},
		programmes: entries
			.map((e) => ({
				id: e.id,
				channelId: channel.id,
				title: e.title || UNTITLED,
				subtitle: [e.episode_number, e.episode_title].filter(Boolean).join(' · ') || null,
				synopsis: e.synopsis,
				start: Date.parse(e.start_time),
				end: Date.parse(e.end_time),
				image: e.image_url ?? e.poster_url,
				genres: e.genres ?? [],
				recording: e.recording,
				seriesId: e.series_id
			}))
			.sort((a, b) => a.start - b.start)
	}));
}

export function iptvProgramme(p: IptvProgramme): GuideProgramme {
	return {
		id: p.id,
		channelId: p.channel_id,
		title: p.title?.trim() || UNTITLED,
		subtitle: null,
		synopsis: p.description,
		start: Date.parse(p.start_time),
		end: Date.parse(p.stop_time),
		image: null,
		genres: p.categories ?? [],
		recording: null,
		seriesId: null
	};
}

export function fromIptv(grid: IptvGrid['grid']): GuideRow[] {
	return grid.map(({ channel, programs }) => ({
		channel: {
			id: channel.id,
			name: channel.name,
			number: null,
			logo: channel.icon_url,
			source: 'iptv',
			group: channel.category,
			catchupDays: channel.has_catchup ? (channel.catchup_days ?? 0) : null
		},
		programmes: programs.map(iptvProgramme).sort((a, b) => a.start - b.start)
	}));
}

export interface Hit {
	programme: GuideProgramme;
	channel: GuideChannel;
}

/** Search results, soonest first. */
export function hitsFromRows(rows: GuideRow[]): Hit[] {
	return rows
		.flatMap((r) => r.programmes.map((programme) => ({ programme, channel: r.channel })))
		.sort((a, b) => a.programme.start - b.programme.start);
}

export function hitsFromIptvSearch(found: IptvProgramme[]): Hit[] {
	return found
		.map((p) => ({
			programme: iptvProgramme(p),
			channel: {
				id: p.channel_id,
				name: p.channel_name ?? '',
				number: null,
				logo: null,
				source: 'iptv' as const,
				group: null,
				catchupDays: null
			}
		}))
		.sort((a, b) => a.programme.start - b.programme.start);
}

export interface Window {
	from: number;
	to: number;
}

export function ticks(w: Window, stepMinutes = 30): number[] {
	const out: number[] = [];
	const step = stepMinutes * MIN;
	for (let t = Math.ceil(w.from / step) * step; t < w.to; t += step) out.push(t);
	return out;
}

export type AirState = 'past' | 'live' | 'future';

export function airState(p: { start: number; end: number }, now: number): AirState {
	if (now >= p.end) return 'past';
	if (now >= p.start) return 'live';
	return 'future';
}

export function progress(p: { start: number; end: number }, now: number): number {
	if (p.end <= p.start) return 0;
	return Math.min(100, Math.max(0, ((now - p.start) / (p.end - p.start)) * 100));
}

export function nowAndNext(
	programmes: GuideProgramme[],
	now: number
): { now?: GuideProgramme; next?: GuideProgramme } {
	return {
		now: programmes.find((p) => airState(p, now) === 'live'),
		next: programmes.find((p) => p.start > now)
	};
}

/** Catch-up is offered for an aired programme still inside the channel's archive. */
export function canCatchUp(p: GuideProgramme, channel: GuideChannel, now: number): boolean {
	if (channel.catchupDays == null || airState(p, now) !== 'past') return false;
	const days = channel.catchupDays || 7;
	return now - p.end <= days * 24 * 60 * MIN;
}

/** "09:05". Built by hand because the guide calls it for every cell it mounts and Intl is slow. */
export function clock(t: number | string): string {
	const d = new Date(t);
	return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function timeRange(start: number | string, end: number | string): string {
	return `${clock(start)} to ${clock(end)}`;
}

export function minutesLabel(minutes: number): string {
	const m = Math.max(0, Math.round(minutes));
	const h = Math.floor(m / 60);
	if (!h) return `${m}m`;
	return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}

/** "Today", "Tomorrow", else "Fri 19 Dec". */
export function dayLabel(t: number | string, now = Date.now()): string {
	const d = new Date(t);
	const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
	const diff = Math.round((start(d) - start(new Date(now))) / (24 * 60 * MIN));
	if (diff === 0) return 'Today';
	if (diff === 1) return 'Tomorrow';
	if (diff === -1) return 'Yesterday';
	return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
