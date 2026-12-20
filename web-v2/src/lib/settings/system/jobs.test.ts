import { describe, expect, it } from 'vitest';
import type { JobConcurrencyItem } from '#lib/api/ops.js';
import { atDefault, jobHelp } from './jobs.js';

const job = (over: Partial<JobConcurrencyItem> = {}): JobConcurrencyItem => ({
	job_type: 'a',
	resource_group: 'Network',
	name: 'A',
	description: '',
	concurrency: 1,
	is_default: true,
	default: 1,
	resource_notes: '',
	pending: 0,
	running: 0,
	...over
});

describe('jobs', () => {
	it.each([
		[job(), '', true],
		[job({ running: 2, pending: 5 }), '2 running, 5 waiting', true],
		[job({ concurrency: 3, default: 4 }), 'Default is 4', false]
	])('%#', (j, help, at) => {
		expect(jobHelp(j)).toBe(help);
		expect(atDefault(j)).toBe(at);
	});
});
