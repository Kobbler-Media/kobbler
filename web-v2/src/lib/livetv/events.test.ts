import { describe, expect, it } from 'vitest';
import type { IptvEvent } from '#lib/api/iptv.js';
import type { LivetvFollowAiring } from '#lib/api/types.js';
import { airingEvent, eventColour, eventNames, findEvents } from './events.js';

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

describe('airingEvent', () => {
	const listed = {
		...list[0],
		starts_at: '2026-12-24T00:30:00Z',
		channels: [
			{ id: 'a', name: 'NBA 1' },
			{ id: 'b', name: 'NBA 2' }
		]
	};
	const airing = (channel: string) =>
		({
			source: 'event',
			title: 'Knicks v Jazz',
			start_time: '2026-12-24T00:30:00+00:00',
			channel: { id: channel, name: 'X' }
		}) as LivetvFollowAiring;

	it('is the listed event on that channel at that time', () => {
		expect(airingEvent(airing('b'), [listed])).toBe(listed);
	});
	it('stands alone when the list does not reach it', () => {
		expect(airingEvent(airing('z'), [listed])).toMatchObject({
			title: 'Knicks v Jazz',
			sides: [],
			channels: [{ id: 'z' }]
		});
	});
});

it('names an event by its sides, or by its title when it has none', () => {
	expect(eventNames(list[0])).toEqual(['New York Knicks', 'Utah Jazz']);
	expect(eventNames(list[1])).toEqual(['City of Palms Classic']);
});

it('gives a sport one colour however its competition is named', () => {
	expect(eventColour('NCAA Football')).toBe(eventColour('NFL Network'));
	expect(eventColour('NBA')).not.toBe(eventColour(null));
});
