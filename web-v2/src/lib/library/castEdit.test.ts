import { describe, expect, it } from 'vitest';
import type { CastMember, CrewMember } from '#lib/api/types.js';
import { castInput, castRows, crewInput, crewRows, moveRow } from './castEdit.js';

const cast = (
	person_id: string,
	cast_order: number | null,
	character_name: string | null = null
): CastMember => ({
	id: 'c' + person_id,
	person_id,
	person_name: person_id.toUpperCase(),
	person_image_url: null,
	character_name,
	cast_order
});

describe('cast rows', () => {
	it('orders by billing, unbilled last', () => {
		expect(
			castRows([cast('b', 2), cast('c', null), cast('a', 0, 'Neil')]).map((r) => [
				r.person_id,
				r.character
			])
		).toEqual([
			['a', 'Neil'],
			['b', ''],
			['c', '']
		]);
	});
	it('handles a title with no credits', () => {
		expect(castRows(undefined)).toEqual([]);
		expect(crewRows(undefined)).toEqual([]);
	});
});

describe('cast input', () => {
	it.each([
		[
			'bills in row order',
			[cast('a', 5, 'Neil'), cast('b', 1)],
			[
				{ person_id: 'a', character_name: 'Neil', cast_order: 0 },
				{ person_id: 'b', character_name: null, cast_order: 1 }
			]
		],
		[
			'keeps one row per person',
			[cast('a', 0, ' Neil '), cast('a', 1, 'Vincent')],
			[{ person_id: 'a', character_name: 'Neil', cast_order: 0 }]
		]
	])('%s', (_, members, want) => {
		const rows = members.map((m) => castRows([m])[0]);
		expect(castInput(rows)).toEqual(want);
	});
});

describe('crew input', () => {
	const crew: CrewMember[] = [
		{ person_id: 'm', person_name: 'Michael Mann', department: 'Directing', job: 'Director' },
		{ person_id: 'm', person_name: 'Michael Mann', department: 'Writing', job: 'Screenplay' }
	];
	it('round-trips', () =>
		expect(crewInput(crewRows(crew))).toEqual(
			crew.map(({ person_id, department, job }) => ({ person_id, department, job }))
		));
	it.each([
		['drops a row without a job', { job: '  ' }, 1],
		['drops an exact duplicate', { department: 'Directing', job: 'Director' }, 1],
		['keeps a different job', { job: 'Producer' }, 2]
	])('%s', (_, change, n) => {
		const rows = crewRows(crew);
		rows[1] = { ...rows[1], ...change };
		expect(crewInput(rows)).toHaveLength(n);
	});
});

describe('moveRow', () => {
	it.each([
		[1, -1, ['b', 'a', 'c']],
		[0, -1, ['a', 'b', 'c']],
		[2, 1, ['a', 'b', 'c']],
		[0, 1, ['b', 'a', 'c']]
	])('row %i by %i', (i, by, want) => expect(moveRow(['a', 'b', 'c'], i, by)).toEqual(want));
});
