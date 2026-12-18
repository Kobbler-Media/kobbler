import { describe, expect, it } from 'vitest';
import {
	byPriority,
	capabilityLabel,
	configPatch,
	moveUpdates,
	providerSummary,
	toDrafts,
	type ProviderField
} from './providers.js';

const f = (
	key: string,
	field_type: string,
	current_value: unknown = null,
	required = false
): ProviderField => ({ key, label: key.toUpperCase(), field_type, required, current_value });

describe('byPriority', () => {
	it('sorts by priority then name', () => {
		const out = byPriority([
			{ priority: 20, display_name: 'b' },
			{ priority: 2, display_name: 'z' },
			{ priority: 2, display_name: 'a' }
		]);
		expect(out.map((p) => p.display_name)).toEqual(['a', 'z', 'b']);
	});
});

describe('capabilityLabel', () => {
	it.each([
		['isbn_lookup', 'ISBN lookup'],
		['tv_search', 'TV search'],
		['free_text_search', 'Free text search'],
		['descriptions', 'Descriptions']
	])('%s', (c, want) => expect(capabilityLabel(c)).toBe(want));
});

describe('providerSummary', () => {
	it.each([
		[[], 'No setup needed'],
		[[f('api_key', 'secret', null, true)], 'Needs API_KEY'],
		[[f('api_key', 'secret', 'x', true)], 'API_KEY saved'],
		[[f('username', 'string')], 'Optional settings'],
		[[f('api_key', 'secret')], 'API_KEY optional']
	])('%j', (fields, want) => expect(providerSummary({ config_fields: fields })).toBe(want));
});

describe('toDrafts', () => {
	it('blanks secrets and stringifies the rest', () => {
		expect(
			toDrafts([
				f('k', 'secret', 'shh'),
				f('u', 'url', 'http://x'),
				f('n', 'integer', 5),
				f('b', 'boolean', true),
				f('s', 'string')
			])
		).toEqual({
			k: '',
			u: 'http://x',
			n: '5',
			b: true,
			s: ''
		});
	});
});

describe('configPatch', () => {
	const fields = [
		f('key', 'secret', 'old'),
		f('pw', 'secret'),
		f('url', 'url', 'http://a'),
		f('n', 'integer', 3),
		f('flag', 'boolean', false),
		f('name', 'string')
	];
	const drafts = toDrafts(fields);
	it.each([
		['nothing changed', {}, [], undefined, {}],
		['new secret', { key: ' new ' }, [], { key: 'new' }, {}],
		['clear saved secret', {}, ['key'], { key: null }, {}],
		['clear unsaved secret is a no-op', {}, ['pw'], undefined, {}],
		['typed secret wins over clear', { key: 'x' }, ['key'], { key: 'x' }, {}],
		['url cleared', { url: '' }, [], { url: null }, {}],
		[
			'bad url',
			{ url: 'nope' },
			[],
			undefined,
			{ url: 'Enter an address starting with http:// or https://.' }
		],
		['integer', { n: '7' }, [], { n: 7 }, {}],
		['bad integer', { n: '7.5' }, [], undefined, { n: 'Enter a whole number.' }],
		['boolean', { flag: true }, [], { flag: true }, {}],
		['string', { name: 'bob' }, [], { name: 'bob' }, {}]
	])('%s', (_, change, clear, config, errors) => {
		expect(configPatch(fields, { ...drafts, ...change }, new Set(clear))).toEqual({
			config,
			errors
		});
	});
});

describe('moveUpdates', () => {
	const list = [
		{ id: 'a', priority: 10 },
		{ id: 'b', priority: 20 },
		{ id: 'c', priority: 30 }
	];
	it.each([
		['top cannot go up', list, 0, -1, []],
		['bottom cannot go down', list, 2, 1, []],
		[
			'swap middle up',
			list,
			1,
			-1,
			[
				{ id: 'b', priority: 10 },
				{ id: 'a', priority: 20 }
			]
		],
		[
			'ties get renumbered',
			[
				{ id: 'a', priority: 2 },
				{ id: 'b', priority: 2 }
			],
			1,
			-1,
			[
				{ id: 'b', priority: 10 },
				{ id: 'a', priority: 20 }
			]
		]
	] as const)('%s', (_, l, i, dir, want) => {
		expect(moveUpdates([...l], i, dir)).toEqual(want);
	});
});
