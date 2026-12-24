import { describe, expect, it } from 'vitest';
import type { IptvEvent } from '#lib/api/iptv.js';
import type { LivetvFollowAiring } from '#lib/api/types.js';
import { airingEvent, eventColour, eventNames, findEvents, iptvAirings } from './events.js';

const event = (title: string, competition: string | null, ...sides: string[]) =>
	({ key: title, title, competition, sides, channels: [] }) as unknown as IptvEvent;
const list = [
	event('Knicks v Jazz', 'NBA', 'New York Knicks', 'Utah Jazz'),
	event('City of Palms Classic', 'Basketball'),
	event('Valdivia v Los Leones', null, 'Valdivia', 'Los Leones')
];

describe('findEvents', () => {
	it.each([
		['', 3],
		['nba', 1],
		['jazz york', 1],
		['LEONES', 1],
		['golf', 0]
	])('%s', (q, want) => expect(findEvents(list, q)).toHaveLength(want));
});

const airing = (a: Partial<LivetvFollowAiring>) =>
	({
		follow_id: 'f',
		source: 'event',
		title: 'Knicks v Jazz',
		subtitle: 'NBA',
		sides: ['Knicks', 'Jazz'],
		start_time: '2026-12-25T09:30:00Z',
		live: false,
		channel: { id: 'a', name: 'NBA 1' },
		channels: [
			{ id: 'a', name: 'NBA 1' },
			{ id: 'b', name: 'NBA 2' }
		],
		...a
	}) as LivetvFollowAiring;

it('draws a followed match with its sides, competition and every stream', () => {
	expect(airingEvent(airing({}))).toMatchObject({
		sides: ['Knicks', 'Jazz'],
		competition: 'NBA',
		starts_at: '2026-12-25T09:30:00Z',
		followed: true,
		channels: [{ id: 'a' }, { id: 'b' }]
	});
});

it('lists what two follows share once, and leaves antenna airings out', () => {
	const list = [
		airing({ follow_id: 'knicks' }),
		airing({ follow_id: 'jazz' }),
		airing({ follow_id: 'jazz', start_time: '2026-12-26T09:30:00Z' }),
		airing({ follow_id: 'jazz', source: 'tuner' })
	];
	expect(iptvAirings(list).map((a) => [a.follow_id, a.start_time])).toEqual([
		['knicks', '2026-12-25T09:30:00Z'],
		['jazz', '2026-12-26T09:30:00Z']
	]);
});

it('names an event by its sides, or by its title when it has none', () => {
	expect(eventNames(list[0])).toEqual(['New York Knicks', 'Utah Jazz']);
	expect(eventNames(list[1])).toEqual(['City of Palms Classic']);
});

it('gives a sport one colour however its competition is named', () => {
	expect(eventColour('NCAA Football')).toBe(eventColour('NFL Network'));
	expect(eventColour('NBA')).not.toBe(eventColour(null));
});
