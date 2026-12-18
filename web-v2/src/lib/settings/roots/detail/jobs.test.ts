import { describe, expect, it, vi } from 'vitest';
import type { Job, JobEvent } from '#lib/api/types.js';
import { followJob, type JobDeps } from './jobs.js';

const job = (status: Job['status']) =>
	({ id: 'j', status, result: { renamed: 1 } }) as unknown as Job;

function rig(statuses: Job['status'][]) {
	let listener: ((e: JobEvent) => void) | undefined;
	let tick: (() => void) | undefined;
	const stopped = { on: false, every: false };
	const getJob = vi.fn(async () => job(statuses.shift() ?? 'running'));
	const deps: JobDeps = {
		getJob,
		on: (cb) => {
			listener = cb;
			return () => (stopped.on = true);
		},
		every: (_ms, fn) => {
			tick = fn;
			return () => (stopped.every = true);
		}
	};
	return {
		deps,
		getJob,
		stopped,
		emit: (e: Partial<JobEvent>) => listener?.(e as JobEvent),
		tick: () => tick?.()
	};
}

describe('followJob', () => {
	it('resolves at once when the job already finished', async () => {
		const r = rig(['completed']);
		await expect(followJob('j', r.deps)).resolves.toMatchObject({ status: 'completed' });
		expect(r.stopped).toEqual({ on: true, every: true });
	});

	it('waits for the event stream, ignoring other jobs', async () => {
		const r = rig(['running', 'failed']);
		const p = followJob('j', r.deps);
		await Promise.resolve();
		r.emit({ job_id: 'other', status: 'completed' });
		r.emit({ job_id: 'j', status: 'running' });
		expect(r.getJob).toHaveBeenCalledTimes(1);
		r.emit({ job_id: 'j', status: 'failed' });
		await expect(p).resolves.toMatchObject({ status: 'failed' });
	});

	it('falls back to polling', async () => {
		const r = rig(['pending', 'running', 'completed']);
		const p = followJob('j', r.deps);
		await Promise.resolve();
		r.tick();
		await Promise.resolve();
		r.tick();
		await expect(p).resolves.toMatchObject({ status: 'completed' });
	});

	it('rejects when the job cannot be read', async () => {
		const r = rig([]);
		r.getJob.mockRejectedValueOnce(new Error('404'));
		await expect(followJob('j', r.deps)).rejects.toThrow('404');
		expect(r.stopped.on).toBe(true);
	});
});
