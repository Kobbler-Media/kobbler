import { describe, expect, it } from 'vitest';
import type { JobConcurrencyItem } from '#lib/api/ops.js';
import { atDefault, groupJobs, limitHelp, parseLimit, queueLine } from './jobs.js';

const job = (job_type: string, resource_group: string): JobConcurrencyItem => ({
	job_type,
	resource_group,
	name: job_type,
	description: '',
	concurrency: 1,
	is_default: true,
	default: 1,
	resource_notes: '',
	pending: 0,
	running: 0
});

describe('jobs', () => {
	it('groups by resource group in first-seen order', () => {
		const g = groupJobs([job('a', 'Network'), job('b', 'I/O'), job('c', 'Network')]);
		expect(g.map((x) => [x.group, x.jobs.map((j) => j.job_type)])).toEqual([
			['Network', ['a', 'c']],
			['I/O', ['b']]
		]);
	});

	it.each([
		['4', { ok: true, value: 4 }],
		[' 32 ', { ok: true, value: 32 }],
		['0', { ok: false, error: 'Use a value from 1 to 32.' }],
		['33', { ok: false, error: 'Use a value from 1 to 32.' }],
		['2.5', { ok: false, error: 'Enter a whole number from 1 to 32.' }],
		['', { ok: false, error: 'Enter a whole number from 1 to 32.' }],
		['-1', { ok: false, error: 'Enter a whole number from 1 to 32.' }]
	])('parses %j', (text, out) => expect(parseLimit(text)).toEqual(out));

	it.each([
		[0, 0, ''],
		[2, 5, '2 running, 5 waiting']
	])('queue %d/%d', (running, pending, line) => expect(queueLine({ running, pending })).toBe(line));

	it.each([
		[4, 4, '', true],
		[3, 4, 'Default is 4', false]
	])('limit %d with default %d', (concurrency, d, help, at) => {
		expect(limitHelp({ concurrency, default: d })).toBe(help);
		expect(atDefault({ concurrency, default: d })).toBe(at);
	});
});
