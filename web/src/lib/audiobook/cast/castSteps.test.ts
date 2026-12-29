import { describe, expect, it } from 'vitest';
import {
	castSteps,
	isCastJob,
	isWorking,
	pickView,
	renderLabel,
	staleSummary,
	type View
} from './castSteps.js';
import { cast, character, render, voice } from './fixtures.js';

const approved = '2026-11-10T00:00:00Z';
const ann = (at: string | null) =>
	character('Ann', { voices: [voice({ character_id: 'Ann', approved_at: at })] });

describe('castSteps', () => {
	it.each([
		[
			'locks every step after analysis while it runs',
			cast({ state: 'chapters', chapters: { total: 10, done: 3 } }),
			[
				['working', '3/10 chapters'],
				['locked', 'After analysis'],
				['locked', 'After analysis'],
				['locked', 'After analysis']
			]
		],
		[
			'counts speakers left to sort and voices left to approve',
			cast({ unresolved: 2, unattached: [{ speaker: 'Bob', lines: 4 }], characters: [ann(null)] }),
			[
				['done', 'Done'],
				['todo', '3 to sort'],
				['todo', '0/1 approved'],
				['todo', 'Not rendered yet']
			]
		],
		[
			'shows approve-all and a render as working',
			cast({
				state: 'rendering',
				approving: { id: 'j', status: 'running', progress: 10 },
				characters: [ann(approved)],
				render: render({ chapters: { total: 10, done: 4, stale: 0, missing: 6 } })
			}),
			[
				['done', 'Done'],
				['done', 'All sorted'],
				['working', '1/1 approved'],
				['working', 'Rendering 4/10']
			]
		],
		[
			'is done when the audiobook is up to date',
			cast({
				characters: [ann(approved)],
				render: render({
					chapters: { total: 10, done: 10, stale: 0, missing: 0 },
					audiobook: { book_id: 'b', file_id: 'f' }
				})
			}),
			[
				['done', 'Done'],
				['done', 'All sorted'],
				['done', '1/1 approved'],
				['done', 'Up to date']
			]
		],
		[
			'counts chapters to update after a render',
			cast({
				characters: [ann(approved)],
				render: render({
					chapters: { total: 10, done: 9, stale: 1, missing: 0 },
					audiobook: { book_id: 'b', file_id: 'f' }
				})
			}),
			[
				['done', 'Done'],
				['done', 'All sorted'],
				['done', '1/1 approved'],
				['todo', '1 chapter to update']
			]
		]
	])('%s', (_, c, want) => {
		expect(castSteps(c).map((s) => [s.status, s.detail])).toEqual(want);
	});
});

describe('pickView', () => {
	const analysing = castSteps(cast({ state: 'bible' }));
	const sorting = castSteps(cast({ unresolved: 1, characters: [ann(null)] }));
	const finished = castSteps(
		cast({
			characters: [ann(approved)],
			render: render({
				chapters: { total: 1, done: 1, stale: 0, missing: 0 },
				audiobook: { book_id: 'b', file_id: 'f' }
			})
		})
	);
	it.each<[string, ReturnType<typeof castSteps>, View | null, View]>([
		['opens on the first step not done', sorting, null, 'speakers'],
		['keeps a step the user picked', sorting, 'render', 'render'],
		['keeps the extra views', sorting, 'lines', 'lines'],
		['falls back from a locked step while analysing', analysing, 'voices', 'analyse'],
		['falls back from the extra views while analysing', analysing, 'characters', 'analyse'],
		['ends on render when everything is done', finished, null, 'render']
	])('%s', (_, steps, chosen, want) => {
		expect(pickView(steps, chosen)).toBe(want);
	});
});

describe('isWorking', () => {
	it.each([
		['analysing', cast({ state: 'voices' }), true],
		['rendering', cast({ state: 'rendering' }), true],
		[
			'approving every voice',
			cast({ approving: { id: 'j', status: 'pending', progress: null } }),
			true
		],
		['idle', cast({ state: 'done' }), false],
		['failed', cast({ state: 'failed' }), false]
	])('%s', (_, c, want) => {
		expect(isWorking(c)).toBe(want);
	});
});

describe('staleSummary', () => {
	it.each([
		[
			'names each voice by how many chapters it changed',
			render({
				chapters: { total: 5, done: 3, stale: 2, missing: 0 },
				stale: [
					{ chapter_index: 1, attribution: true, voices: [{ character_id: 'a', name: 'Ann' }] },
					{
						chapter_index: 2,
						attribution: false,
						voices: [
							{ character_id: 'a', name: 'Ann' },
							{ character_id: 'x', name: null }
						]
					}
				]
			}),
			'2 chapters changed since rendered: lines reattributed in 1 chapter; new voices for Ann (2 chapters), a removed character (1 chapter).'
		],
		[
			'says only the count when it knows no reason',
			render({ chapters: { total: 5, done: 4, stale: 1, missing: 0 } }),
			'1 chapter changed since rendered.'
		]
	])('%s', (_, r, want) => {
		expect(staleSummary(r)).toBe(want);
	});
});

describe('renderLabel', () => {
	it.each([
		['a first render', render(), 'Render'],
		[
			'an update',
			render({ chapters: { total: 10, done: 7, stale: 1, missing: 2 } }),
			'Render 3 chapters'
		]
	])('%s', (_, r, want) => {
		expect(renderLabel(r)).toBe(want);
	});
});

describe('isCastJob', () => {
	it.each([
		['a cast job for this book', { job_type: 'book_cast_render', entity_id: 'b' }, true],
		['a cast job for another book', { job_type: 'book_cast_render', entity_id: 'c' }, false],
		['another job for this book', { job_type: 'ebook_extract', entity_id: 'b' }, false]
	])('%s', (_, e, want) => {
		expect(isCastJob(e, 'b')).toBe(want);
	});
});
