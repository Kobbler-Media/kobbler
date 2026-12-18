import { describe, expect, it } from 'vitest';
import { speakerLabel, speakerOptions } from './castSpeakers.js';
import { character } from './fixtures.js';

describe('speakerOptions', () => {
	const people = [character('Zed'), character('Ann', { aliases: ['The Captain'] })];
	it.each([
		['everyone by name after the fixed choices', '', ['Narration', 'Not speech', 'Ann', 'Zed']],
		['names matching the query', 'ze', ['Narration', 'Not speech', 'Zed']],
		['aliases matching the query', 'captain', ['Narration', 'Not speech', 'Ann']],
		['only the fixed choices when nobody matches', 'qqq', ['Narration', 'Not speech']]
	])('lists %s', (_, query, want) => {
		expect(speakerOptions(people, query).map((o) => o.label)).toEqual(want);
	});
});

describe('speakerLabel', () => {
	const byId = new Map([['a', character('Ann')]]);
	it.each([
		[null, 'Narration'],
		['', 'Narration'],
		['not_speech', 'Not speech'],
		['a', 'Ann'],
		['gone', 'Unknown']
	])('labels %s as %s', (value, want) => {
		expect(speakerLabel(value, byId)).toBe(want);
	});
});
