import type { IptvEvent } from '#lib/api/iptv.js';
import type { LivetvFollowAiring } from '#lib/api/types.js';

const SPORTS: [RegExp, string][] = [
	[/\bw?nba\b/i, '#7a3420'],
	[/ncaam|ncaaw|basketball/i, '#6b4a1c'],
	[/football|nfl|soccer|league|uefa|fifa/i, '#2f5540'],
	[/golf|pga/i, '#4c5a24'],
	[/hockey|nhl/i, '#2c5468'],
	[/ufc|boxing|wwe|mma/i, '#6e2a33']
];

/** An event has no art, so its sport colours the card. Dark in both themes: the text is white. */
export function eventColour(competition: string | null): string {
	return SPORTS.find(([re]) => competition && re.test(competition))?.[1] ?? '#3a4a5e';
}

/** What can be followed on the card: each side, or the event itself. */
export function eventNames(e: Pick<IptvEvent, 'sides' | 'title'>): string[] {
	return e.sides.length ? e.sides : [e.title];
}

/** The event a followed airing is about. An airing looks further ahead than the events list and
 *  names no sides, so one the list lacks stands by its title and its one channel. */
export function airingEvent(a: LivetvFollowAiring, events: IptvEvent[]): IptvEvent {
	const starts = Date.parse(a.start_time ?? '');
	return (
		events.find(
			(e) => Date.parse(e.starts_at) === starts && e.channels.some((c) => c.id === a.channel.id)
		) ?? {
			key: a.follow_id,
			title: a.title,
			sides: [],
			competition: a.subtitle,
			starts_at: a.start_time ?? '',
			live: a.live,
			followed: true,
			channels: [{ id: a.channel.id, name: a.channel.name }]
		}
	);
}

export function findEvents(events: IptvEvent[], q: string): IptvEvent[] {
	const words = q.toLowerCase().split(/\s+/).filter(Boolean);
	return events.filter((e) => {
		const text = [e.title, e.competition, ...e.sides].join(' ').toLowerCase();
		return words.every((w) => text.includes(w));
	});
}
