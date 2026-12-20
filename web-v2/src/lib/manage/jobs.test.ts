import { describe, expect, it } from 'vitest';
import {
	applyJobEvents,
	groupJobs,
	groupNote,
	groupProgress,
	jobPill,
	jobTitle,
	jobTypeLabel,
	jobTypeNote,
	mergeJobs,
	resultSummary
} from './jobs.js';
import type { Job, JobEvent } from '#lib/api/types.js';

const job = (o: Partial<Job> = {}): Job => ({
	id: 'j',
	job_type: 'media_probe',
	status: 'running',
	payload: {},
	result: null,
	error: null,
	progress: null,
	created_at: '2026-12-17T10:00:00Z',
	started_at: null,
	completed_at: null,
	description: null,
	entity_type: 'movie',
	entity_id: 'm1',
	display: null,
	scheduled: false,
	...o
});
const ev = (o: Partial<JobEvent> = {}): JobEvent => ({
	job_id: 'n',
	job_type: 'reader_pack',
	status: 'running',
	progress: null,
	error: null,
	result: null,
	description: null,
	entity_type: null,
	entity_id: null,
	display: null,
	created_at: '2026-12-17T11:00:00Z',
	scheduled: false,
	...o
});

describe('applyJobEvents', () => {
	it('updates a job in place', () => {
		const out = applyJobEvents([job()], [ev({ job_id: 'j', status: 'completed', progress: 100 })], {
			routine: false,
			firstPage: true
		});
		expect(out).toHaveLength(1);
		expect(out[0].status).toBe('completed');
		expect(out[0].completed_at).not.toBeNull();
	});
	it.each([
		[{ routine: false, firstPage: true }, ev(), 2],
		[{ routine: false, firstPage: false }, ev(), 1],
		[{ routine: false, firstPage: true }, ev({ scheduled: true }), 1],
		[{ routine: true, firstPage: true }, ev({ scheduled: true }), 2],
		[{ routine: false, firstPage: true, status: 'failed' }, ev(), 1],
		[{ routine: false, firstPage: true, status: 'running' }, ev(), 2]
	])('new job with %o -> %i rows', (opts, e, n) => {
		expect(applyJobEvents([job()], [e], opts)).toHaveLength(n);
	});
});

describe('mergeJobs', () => {
	it('adds an older page without repeats', () => {
		const ids = mergeJobs(
			[job({ id: 'new' }), job({ id: 'a' })],
			[job({ id: 'a' }), job({ id: 'b' })]
		).map((j) => j.id);
		expect(ids).toEqual(['new', 'a', 'b']);
	});
});

describe('groupJobs', () => {
	it('groups a media pipeline per entity', () => {
		const gs = groupJobs([
			job({ id: '1', job_type: 'media_probe', status: 'completed' }),
			job({ id: '2', job_type: 'probe', status: 'failed' }),
			job({ id: '3', job_type: 'reader_pack', entity_type: null, entity_id: null }),
			job({ id: '4', job_type: 'reader_pack', entity_type: null, entity_id: null })
		]);
		expect(gs.map((g) => [g.jobs.length, g.done, g.failed, g.status])).toEqual([
			[2, 2, 1, 'failed'],
			[1, 0, 0, 'running'],
			[1, 0, 0, 'running']
		]);
	});
});

describe('labels', () => {
	it.each([
		[job({ display: { title: 'Dune' } }), 'Dune'],
		[job({ description: 'preparing books' }), 'Preparing books'],
		[job({ job_type: 'hardcover_pull' }), 'Hardcover reading sync'],
		[job({ job_type: 'sport_event_dedupe' }), 'Sport event dedupe']
	])('%#', (j, out) => expect(jobTitle(j)).toBe(out));
	it.each([
		['running', 42.4, 'Running 42%'],
		['pending', null, 'Waiting'],
		['failed', null, 'Failed']
	])('%s', (s, p, out) => expect(jobPill(s, p).label).toBe(out));
	it.each([
		[{ processed: 3, total: 9, errors: 1 }, '3/9 processed · 1 error'],
		[{ processed: 3, skipped: 2 }, '3 processed · 2 skipped'],
		[{ books: 10 }, ''],
		[null, '']
	])('%o', (r, out) => expect(resultSummary(r)).toBe(out));
});

describe('job type names', () => {
	it('spells out Live TV in server descriptions', () => {
		expect(
			jobTitle({ display: null, description: 'livetv guide sync', job_type: 'livetv_guide_sync' })
		).toBe('Live TV guide sync');
	});

	it.each([
		['livetv_guide_sync', 'Live TV guide sync'],
		['iptv_epg_refresh', 'IPTV guide refresh'],
		['media_probe', 'Media probe'],
		['hardcover_pull', 'Hardcover reading sync']
	])('%s reads %s', (t, label) => expect(jobTypeLabel(t)).toBe(label));

	it.each([
		[{ job_type: 'livetv_guide_sync', description: 'livetv guide sync' }, null],
		[{ job_type: 'livetv_guide_sync', description: null }, null],
		[{ job_type: 'media_probe', description: 'Reading Dune.mkv' }, 'Media probe']
	] as const)('names the type under %o only when the title does not', (j, note) => {
		expect(jobTypeNote({ display: null, ...j })).toBe(note);
	});
});

describe('a row of jobs', () => {
	it.each([
		[[null], null],
		[[42.4], 42],
		[[100, 50, null], 50]
	])('progress %o', (progress, want) => {
		expect(groupProgress({ jobs: progress.map((p) => job({ progress: p })) })).toBe(want);
	});

	it('names the steps, or says what a lone job is', () => {
		const started_at = new Date(Date.now() - 5 * 60_000).toISOString();
		expect(groupNote({ jobs: [job(), job()] })).toBe('Probe · 2 steps');
		expect(groupNote({ jobs: [job({ started_at, display: { title: 'Dune' } })] })).toBe(
			'Media probe · 5m ago'
		);
	});
});
